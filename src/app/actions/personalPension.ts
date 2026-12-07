'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import { syncAccountPrincipal } from '@/lib/accountSync';

const UNAUTH_MSG =
  '보안 인증이 필요합니다. 화면을 새로고침해 PIN을 다시 입력해 주세요.';
const ALLOWED_ACCOUNTS = ['PENSION_SAVINGS_1', 'IRP_PERSONAL'] as const;
type PersonalAccountCode = (typeof ALLOWED_ACCOUNTS)[number];

function isValidPersonalAccount(code: string): code is PersonalAccountCode {
  return (ALLOWED_ACCOUNTS as readonly string[]).includes(code);
}

// 1-1. 개인연금 입금 · 배당 · 이자 원장 등록 및 수정
export async function savePersonalTxAction(params: {
  id?: number;
  accountCode: string;
  txDate: string;
  txType: string;
  amountKrw: number;
  memo: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const { id, accountCode, txDate, txType, amountKrw, memo } = params;

  if (!isValidPersonalAccount(accountCode)) {
    return {
      success: false,
      message: '올바른 개인연금 계좌를 선택해 주세요.',
    };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(txDate)) {
    return { success: false, message: '거래일자 형식이 올바르지 않습니다.' };
  }

  const amount = Math.round(Math.abs(Number(amountKrw)));
  if (!amount || amount <= 0) {
    return {
      success: false,
      message: '금액을 1원 이상 올바르게 입력해 주세요.',
    };
  }

  const cleanType = txType?.trim() || '입금(세액공제)';
  const isDividend = cleanType.startsWith('배당');
  const isInterest = cleanType.startsWith('이자');

  const taxTag =
    cleanType === '입금(세액공제)'
      ? '세액공제(납입)'
      : cleanType === '입금(ISA만기전환)'
      ? 'ISA전환(특례)'
      : cleanType === '입금(비공제/추가)'
      ? '비공제(원금)'
      : isDividend
      ? '운용수익(배당)'
      : isInterest
      ? '운용수익(이자)'
      : '세액공제(납입)';

  const acctLabel =
    accountCode === 'PENSION_SAVINGS_1' ? '연금저축1' : '개인형 IRP';
  const cleanMemo =
    memo?.trim() || `${txDate.slice(0, 7)} ${acctLabel} ${cleanType}`;

  if (id && id > 0) {
    const prevRows = await sql`
      SELECT account_code FROM transactions
      WHERE id = ${id} AND account_code IN ('PENSION_SAVINGS_1', 'IRP_PERSONAL')
      LIMIT 1
    `;
    const prevCode = prevRows[0]?.account_code as
      | PersonalAccountCode
      | undefined;

    await sql`
      UPDATE transactions
      SET account_code = ${accountCode},
          tx_date = ${txDate},
          tx_type = ${cleanType},
          tax_tag = ${taxTag},
          amount_krw = ${amount},
          memo = ${cleanMemo}
      WHERE id = ${id}
        AND account_code IN ('PENSION_SAVINGS_1', 'IRP_PERSONAL')
    `;

    if (prevCode && prevCode !== accountCode) {
      await syncAccountPrincipal(prevCode);
    }
  } else {
    await sql`
      INSERT INTO transactions (account_code, tx_date, tx_type, tax_tag, amount_krw, memo)
      VALUES (${accountCode}, ${txDate}, ${cleanType}, ${taxTag}, ${amount}, ${cleanMemo})
    `;
  }

  await syncAccountPrincipal(accountCode);
  revalidatePath('/');

  return {
    success: true,
    message: id
      ? `[${acctLabel}] ${txDate} ${cleanType} 내역(${amount.toLocaleString()}원)이 수정되었습니다.`
      : `[${acctLabel}] ${txDate} ${cleanType} ${amount.toLocaleString()}원이 DB에 등록되었습니다.`,
  };
}

// 1-2. 개인연금 원장 내역 삭제
export async function deletePersonalTxAction(txId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const deleted = await sql`
    DELETE FROM transactions
    WHERE id = ${txId}
      AND account_code IN ('PENSION_SAVINGS_1', 'IRP_PERSONAL')
    RETURNING account_code
  `;

  const code = deleted[0]?.account_code as PersonalAccountCode | undefined;
  if (code) {
    await syncAccountPrincipal(code);
  }
  revalidatePath('/');
  return { success: true, message: '선택한 원장 내역이 삭제되었습니다.' };
}
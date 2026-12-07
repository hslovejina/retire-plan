'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import { syncAccountPrincipal } from '@/lib/accountSync';

const UNAUTH_MSG =
  '보안 인증이 필요합니다. 화면을 새로고침해 PIN을 다시 입력해 주세요.';

// 1-1. 신한은행 DC 원장(부담금 · 배당 · 이자) 등록 및 수정
export async function saveDcTransactionAction(params: {
  id?: number;
  txDate: string;
  txType: string;
  amountKrw: number;
  memo: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const { id, txDate, txType, amountKrw, memo } = params;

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

  const cleanType = txType?.trim() || '입금(정기부담금)';
  const isDividend = cleanType.startsWith('배당');
  const isInterest = cleanType.startsWith('이자');

  const taxTag = isDividend
    ? '운용수익(배당)'
    : isInterest
    ? '운용수익(이자)'
    : '퇴직소득(이연)';

  const defaultMemoMap: Record<string, string> = {
    '입금(이전부담금)': 'DB형 → DC형 전환 계약이전 일시금',
    '입금(수시부담금)': `${txDate.slice(0, 4)}년 귀속 수시부담금 (회사납입)`,
    '입금(정기부담금)': `${txDate.slice(0, 4)}년 정기부담금 (정산납입)`,
    '배당(주식현금배당)': `${txDate.slice(0, 7)} ETF 주식현금배당 입금`,
    '이자(고유대이자)': `${txDate.slice(0, 7)} 고유대이자 입금`,
  };

  const cleanMemo =
    memo?.trim() ||
    defaultMemoMap[cleanType] ||
    `${txDate.slice(0, 7)} DC형 퇴직연금 거래`;

  if (id && id > 0) {
    await sql`
      UPDATE transactions
      SET tx_date = ${txDate},
          tx_type = ${cleanType},
          tax_tag = CASE
            WHEN ${isDividend} THEN '운용수익(배당)'
            WHEN ${isInterest} THEN '운용수익(이자)'
            WHEN tax_tag IN ('운용수익(배당)', '운용수익(이자)') THEN '퇴직소득(이연)'
            ELSE tax_tag
          END,
          amount_krw = ${amount},
          memo = ${cleanMemo}
      WHERE id = ${id} AND account_code = 'DC_SHINHAN'
    `;
  } else {
    await sql`
      INSERT INTO transactions (account_code, tx_date, tx_type, tax_tag, amount_krw, memo)
      VALUES ('DC_SHINHAN', ${txDate}, ${cleanType}, ${taxTag}, ${amount}, ${cleanMemo})
    `;
  }

  await syncAccountPrincipal('DC_SHINHAN');
  revalidatePath('/');

  return {
    success: true,
    message: id
      ? `${txDate} ${cleanType} 내역(${amount.toLocaleString()}원)이 수정되었습니다.`
      : `${txDate} ${cleanType} ${amount.toLocaleString()}원이 DB에 등록되었습니다.`,
  };
}

// 1-2. 신한은행 DC 원장 내역 삭제
export async function deleteDcTransactionAction(txId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  await sql`
    DELETE FROM transactions
    WHERE id = ${txId} AND account_code = 'DC_SHINHAN'
  `;

  await syncAccountPrincipal('DC_SHINHAN');
  revalidatePath('/');
  return { success: true, message: '선택한 내역이 삭제되었습니다.' };
}
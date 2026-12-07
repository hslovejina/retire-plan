'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import { syncNpsAccountPrincipal } from '@/lib/accountSync';

const UNAUTH_MSG = '보안 인증이 필요합니다. 화면을 새로고침해 PIN을 입력해 주세요.';

// 1. 매월 정기 급여 납입 저장 및 수정 (본인 50% + 회사 50%)
export async function saveNpsMonthlyPaymentAction(params: {
  id?: number;
  yearMonth: string;
  employeePaidKrw: number;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const { id, yearMonth, employeePaidKrw } = params;

  if (!/^\d{4}-\d{2}$/.test(yearMonth)) {
    return { success: false, message: '귀속연월 형식이 올바르지 않습니다.' };
  }

  if (!employeePaidKrw || employeePaidKrw <= 0) {
    return { success: false, message: '납입 금액을 올바르게 입력해 주세요.' };
  }

  const employerPaidKrw = Math.round(employeePaidKrw);
  const totalContributionKrw = Math.round(employeePaidKrw * 2);
  const txDate = `${yearMonth}-10`;
  const memoText = `[${yearMonth} 귀속] 본인 50%(${employeePaidKrw.toLocaleString()}원) + 회사 50%(${employerPaidKrw.toLocaleString()}원)`;

  if (id && id > 0) {
    const duplicate = await sql`
      SELECT id FROM transactions
      WHERE account_code = 'NPS_MAIN'
        AND tx_type = '입금'
        AND to_char(tx_date, 'YYYY-MM') = ${yearMonth}
        AND id <> ${id}
      LIMIT 1
    `;

    if (duplicate.length > 0) {
      return {
        success: false,
        message: `${yearMonth}분 납입 내역이 이미 등록되어 있습니다. 해당 월 항목을 직접 수정해 주세요.`,
      };
    }

    await sql`
      UPDATE transactions
      SET amount_krw = ${totalContributionKrw},
          memo = ${memoText},
          tx_date = ${txDate}
      WHERE id = ${id}
        AND account_code = 'NPS_MAIN'
        AND tx_type = '입금'
    `;
  } else {
    const existing = await sql`
      SELECT id FROM transactions
      WHERE account_code = 'NPS_MAIN'
        AND tx_type = '입금'
        AND to_char(tx_date, 'YYYY-MM') = ${yearMonth}
      LIMIT 1
    `;

    if (existing.length > 0) {
      await sql`
        UPDATE transactions
        SET amount_krw = ${totalContributionKrw},
            memo = ${memoText},
            tx_date = ${txDate}
        WHERE id = ${existing[0].id}
      `;
    } else {
      await sql`
        INSERT INTO transactions (account_code, tx_date, tx_type, tax_tag, amount_krw, memo)
        VALUES ('NPS_MAIN', ${txDate}, '입금', '공적연금', ${totalContributionKrw}, ${memoText})
      `;
    }
  }

  await syncNpsAccountPrincipal();
  revalidatePath('/');

  return {
    success: true,
    message:
      id && id > 0
        ? `${yearMonth}분 국민연금 납입 내역이 총 ${totalContributionKrw.toLocaleString()}원(본인+회사)으로 수정되었습니다.`
        : `${yearMonth}분 국민연금 총 ${totalContributionKrw.toLocaleString()}원(본인+회사)이 저장되었습니다.`,
  };
}

// 2. 국민연금 추납(추후납부) 납입 내역 저장 및 수정 (본인 100% 납부)
export async function saveNpsChunapPaymentAction(params: {
  id?: number;
  payDate: string;
  chunapMonths: number;
  totalAmountKrw: number;
  memo?: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const { id, payDate, chunapMonths, totalAmountKrw, memo } = params;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(payDate)) {
    return { success: false, message: '추납 납부일자 형식이 올바르지 않습니다.' };
  }

  const months = Math.floor(Number(chunapMonths));
  const totalAmt = Math.round(Number(totalAmountKrw));

  if (!months || months <= 0 || months > 119) {
    return {
      success: false,
      message: '추납 개월수는 1개월 이상 119개월 이하로 입력해 주세요.',
    };
  }

  if (!totalAmt || totalAmt <= 0) {
    return { success: false, message: '추납 총액수를 올바르게 입력해 주세요.' };
  }

  const perMonthAmt = Math.round(totalAmt / months);
  const taxTag = `추납_${months}개월`;
  const finalMemo =
    memo?.trim() ||
    `추납 ${months}개월 납부 (월 환산 ${perMonthAmt.toLocaleString()}원 · 본인 100%)`;

  if (id && id > 0) {
    await sql`
      UPDATE transactions
      SET tx_date = ${payDate},
          tax_tag = ${taxTag},
          amount_krw = ${totalAmt},
          memo = ${finalMemo}
      WHERE id = ${id}
        AND account_code = 'NPS_MAIN'
        AND tx_type = '추납'
    `;
  } else {
    await sql`
      INSERT INTO transactions (account_code, tx_date, tx_type, tax_tag, amount_krw, memo)
      VALUES ('NPS_MAIN', ${payDate}, '추납', ${taxTag}, ${totalAmt}, ${finalMemo})
    `;
  }

  await syncNpsAccountPrincipal();
  revalidatePath('/');

  return {
    success: true,
    message:
      id && id > 0
        ? `국민연금 추납 내역이 ${months}개월(총 ${totalAmt.toLocaleString()}원)으로 수정되었습니다.`
        : `국민연금 추납 ${months}개월(총 ${totalAmt.toLocaleString()}원)이 DB에 저장되었습니다.`,
  };
}

// 3. 월별 납입 또는 추납 납입 내역 삭제
export async function deleteNpsMonthlyPaymentAction(txId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  await sql`
    DELETE FROM transactions
    WHERE id = ${txId} AND account_code = 'NPS_MAIN'
  `;

  await syncNpsAccountPrincipal();
  revalidatePath('/');
  return { success: true };
}
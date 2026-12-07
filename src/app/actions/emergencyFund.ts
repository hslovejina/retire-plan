'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import { syncAccountPrincipal } from '@/lib/accountSync';

const UNAUTH_MSG =
  '보안 인증이 필요합니다. 화면을 새로고침해 PIN을 다시 입력해 주세요.';
const ALLOWED_ACCOUNTS = ['ISA_MIRAE', 'PENSION_SAVINGS_2'] as const;
type EmergencyAccountCode = (typeof ALLOWED_ACCOUNTS)[number];

function isValidEmergencyAccount(code: string): code is EmergencyAccountCode {
  return (ALLOWED_ACCOUNTS as readonly string[]).includes(code);
}

// =========================================================================
// 0. 중개형 ISA 계좌 생애주기 관리 (개설일·만기일 수정 / 만기 연장 / 신규개설)
// =========================================================================

export async function saveIsaCycleAction(params: {
  id?: number;
  accountName: string;
  isaType: '일반형' | '서민형';
  openDate: string;
  maturityDate: string;
  closedDate?: string | null;
  transferToPensionKrw?: number;
  memo: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const {
    id,
    accountName,
    isaType,
    openDate,
    maturityDate,
    closedDate,
    transferToPensionKrw,
    memo,
  } = params;

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(openDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(maturityDate)
  ) {
    return {
      success: false,
      message: '개설일과 만기일 형식을 YYYY-MM-DD로 입력해 주세요.',
    };
  }

  if (maturityDate <= openDate) {
    return {
      success: false,
      message: '만기일은 개설일보다 이후 날짜여야 합니다.',
    };
  }

  const cleanType = isaType === '서민형' ? '서민형' : '일반형';
  const cleanName = accountName?.trim() || '미래에셋 중개형 ISA';
  const cleanMemo = memo?.trim() || '';
  const safeClosedDate =
    closedDate && /^\d{4}-\d{2}-\d{2}$/.test(closedDate) ? closedDate : null;
  const safeTransfer = Math.max(0, Math.round(Number(transferToPensionKrw) || 0));

  if (id && id > 0) {
    await sql`
      UPDATE isa_cycles
      SET account_name = ${cleanName},
          isa_type = ${cleanType},
          open_date = ${openDate},
          maturity_date = ${maturityDate},
          closed_date = COALESCE(${safeClosedDate}, closed_date),
          transfer_to_pension_krw = ${safeTransfer},
          memo = ${cleanMemo},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
    `;
  } else {
    const maxRows =
      await sql`SELECT COALESCE(MAX(cycle_no), 0) AS max_no FROM isa_cycles`;
    const nextNo = Number(maxRows[0]?.max_no || 0) + 1;

    await sql.transaction((tx) => [
      tx`
        UPDATE isa_cycles
        SET status = 'MATURED_CLOSED',
            updated_at = CURRENT_TIMESTAMP
        WHERE status = 'ACTIVE'
      `,
      tx`
        INSERT INTO isa_cycles (
          cycle_no, account_name, isa_type, open_date, maturity_date, status, extended_count, memo
        )
        VALUES (
          ${nextNo}, ${cleanName}, ${cleanType}, ${openDate}, ${maturityDate}, 'ACTIVE', 0, ${cleanMemo}
        )
      `,
    ]);
  }

  revalidatePath('/');
  return {
    success: true,
    message: `중개형 ISA 정보(개설 ${openDate} / 만기 ${maturityDate} · ${cleanType})가 저장되었습니다.`,
  };
}

export async function extendIsaCycleAction(params: {
  id: number;
  newMaturityDate: string;
  memo?: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const { id, newMaturityDate, memo } = params;

  if (!id || id <= 0) {
    return { success: false, message: '연장할 ISA 계좌를 찾을 수 없습니다.' };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(newMaturityDate)) {
    return { success: false, message: '새 만기일 형식이 올바르지 않습니다.' };
  }

  const rows = await sql`
    SELECT to_char(maturity_date, 'YYYY-MM-DD') AS prev_maturity, extended_count, memo
    FROM isa_cycles
    WHERE id = ${id}
    LIMIT 1
  `;

  if (rows.length === 0) {
    return {
      success: false,
      message: '해당 ISA 계좌 레코드를 찾을 수 없습니다.',
    };
  }

  const prevMaturity = String(rows[0].prev_maturity);
  if (newMaturityDate <= prevMaturity) {
    return {
      success: false,
      message: `연장할 만기일은 기존 만기일(${prevMaturity})보다 이후여야 합니다.`,
    };
  }

  const nextCount = Number(rows[0].extended_count || 0) + 1;
  const appendLog = `[${nextCount}차 만기연장: ${prevMaturity}→${newMaturityDate}]${
    memo?.trim() ? ` ${memo.trim()}` : ''
  }`;
  const existingMemo = String(rows[0].memo || '').trim();
  const mergedMemo = existingMemo ? `${existingMemo} / ${appendLog}` : appendLog;

  await sql`
    UPDATE isa_cycles
    SET maturity_date = ${newMaturityDate},
        extended_count = ${nextCount},
        memo = ${mergedMemo},
        updated_at = CURRENT_TIMESTAMP
    WHERE id = ${id}
  `;

  revalidatePath('/');
  return {
    success: true,
    message: `ISA 만기일이 ${prevMaturity}에서 ${newMaturityDate}로 연장(${nextCount}차 갱신)되었습니다.`,
  };
}

// ISA 만기 해지 후 신규 개설 (+ 원장 자동 기입을 단일 DB 트랜잭션으로 원자적 처리)
export async function renewNewIsaCycleAction(params: {
  prevCycleId: number;
  closedDate: string;
  transferToPensionKrw: number;
  targetPensionAccount?:
    | 'PENSION_SAVINGS_1'
    | 'IRP_PERSONAL'
    | 'PENSION_SAVINGS_2';
  autoRecordLedger?: boolean;
  closeMemo?: string;
  newAccountName: string;
  newIsaType: '일반형' | '서민형';
  newOpenDate: string;
  newMaturityDate: string;
  newMemo?: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const {
    prevCycleId,
    closedDate,
    transferToPensionKrw,
    targetPensionAccount,
    autoRecordLedger,
    closeMemo,
    newAccountName,
    newIsaType,
    newOpenDate,
    newMaturityDate,
    newMemo,
  } = params;

  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(closedDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(newOpenDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(newMaturityDate)
  ) {
    return {
      success: false,
      message: '해지일·신규 개설일·신규 만기일을 정확히 입력해 주세요.',
    };
  }

  if (newMaturityDate <= newOpenDate) {
    return {
      success: false,
      message: '신규 만기일은 신규 개설일보다 이후 날짜여야 합니다.',
    };
  }

  const transferAmt = Math.max(0, Math.round(Number(transferToPensionKrw) || 0));
  const resolvedTargetAccount:
    | 'PENSION_SAVINGS_1'
    | 'IRP_PERSONAL'
    | 'PENSION_SAVINGS_2' =
    targetPensionAccount === 'IRP_PERSONAL'
      ? 'IRP_PERSONAL'
      : targetPensionAccount === 'PENSION_SAVINGS_2'
      ? 'PENSION_SAVINGS_2'
      : 'PENSION_SAVINGS_1';

  const targetAccountLabel =
    resolvedTargetAccount === 'IRP_PERSONAL'
      ? '개인형 IRP'
      : resolvedTargetAccount === 'PENSION_SAVINGS_2'
      ? '연금저축2'
      : '연금저축1';

  const targetTabPrefix =
    resolvedTargetAccount === 'PENSION_SAVINGS_2' ? '5번' : '4번';

  const shouldRecordLedger = autoRecordLedger !== false && transferAmt > 0;

  const [prevRows, maxRows] = await Promise.all([
    sql`SELECT cycle_no, memo FROM isa_cycles WHERE id = ${prevCycleId} LIMIT 1`,
    sql`SELECT COALESCE(MAX(cycle_no), 0) AS max_no FROM isa_cycles`,
  ]);

  if (prevRows.length === 0) {
    return {
      success: false,
      message: '해지 처리할 기존 ISA 회차 정보를 찾을 수 없습니다.',
    };
  }

  const prevCycleNo = Number(prevRows[0]?.cycle_no || 1);
  const prevMemo = String(prevRows[0]?.memo || '').trim();
  const closingNote = closeMemo?.trim()
    ? `[만기해지 ${closedDate} · ${targetAccountLabel} 전환 ${transferAmt.toLocaleString()}원] ${closeMemo.trim()}`
    : `[만기해지 ${closedDate}] ${targetAccountLabel} 전환 ${transferAmt.toLocaleString()}원`;
  const mergedPrevMemo = prevMemo ? `${prevMemo} / ${closingNote}` : closingNote;

  const nextCycleNo = Math.max(
    prevCycleNo + 1,
    Number(maxRows[0]?.max_no || 0) + 1
  );
  const cleanType = newIsaType === '서민형' ? '서민형' : '일반형';
  const cleanNewName =
    newAccountName?.trim() || `미래에셋 중개형 ISA (${nextCycleNo}기)`;
  const cleanNewMemo =
    newMemo?.trim() || `${prevCycleNo}기 만기 해지 후 ${nextCycleNo}기 신규 개설`;

  const customNote = closeMemo?.trim() ? ` (${closeMemo.trim()})` : '';
  const isaOutMemo = `${prevCycleNo}기 ISA 만기전환 → ${targetAccountLabel}${customNote}`;
  const pensionInMemo = `${prevCycleNo}기 ISA 만기전환 입금 (60일 특례)${customNote}`;

  // 기존 기수 마감 · 신규 기수 개설 · 양쪽 원장 기록을 단일 DB 트랜잭션으로 실행 (전부 성공 또는 전부 롤백)
  await sql.transaction((tx) => {
    const queries = [
      tx`
        UPDATE isa_cycles
        SET status = 'MATURED_CLOSED',
            closed_date = ${closedDate},
            transfer_to_pension_krw = ${transferAmt},
            memo = ${mergedPrevMemo},
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ${prevCycleId}
      `,
      tx`
        UPDATE isa_cycles
        SET status = 'MATURED_CLOSED',
            updated_at = CURRENT_TIMESTAMP
        WHERE status = 'ACTIVE' AND id <> ${prevCycleId}
      `,
      tx`
        INSERT INTO isa_cycles (
          cycle_no, account_name, isa_type, open_date, maturity_date, status, extended_count, memo
        )
        VALUES (
          ${nextCycleNo}, ${cleanNewName}, ${cleanType}, ${newOpenDate}, ${newMaturityDate}, 'ACTIVE', 0, ${cleanNewMemo}
        )
      `,
    ];

    if (shouldRecordLedger) {
      queries.push(
        tx`
          INSERT INTO transactions (account_code, tx_date, tx_type, tax_tag, amount_krw, memo)
          VALUES ('ISA_MIRAE', ${closedDate}, '출금(ISA만기전환)', 'ISA만기전환(출금)', ${-transferAmt}, ${isaOutMemo})
        `,
        tx`
          INSERT INTO transactions (account_code, tx_date, tx_type, tax_tag, amount_krw, memo)
          VALUES (${resolvedTargetAccount}, ${closedDate}, '입금(ISA만기전환)', 'ISA전환(특례)', ${transferAmt}, ${pensionInMemo})
        `
      );
    }

    return queries;
  });

  if (shouldRecordLedger) {
    await Promise.all([
      syncAccountPrincipal('ISA_MIRAE'),
      syncAccountPrincipal(resolvedTargetAccount),
    ]);
  }

  revalidatePath('/');

  const ledgerMsg = shouldRecordLedger
    ? ` · 원장 자동 기입 완료(5번 ISA -${transferAmt.toLocaleString()}원 / ${targetTabPrefix} ${targetAccountLabel} +${transferAmt.toLocaleString()}원)`
    : '';

  return {
    success: true,
    message: `${prevCycleNo}기 ISA를 만기 해지하고 ${nextCycleNo}기(${newOpenDate} ~ ${newMaturityDate})를 신규 개설했습니다.${ledgerMsg}`,
  };
}

export async function deleteIsaCycleAction(cycleId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const allRows =
    await sql`SELECT id, status FROM isa_cycles ORDER BY cycle_no DESC, id DESC`;
  if (allRows.length <= 1) {
    return {
      success: false,
      message:
        '최소 1개의 ISA 계좌 정보는 유지되어야 합니다. 날짜 변경은 [개설·만기 수정]을 이용해 주세요.',
    };
  }

  const target = allRows.find((r) => Number(r.id) === cycleId);
  const nextActiveRow = allRows.find((r) => Number(r.id) !== cycleId);

  if (target?.status === 'ACTIVE' && nextActiveRow) {
    await sql.transaction((tx) => [
      tx`DELETE FROM isa_cycles WHERE id = ${cycleId}`,
      tx`
        UPDATE isa_cycles
        SET status = 'ACTIVE',
            closed_date = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ${Number(nextActiveRow.id)}
      `,
    ]);
  } else {
    await sql`DELETE FROM isa_cycles WHERE id = ${cycleId}`;
  }

  revalidatePath('/');
  return { success: true, message: '선택한 ISA 회차 이력이 삭제되었습니다.' };
}

// =========================================================================
// 1. 비상금·학자금 원장 (입금 · 출금 · 배당 · 이자)
// =========================================================================

export async function saveEmergencyTxAction(params: {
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

  if (!isValidEmergencyAccount(accountCode)) {
    return { success: false, message: '올바른 계좌를 선택해 주세요.' };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(txDate)) {
    return { success: false, message: '거래일자 형식이 올바르지 않습니다.' };
  }

  const absAmount = Math.round(Math.abs(Number(amountKrw)));
  if (!absAmount || absAmount <= 0) {
    return {
      success: false,
      message: '금액을 1원 이상 올바르게 입력해 주세요.',
    };
  }

  const cleanType =
    txType?.trim() ||
    (accountCode === 'ISA_MIRAE' ? '입금(ISA납입)' : '입금(비공제원금)');
  const isWithdrawal = cleanType.startsWith('출금');
  const isDividend = cleanType.startsWith('배당');
  const isInterest = cleanType.startsWith('이자');

  const signedAmount = isWithdrawal ? -absAmount : absAmount;

  const taxTag =
    cleanType === '입금(ISA납입)'
      ? 'ISA비과세(납입)'
      : cleanType === '입금(ISA만기전환)'
      ? 'ISA전환(특례)'
      : cleanType === '입금(비공제원금)'
      ? '비공제(비과세원금)'
      : cleanType === '출금(학자금/비상금)'
      ? '원금인출(비과세)'
      : cleanType === '출금(ISA만기전환)'
      ? 'ISA만기전환(출금)'
      : isDividend
      ? '운용수익(배당)'
      : isInterest
      ? '운용수익(이자)'
      : '원금납입';

  const acctLabel = accountCode === 'ISA_MIRAE' ? '중개형 ISA' : '연금저축2';
  const cleanMemo =
    memo?.trim() || `${txDate.slice(0, 7)} ${acctLabel} ${cleanType}`;

  if (id && id > 0) {
    const prevRows = await sql`
      SELECT account_code FROM transactions
      WHERE id = ${id} AND account_code IN ('ISA_MIRAE', 'PENSION_SAVINGS_2')
      LIMIT 1
    `;
    const prevCode = prevRows[0]?.account_code as
      | EmergencyAccountCode
      | undefined;

    await sql`
      UPDATE transactions
      SET account_code = ${accountCode},
          tx_date = ${txDate},
          tx_type = ${cleanType},
          tax_tag = ${taxTag},
          amount_krw = ${signedAmount},
          memo = ${cleanMemo}
      WHERE id = ${id}
        AND account_code IN ('ISA_MIRAE', 'PENSION_SAVINGS_2')
    `;

    if (prevCode && prevCode !== accountCode) {
      await syncAccountPrincipal(prevCode);
    }
  } else {
    await sql`
      INSERT INTO transactions (account_code, tx_date, tx_type, tax_tag, amount_krw, memo)
      VALUES (${accountCode}, ${txDate}, ${cleanType}, ${taxTag}, ${signedAmount}, ${cleanMemo})
    `;
  }

  await syncAccountPrincipal(accountCode);
  revalidatePath('/');

  const displayAmount = isWithdrawal
    ? `-${absAmount.toLocaleString()}원`
    : `${absAmount.toLocaleString()}원`;

  return {
    success: true,
    message: id
      ? `[${acctLabel}] ${txDate} ${cleanType} 내역(${displayAmount})이 수정되었습니다.`
      : `[${acctLabel}] ${txDate} ${cleanType} ${displayAmount}이 DB에 등록되었습니다.`,
  };
}

export async function deleteEmergencyTxAction(txId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const deleted = await sql`
    DELETE FROM transactions
    WHERE id = ${txId}
      AND account_code IN ('ISA_MIRAE', 'PENSION_SAVINGS_2')
    RETURNING account_code
  `;

  const code = deleted[0]?.account_code as EmergencyAccountCode | undefined;
  if (code) {
    await syncAccountPrincipal(code);
  }
  revalidatePath('/');
  return { success: true, message: '선택한 원장 내역이 삭제되었습니다.' };
}
'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import {
  KTC_BASE_UNITS,
  KTC_MAX_UNITS,
  KTC_UNIT_PRICE_KRW,
} from '@/lib/spousePensionUtils';

const UNAUTH_MSG =
  '보안 인증이 필요합니다. 화면을 새로고침해 PIN을 다시 입력해 주세요.';

// 전체 이력의 직전 대비 증감 구좌(added_units) 중 실제 변경된 행만 단일 DB 트랜잭션으로 일괄 갱신
async function recalculateAddedUnits() {
  const rows = await sql`
    SELECT id, total_units, added_units, monthly_amount_krw
    FROM spouse_unit_changes
    ORDER BY effective_ym ASC, id ASC
  `;

  let prevUnits = KTC_BASE_UNITS;
  const updates: {
    id: number;
    addedUnits: number;
    monthlyAmountKrw: number;
  }[] = [];

  for (const row of rows) {
    const id = Number(row.id);
    const totalUnits = Number(row.total_units);
    const nextAddedUnits = totalUnits - prevUnits;
    const nextMonthlyAmountKrw = totalUnits * KTC_UNIT_PRICE_KRW;

    if (
      Number(row.added_units) !== nextAddedUnits ||
      Number(row.monthly_amount_krw) !== nextMonthlyAmountKrw
    ) {
      updates.push({
        id,
        addedUnits: nextAddedUnits,
        monthlyAmountKrw: nextMonthlyAmountKrw,
      });
    }
    prevUnits = totalUnits;
  }

  if (updates.length > 0) {
    await sql.transaction((tx) =>
      updates.map(
        (u) => tx`
          UPDATE spouse_unit_changes
          SET added_units = ${u.addedUnits},
              monthly_amount_krw = ${u.monthlyAmountKrw},
              updated_at = CURRENT_TIMESTAMP
          WHERE id = ${u.id}
        `
      )
    );
  }
}

// 1. 배우자 교직원공제회 장기저축 구좌 증설(변경) 등록 및 수정
export async function saveSpouseUnitChangeAction(params: {
  id?: number;
  effectiveYm: string;
  totalUnits: number;
  memo?: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const { id, effectiveYm, totalUnits, memo } = params;

  if (!/^\d{4}-\d{2}$/.test(effectiveYm)) {
    return {
      success: false,
      message: '적용 연월 형식을 YYYY-MM으로 입력해 주세요.',
    };
  }

  if (effectiveYm < '2026-11') {
    return {
      success: false,
      message:
        '2026년 10월(2,100구좌)까지는 기납부 확정 기준이므로 2026-11 이후 연월부터 입력해 주세요.',
    };
  }

  const cleanUnits = Math.round(Number(totalUnits));
  if (
    !Number.isFinite(cleanUnits) ||
    cleanUnits < 1 ||
    cleanUnits > KTC_MAX_UNITS
  ) {
    return {
      success: false,
      message: `변경 후 총 구좌수는 1구좌 이상 최대 ${KTC_MAX_UNITS.toLocaleString()}구좌 이하로 입력해 주세요.`,
    };
  }

  const monthlyAmountKrw = cleanUnits * KTC_UNIT_PRICE_KRW;
  const cleanMemo =
    memo?.trim() ||
    `${effectiveYm} 장기저축 ${cleanUnits.toLocaleString()}구좌 적용 (월 ${monthlyAmountKrw.toLocaleString()}원)`;

  if (id && id > 0) {
    const dup = await sql`
      SELECT id FROM spouse_unit_changes
      WHERE effective_ym = ${effectiveYm} AND id <> ${id}
      LIMIT 1
    `;
    if (dup.length > 0) {
      return {
        success: false,
        message: `${effectiveYm} 적용 내역이 이미 등록되어 있습니다. 해당 연월 행을 직접 수정해 주세요.`,
      };
    }

    await sql`
      UPDATE spouse_unit_changes
      SET effective_ym = ${effectiveYm},
          total_units = ${cleanUnits},
          monthly_amount_krw = ${monthlyAmountKrw},
          memo = ${cleanMemo},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${id}
    `;
  } else {
    await sql`
      INSERT INTO spouse_unit_changes (
        effective_ym, total_units, added_units, monthly_amount_krw, memo
      )
      VALUES (${effectiveYm}, ${cleanUnits}, 0, ${monthlyAmountKrw}, ${cleanMemo})
      ON CONFLICT (effective_ym)
      DO UPDATE SET
        total_units = EXCLUDED.total_units,
        monthly_amount_krw = EXCLUDED.monthly_amount_krw,
        memo = EXCLUDED.memo,
        updated_at = CURRENT_TIMESTAMP
    `;
  }

  await recalculateAddedUnits();
  revalidatePath('/');

  return {
    success: true,
    message: id
      ? `${effectiveYm} 장기저축 구좌 내역이 ${cleanUnits.toLocaleString()}구좌(월 ${monthlyAmountKrw.toLocaleString()}원)로 수정되었습니다.`
      : `${effectiveYm}부터 ${cleanUnits.toLocaleString()}구좌(월 ${monthlyAmountKrw.toLocaleString()}원) 증설 내역이 DB에 저장되었습니다.`,
  };
}

// 2. 구좌 증설 이력 삭제
export async function deleteSpouseUnitChangeAction(changeId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  await sql`
    DELETE FROM spouse_unit_changes
    WHERE id = ${changeId}
  `;

  await recalculateAddedUnits();
  revalidatePath('/');

  return {
    success: true,
    message: '선택한 구좌 증설 내역이 삭제되고 연금 예상액이 재계산되었습니다.',
  };
}
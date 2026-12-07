'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import { getKstTodayDateStr } from '@/lib/dateUtils';

const UNAUTH_MSG =
  '보안 인증이 필요합니다. 화면을 새로고침해 PIN을 다시 입력해 주세요.';

// 1. 마일스톤 완료 체크 토글 (한국 시간 KST 기준 완료일 자동 기록)
export async function toggleMilestoneCompletedAction(params: {
  id: number;
  isCompleted: boolean;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const { id, isCompleted } = params;
  const todayKst = getKstTodayDateStr();

  await sql`
    UPDATE milestones
    SET is_completed = ${isCompleted},
        completed_at = CASE
          WHEN ${isCompleted} THEN COALESCE(completed_at, ${todayKst}::date)
          ELSE NULL
        END
    WHERE id = ${id}
  `;

  revalidatePath('/');
  return {
    success: true,
    message: isCompleted
      ? `선택한 마일스톤을 완료 처리했습니다. (${todayKst})`
      : '선택한 마일스톤을 진행 예정 상태로 되돌렸습니다.',
  };
}

// 2. 마일스톤 실적(완료일 · 실제 실행 금액 · 메모) 저장
export async function saveMilestoneRecordAction(params: {
  id: number;
  isCompleted: boolean;
  completedAt: string | null;
  actualAmountKrw: number;
  actualNote: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const { id, isCompleted, completedAt, actualAmountKrw, actualNote } = params;
  const safeDate =
    completedAt && /^\d{4}-\d{2}-\d{2}$/.test(completedAt) ? completedAt : null;
  const safeAmount = Math.max(0, Math.round(Number(actualAmountKrw) || 0));
  const cleanNote = actualNote?.trim() || '';

  await sql`
    UPDATE milestones
    SET is_completed = ${isCompleted},
        completed_at = ${safeDate},
        actual_amount_krw = ${safeAmount},
        actual_note = ${cleanNote}
    WHERE id = ${id}
  `;

  revalidatePath('/');
  return {
    success: true,
    message: '마일스톤 실행 실적과 메모가 DB에 저장되었습니다.',
  };
}
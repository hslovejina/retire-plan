'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { runPolicyDetection } from '@/lib/policyDetector';
import { isAuthenticated } from '@/app/actions/auth';

const UNAUTHORIZED_MSG =
  '보안 인증이 만료되었습니다. 화면을 새로고침해 PIN을 다시 입력해 주세요.';

// 1. 수동 버튼 클릭으로 최신 정부 정책 즉시 점검
export async function checkPolicyUpdatesAction() {
  if (!(await isAuthenticated())) {
    return { success: false, insertedCount: 0, message: UNAUTHORIZED_MSG };
  }
  const result = await runPolicyDetection();
  if (result.insertedCount > 0) {
    revalidatePath('/');
  }
  return result;
}

// 2. 원클릭 반자동 승인 (단일 DB 트랜잭션 원자적 반영)
export async function approvePolicyProposalAction(
  proposalId: number,
  overrideValue?: number
) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTHORIZED_MSG };
  }

  const rows = await sql`
    SELECT * FROM policy_proposals WHERE id = ${proposalId} LIMIT 1
  `;
  if (rows.length === 0) {
    return { success: false, message: '해당 정책 제안 내역을 찾을 수 없습니다.' };
  }

  const proposal = rows[0];
  const finalValue =
    overrideValue !== undefined && !Number.isNaN(overrideValue)
      ? overrideValue
      : Number(proposal.proposed_value_num);

  await sql.transaction((tx) => {
    const queries = [];
    if (proposal.change_type === 'PARAM_AUTO') {
      queries.push(
        tx`
          INSERT INTO policy_rules (
            rule_key, effective_year, category, label, value_num, unit, law_basis, updated_at
          )
          VALUES (
            ${proposal.rule_key},
            ${Number(proposal.effective_year)},
            ${proposal.category},
            ${proposal.label},
            ${finalValue},
            ${proposal.unit},
            ${proposal.law_basis || '사용자 원클릭 승인 반영'},
            CURRENT_TIMESTAMP
          )
          ON CONFLICT (rule_key, effective_year)
          DO UPDATE SET
            value_num = EXCLUDED.value_num,
            law_basis = EXCLUDED.law_basis,
            updated_at = CURRENT_TIMESTAMP
        `
      );
    }

    queries.push(
      tx`
        UPDATE policy_proposals
        SET status = 'APPROVED',
            proposed_value_num = ${finalValue},
            resolved_at = CURRENT_TIMESTAMP
        WHERE id = ${proposalId}
      `
    );
    return queries;
  });

  revalidatePath('/');
  return {
    success: true,
    message: `[${proposal.effective_year}년 ${proposal.label}] 변경안이 앱 정책 DB에 즉시 적용되었습니다.`,
  };
}

// 3. 정책 변경안 무시(거절)
export async function rejectPolicyProposalAction(proposalId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTHORIZED_MSG };
  }

  await sql`
    UPDATE policy_proposals
    SET status = 'REJECTED',
        resolved_at = CURRENT_TIMESTAMP
    WHERE id = ${proposalId}
  `;

  revalidatePath('/');
  return { success: true, message: '해당 정책 제안을 무시(거절) 처리했습니다.' };
}

// 4. 승인된 정책을 이전 상태로 안전하게 되돌리기 (단일 DB 트랜잭션 원자적 롤백)
export async function rollbackPolicyProposalAction(proposalId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTHORIZED_MSG };
  }

  const rows = await sql`
    SELECT * FROM policy_proposals WHERE id = ${proposalId} LIMIT 1
  `;
  if (rows.length === 0) {
    return { success: false, message: '이력을 찾을 수 없습니다.' };
  }

  const proposal = rows[0];
  const restoreExisting =
    proposal.existed_before &&
    proposal.current_value_num !== null &&
    proposal.current_value_num !== undefined;

  await sql.transaction((tx) => [
    restoreExisting
      ? tx`
          UPDATE policy_rules
          SET value_num = ${Number(proposal.current_value_num)},
              updated_at = CURRENT_TIMESTAMP
          WHERE rule_key = ${proposal.rule_key}
            AND effective_year = ${Number(proposal.effective_year)}
        `
      : tx`
          DELETE FROM policy_rules
          WHERE rule_key = ${proposal.rule_key}
            AND effective_year = ${Number(proposal.effective_year)}
        `,
    tx`
      UPDATE policy_proposals
      SET status = 'PENDING',
          resolved_at = NULL
      WHERE id = ${proposalId}
    `,
  ]);

  revalidatePath('/');
  return {
    success: true,
    message: `[${proposal.effective_year}년 ${proposal.label}] 이전 상태로 복원하고 승인 대기함으로 되돌렸습니다.`,
  };
}

// 5. 사용자가 직접 뉴스/고시를 보고 승인 대기함에 제안 추가
export async function createManualPolicyProposalAction(params: {
  ruleKey: string;
  effectiveYear: number;
  proposedValueNum: number;
  summary: string;
  lawBasis: string;
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTHORIZED_MSG };
  }

  const exactRows = await sql`
    SELECT * FROM policy_rules
    WHERE rule_key = ${params.ruleKey}
      AND effective_year = ${params.effectiveYear}
    LIMIT 1
  `;

  const latestRows = await sql`
    SELECT * FROM policy_rules
    WHERE rule_key = ${params.ruleKey}
    ORDER BY effective_year DESC
    LIMIT 1
  `;

  if (latestRows.length === 0) {
    return { success: false, message: '존재하지 않는 정책 코드입니다.' };
  }

  const existedBefore = exactRows.length > 0;
  const base = existedBefore ? exactRows[0] : latestRows[0];

  await sql`
    INSERT INTO policy_proposals (
      rule_key, effective_year, category, label, change_type,
      current_value_num, proposed_value_num, unit,
      summary, law_basis, source_url, confidence_status, status, existed_before
    )
    VALUES (
      ${base.rule_key},
      ${params.effectiveYear},
      ${base.category},
      ${base.label},
      'PARAM_AUTO',
      ${Number(base.value_num)},
      ${params.proposedValueNum},
      ${base.unit},
      ${params.summary || '사용자 직접 등록 정책 변경안'},
      ${params.lawBasis || '사용자 확인 고시'},
      '',
      '시행확정',
      'PENDING',
      ${existedBefore}
    )
  `;

  revalidatePath('/');
  return {
    success: true,
    message:
      '승인 대기함에 정책 변경안이 등록되었습니다. 내용을 확인한 뒤 원클릭 승인하세요.',
  };
}

// 6. 승인·거절 이력 항목 삭제
export async function deletePolicyProposalAction(proposalId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTHORIZED_MSG };
  }

  await sql`
    DELETE FROM policy_proposals
    WHERE id = ${proposalId}
  `;

  revalidatePath('/');
  return { success: true, message: '선택한 정책 이력을 목록에서 삭제했습니다.' };
}
import { PolicyRuleRow } from '@/types/pension';

/**
 * 특정 연도(targetYear)에 적용되는 최신 확정 정책 수치를 반환합니다.
 * 예: 2026년 거래는 effective_year <= 2026 중 가장 최신(2026)을 사용
 */
export function getPolicyValue(
  rules: PolicyRuleRow[],
  ruleKey: string,
  targetYear: number,
  fallback: number
): number {
  const matched = rules
    .filter((r) => r.rule_key === ruleKey && Number(r.effective_year) <= targetYear)
    .sort((a, b) => Number(b.effective_year) - Number(a.effective_year));

  if (matched.length > 0) {
    return Number(matched[0].value_num);
  }

  // 해당 연도 이하 규칙이 없으면 가장 이른 등록값을 사용
  const anyMatched = rules
    .filter((r) => r.rule_key === ruleKey)
    .sort((a, b) => Number(a.effective_year) - Number(b.effective_year));

  return anyMatched.length > 0 ? Number(anyMatched[0].value_num) : fallback;
}

export function formatPolicyNumber(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '-';
  }
  const num = Number(value);
  if (unit === '원') {
    return `${Math.round(num).toLocaleString()}원`;
  }
  if (unit === '%') {
    return `${num}%`;
  }
  if (unit === '개월') {
    return `${num}개월`;
  }
  return `${num} (${unit})`;
}
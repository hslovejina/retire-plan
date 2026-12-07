export interface AccountRow {
  id: number;
  account_code: string;
  account_name: string;
  institution: string;
  layer_type: string;
  tax_rule: string;
  principal_krw: number | string;
  current_balance_krw: number | string;
  annual_limit_krw: number | string;
}

export interface TransactionRow {
  id: number;
  account_code: string;
  tx_date: string | Date;
  tx_type: string;
  tax_tag: string;
  amount_krw: number | string;
  memo: string;
}

export interface MilestoneRow {
  id: number;
  step_no: number;
  target_period: string;
  title: string;
  detail: string;
  target_amount_krw: number | string;
  is_completed: boolean;
  completed_at?: string | null;
  actual_amount_krw?: number | string | null;
  actual_note?: string | null;
}

export interface PolicyRuleRow {
  id: number;
  rule_key: string;
  effective_year: number;
  category: string;
  label: string;
  value_num: number;
  unit: string;
  law_basis: string | null;
  updated_at: string | Date;
}

export interface PolicyProposalRow {
  id: number;
  rule_key: string;
  effective_year: number;
  category: string;
  label: string;
  change_type: 'PARAM_AUTO' | 'LOGIC_NOTICE';
  current_value_num: number | null;
  proposed_value_num: number;
  unit: string;
  summary: string;
  law_basis: string | null;
  source_url: string | null;
  confidence_status: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  existed_before?: boolean;
  detected_at: string | Date;
  resolved_at: string | Date | null;
}

export type TabKey =
  | 'total'
  | 'national'
  | 'retirement'
  | 'personal'
  | 'emergency'
  | 'roadmap'
  | 'spouse';

export interface PortfolioHoldingRow {
  id: number;
  account_code: string;
  asset_type: '위험자산' | '안전자산';
  product_name: string;
  ticker: string;
  current_price: number | string;
  avg_buy_price?: number | string | null;
  quantity: number | string;
  is_cash: boolean;
  cash_amount_krw: number | string;
  price_updated_at: string | Date | null;
}

export interface IsaCycleRow {
  id: number;
  cycle_no: number;
  account_name: string;
  isa_type: '일반형' | '서민형';
  open_date: string;
  maturity_date: string;
  status: 'ACTIVE' | 'MATURED_CLOSED';
  extended_count: number;
  closed_date: string | null;
  transfer_to_pension_krw: number | string;
  memo: string;
}

export interface SpouseUnitChangeRow {
  id: number;
  effective_ym: string; // 'YYYY-MM'
  total_units: number; // 변경 후 총 구좌 (예: 2150 ~ 2500)
  added_units: number; // 직전 대비 증감 구좌 (예: +50)
  monthly_amount_krw: number; // total_units * 600
  memo: string;
}

export interface AssetSnapshotRow {
  id: number;
  snapshot_ym: string;
  nps_principal_krw: number | string;
  dc_eval_krw: number | string;
  personal_eval_krw: number | string;
  emergency_eval_krw: number | string;
  invest_principal_krw: number | string;
  invest_eval_krw: number | string;
  grand_total_krw: number | string;
  note: string;
  created_at?: string | Date;
}
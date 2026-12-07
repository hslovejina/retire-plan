import {
  AccountRow,
  AssetSnapshotRow,
  IsaCycleRow,
  MilestoneRow,
  PolicyRuleRow,
  PortfolioHoldingRow,
  SpouseUnitChangeRow,
  TransactionRow,
} from '@/types/pension';

import { formatTxDate, getTodayDateStr } from '@/lib/dateUtils';

const ACCOUNT_NAME_MAP: Record<string, string> = {
  NPS_MAIN: '1층 국민연금',
  DC_SHINHAN: '2층 신한은행 DC',
  PENSION_SAVINGS_1: '3층 미래에셋 연금저축1',
  IRP_PERSONAL: '3층 미래에셋 개인형 IRP',
  ISA_MIRAE: '비상금 미래에셋 중개형 ISA',
  PENSION_SAVINGS_2: '학자금 미래에셋 연금저축2',
};

function escapeCsvCell(
  val: string | number | boolean | null | undefined
): string {
  const str = val === null || val === undefined ? '' : String(val);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerCsvDownload(
  filename: string,
  headers: string[],
  rows: (string | number)[][]
) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportTransactionsCsv(transactions: TransactionRow[]) {
  const today = getTodayDateStr();
  const headers = [
    '거래일자',
    '계좌코드',
    '계좌명',
    '구분',
    '과세코드',
    '금액(원)',
    '비고',
  ];
  const rows = transactions.map((tx) => [
    formatTxDate(tx.tx_date),
    tx.account_code,
    ACCOUNT_NAME_MAP[tx.account_code] || tx.account_code,
    tx.tx_type,
    tx.tax_tag,
    Number(tx.amount_krw || 0),
    tx.memo || '',
  ]);
  triggerCsvDownload(`retire-plan_원장백업_${today}.csv`, headers, rows);
}

export function exportHoldingsCsv(holdings: PortfolioHoldingRow[]) {
  const today = getTodayDateStr();
  const headers = [
    '계좌코드',
    '계좌명',
    '자산구분',
    '상품명',
    '종목코드',
    '현재가(원)',
    '평균매입단가(원)',
    '보유수량',
    '평가금액(원)',
    '매입금액(원)',
    '평가손익(원)',
    '수익률(%)',
  ];
  const rows = holdings.map((h) => {
    const isCash = Boolean(h.is_cash);
    const currentPrice = isCash ? 1 : Number(h.current_price || 0);
    const avgBuyPrice = isCash ? 0 : Number(h.avg_buy_price || 0);
    const qty = isCash ? 0 : Number(h.quantity || 0);
    const evalAmt = isCash
      ? Math.max(0, Math.round(Number(h.cash_amount_krw || 0)))
      : Math.round(currentPrice * qty);
    const costBasis =
      !isCash && avgBuyPrice > 0 ? Math.round(avgBuyPrice * qty) : 0;
    const profit = costBasis > 0 ? evalAmt - costBasis : 0;
    const returnPct =
      costBasis > 0 ? Number(((profit / costBasis) * 100).toFixed(2)) : 0;

    return [
      h.account_code,
      ACCOUNT_NAME_MAP[h.account_code] || h.account_code,
      h.asset_type,
      h.product_name,
      h.ticker || '-',
      currentPrice,
      avgBuyPrice,
      qty,
      evalAmt,
      costBasis,
      profit,
      returnPct,
    ];
  });
  triggerCsvDownload(`retire-plan_포트폴리오백업_${today}.csv`, headers, rows);
}

export function exportSpouseUnitChangesCsv(changes: SpouseUnitChangeRow[]) {
  const today = getTodayDateStr();
  const headers = [
    '적용연월',
    '증설(증감)구좌',
    '변경후총구좌',
    '변경후월납입액(원)',
    '비고',
  ];
  const rows = changes.map((c) => [
    c.effective_ym,
    Number(c.added_units || 0),
    Number(c.total_units || 0),
    Number(c.monthly_amount_krw || 0),
    c.memo || '',
  ]);
  triggerCsvDownload(`retire-plan_배우자구좌백업_${today}.csv`, headers, rows);
}

export function exportFullBackupJson(payload: {
  accounts: AccountRow[];
  transactions: TransactionRow[];
  holdings: PortfolioHoldingRow[];
  isaCycles: IsaCycleRow[];
  milestones: MilestoneRow[];
  policyRules: PolicyRuleRow[];
  spouseUnitChanges: SpouseUnitChangeRow[];
  assetSnapshots?: AssetSnapshotRow[];
}) {
  const today = getTodayDateStr();
  const backupData = {
    app: 'retire-plan',
    version: 1,
    exportedAt: new Date().toISOString(),
    counts: {
      accounts: payload.accounts.length,
      transactions: payload.transactions.length,
      holdings: payload.holdings.length,
      isaCycles: payload.isaCycles.length,
      milestones: payload.milestones.length,
      policyRules: payload.policyRules.length,
      spouseUnitChanges: payload.spouseUnitChanges.length,
      assetSnapshots: payload.assetSnapshots?.length ?? 0,
    },
    data: {
      ...payload,
      assetSnapshots: payload.assetSnapshots ?? [],
    },
  };

  const jsonContent = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonContent], {
    type: 'application/json;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `retire-plan_전체백업_${today}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
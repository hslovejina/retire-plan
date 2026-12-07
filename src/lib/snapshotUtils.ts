import { sql } from '@/lib/db';
import { getKstTodayDateStr } from '@/lib/dateUtils';
import { BASE_NPS_FIXED_PRINCIPAL } from '@/lib/npsUtils';
import { isDividendTx, isInterestTx, sumHoldingsEval } from '@/lib/txUtils';
import {
  AccountRow,
  PortfolioHoldingRow,
  TransactionRow,
} from '@/types/pension';

export async function captureCurrentAssetSnapshot(options?: {
  note?: string;
  source?: 'manual' | 'cron';
}) {
  const snapshotYm = getKstTodayDateStr().slice(0, 7);

  const [accountsRaw, transactionsRaw, holdingsRaw] = await Promise.all([
    sql`SELECT account_code, current_balance_krw FROM accounts`,
    sql`SELECT account_code, tx_type, amount_krw FROM transactions`,
    sql`SELECT account_code, current_price, quantity, is_cash, cash_amount_krw FROM portfolio_holdings`,
  ]);

  const accounts = accountsRaw as unknown as AccountRow[];
  const transactions = transactionsRaw as unknown as TransactionRow[];
  const holdings = holdingsRaw as unknown as PortfolioHoldingRow[];

  const npsAddedPrincipal = transactions
    .filter((t) => t.account_code === 'NPS_MAIN')
    .reduce((s, t) => s + Number(t.amount_krw || 0), 0);
  const npsPrincipal = BASE_NPS_FIXED_PRINCIPAL + npsAddedPrincipal;

  const dcPurePrincipal = transactions
    .filter(
      (t) =>
        t.account_code === 'DC_SHINHAN' &&
        !isDividendTx(t.tx_type) &&
        !isInterestTx(t.tx_type)
    )
    .reduce((s, t) => s + Math.abs(Number(t.amount_krw || 0)), 0);

  const dcAccountFallback = Number(
    accounts.find((a) => a.account_code === 'DC_SHINHAN')
      ?.current_balance_krw || 0
  );
  const dcEvalRaw = sumHoldingsEval(holdings, 'DC_SHINHAN');
  const dcEval =
    dcEvalRaw > 0 ? dcEvalRaw : dcAccountFallback || dcPurePrincipal;

  const calcPureIn = (code: string) =>
    Math.max(
      0,
      transactions
        .filter(
          (t) =>
            t.account_code === code &&
            !isDividendTx(t.tx_type) &&
            !isInterestTx(t.tx_type)
        )
        .reduce((s, t) => s + Number(t.amount_krw || 0), 0)
    );

  const ps1Principal = calcPureIn('PENSION_SAVINGS_1');
  const irpPrincipal = calcPureIn('IRP_PERSONAL');
  const ps1EvalRaw = sumHoldingsEval(holdings, 'PENSION_SAVINGS_1');
  const irpEvalRaw = sumHoldingsEval(holdings, 'IRP_PERSONAL');
  const personalEval =
    (ps1EvalRaw > 0 ? ps1EvalRaw : ps1Principal) +
    (irpEvalRaw > 0 ? irpEvalRaw : irpPrincipal);

  const isaPrincipal = calcPureIn('ISA_MIRAE');
  const ps2Principal = calcPureIn('PENSION_SAVINGS_2');
  const isaEvalRaw = sumHoldingsEval(holdings, 'ISA_MIRAE');
  const ps2EvalRaw = sumHoldingsEval(holdings, 'PENSION_SAVINGS_2');
  const emergencyEval =
    (isaEvalRaw > 0 ? isaEvalRaw : isaPrincipal) +
    (ps2EvalRaw > 0 ? ps2EvalRaw : ps2Principal);

  const investPrincipal =
    dcPurePrincipal + ps1Principal + irpPrincipal + isaPrincipal + ps2Principal;
  const investEval = dcEval + personalEval + emergencyEval;
  const grandTotal = npsPrincipal + investEval;

  const cleanNote =
    options?.note?.trim() ||
    (options?.source === 'cron'
      ? `${snapshotYm} 매월 1일 자동 스냅샷`
      : `${snapshotYm} 수동 기록`);

  await sql`
    INSERT INTO asset_snapshots (
      snapshot_ym,
      nps_principal_krw,
      dc_eval_krw,
      personal_eval_krw,
      emergency_eval_krw,
      invest_principal_krw,
      invest_eval_krw,
      grand_total_krw,
      note,
      updated_at
    )
    VALUES (
      ${snapshotYm},
      ${npsPrincipal},
      ${dcEval},
      ${personalEval},
      ${emergencyEval},
      ${investPrincipal},
      ${investEval},
      ${grandTotal},
      ${cleanNote},
      CURRENT_TIMESTAMP
    )
    ON CONFLICT (snapshot_ym)
    DO UPDATE SET
      nps_principal_krw = EXCLUDED.nps_principal_krw,
      dc_eval_krw = EXCLUDED.dc_eval_krw,
      personal_eval_krw = EXCLUDED.personal_eval_krw,
      emergency_eval_krw = EXCLUDED.emergency_eval_krw,
      invest_principal_krw = EXCLUDED.invest_principal_krw,
      invest_eval_krw = EXCLUDED.invest_eval_krw,
      grand_total_krw = EXCLUDED.grand_total_krw,
      note = EXCLUDED.note,
      updated_at = CURRENT_TIMESTAMP
  `;

  return {
    snapshotYm,
    npsPrincipal,
    dcEval,
    personalEval,
    emergencyEval,
    investPrincipal,
    investEval,
    grandTotal,
  };
}
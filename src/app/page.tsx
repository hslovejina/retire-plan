import { connection } from 'next/server';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import PinGate from '@/components/PinGate';
import DashboardShell from '@/components/DashboardShell';
import {
  AccountRow,
  TransactionRow,
  MilestoneRow,
  PolicyRuleRow,
  PolicyProposalRow,
  PortfolioHoldingRow,
  IsaCycleRow,
  SpouseUnitChangeRow,
  AssetSnapshotRow,
} from '@/types/pension';

export const instant = false;

export default async function HomePage() {
  await connection();

  const isCookieAuthenticated = await isAuthenticated();

  if (!isCookieAuthenticated) {
    return <PinGate initialUnlocked={false}>{null}</PinGate>;
  }

  const [
    accounts,
    allTransactionsRaw,
    allHoldingsRaw,
    isaCycles,
    milestones,
    policyRules,
    policyProposals,
    spouseUnitChanges,
    assetSnapshots,
  ] = await Promise.all([
    sql`SELECT * FROM accounts ORDER BY id ASC`,
    sql`
      SELECT id, account_code, to_char(tx_date, 'YYYY-MM-DD') AS tx_date, tx_type, tax_tag, amount_krw, memo
      FROM transactions
      ORDER BY tx_date DESC, id DESC
    `,
    sql`
      SELECT * FROM portfolio_holdings
      ORDER BY is_cash ASC, account_code ASC, id ASC
    `,
    sql`
      SELECT
        id,
        cycle_no,
        account_name,
        isa_type,
        to_char(open_date, 'YYYY-MM-DD') AS open_date,
        to_char(maturity_date, 'YYYY-MM-DD') AS maturity_date,
        status,
        extended_count,
        CASE WHEN closed_date IS NOT NULL THEN to_char(closed_date, 'YYYY-MM-DD') ELSE NULL END AS closed_date,
        transfer_to_pension_krw,
        memo
      FROM isa_cycles
      ORDER BY cycle_no DESC, id DESC
    `,
    sql`
      SELECT
        id,
        step_no,
        target_period,
        title,
        detail,
        target_amount_krw,
        is_completed,
        CASE WHEN completed_at IS NOT NULL THEN to_char(completed_at, 'YYYY-MM-DD') ELSE NULL END AS completed_at,
        actual_amount_krw,
        actual_note
      FROM milestones
      ORDER BY step_no ASC
    `,
    sql`SELECT * FROM policy_rules ORDER BY category ASC, rule_key ASC, effective_year DESC`,
    sql`SELECT * FROM policy_proposals ORDER BY detected_at DESC`,
    sql`
      SELECT id, effective_ym, total_units, added_units, monthly_amount_krw, memo
      FROM spouse_unit_changes
      ORDER BY effective_ym DESC, id DESC
    `,
    sql`
      SELECT
        id,
        snapshot_ym,
        nps_principal_krw,
        dc_eval_krw,
        personal_eval_krw,
        emergency_eval_krw,
        invest_principal_krw,
        invest_eval_krw,
        grand_total_krw,
        note
      FROM asset_snapshots
      ORDER BY snapshot_ym DESC, id DESC
    `,
  ]);

  const allTransactions = allTransactionsRaw as unknown as TransactionRow[];
  const allHoldings = allHoldingsRaw as unknown as PortfolioHoldingRow[];

  const npsTransactions: TransactionRow[] = [];
  const dcTransactions: TransactionRow[] = [];
  const personalTransactions: TransactionRow[] = [];
  const emergencyTransactions: TransactionRow[] = [];

  for (const tx of allTransactions) {
    if (tx.account_code === 'NPS_MAIN') {
      npsTransactions.push(tx);
    } else if (tx.account_code === 'DC_SHINHAN') {
      dcTransactions.push(tx);
    } else if (
      tx.account_code === 'PENSION_SAVINGS_1' ||
      tx.account_code === 'IRP_PERSONAL'
    ) {
      personalTransactions.push(tx);
    } else if (
      tx.account_code === 'ISA_MIRAE' ||
      tx.account_code === 'PENSION_SAVINGS_2'
    ) {
      emergencyTransactions.push(tx);
    }
  }

  const dcHoldings: PortfolioHoldingRow[] = [];
  const personalHoldings: PortfolioHoldingRow[] = [];
  const emergencyHoldings: PortfolioHoldingRow[] = [];

  for (const holding of allHoldings) {
    if (holding.account_code === 'DC_SHINHAN') {
      dcHoldings.push(holding);
    } else if (
      holding.account_code === 'PENSION_SAVINGS_1' ||
      holding.account_code === 'IRP_PERSONAL'
    ) {
      personalHoldings.push(holding);
    } else if (
      holding.account_code === 'ISA_MIRAE' ||
      holding.account_code === 'PENSION_SAVINGS_2'
    ) {
      emergencyHoldings.push(holding);
    }
  }

  return (
    <PinGate initialUnlocked={true}>
      <DashboardShell
        accounts={accounts as unknown as AccountRow[]}
        npsTransactions={npsTransactions}
        dcTransactions={dcTransactions}
        dcHoldings={dcHoldings}
        personalTransactions={personalTransactions}
        personalHoldings={personalHoldings}
        emergencyTransactions={emergencyTransactions}
        emergencyHoldings={emergencyHoldings}
        isaCycles={isaCycles as unknown as IsaCycleRow[]}
        milestones={milestones as unknown as MilestoneRow[]}
        policyRules={policyRules as unknown as PolicyRuleRow[]}
        policyProposals={policyProposals as unknown as PolicyProposalRow[]}
        spouseUnitChanges={spouseUnitChanges as unknown as SpouseUnitChangeRow[]}
        assetSnapshots={assetSnapshots as unknown as AssetSnapshotRow[]}
      />
    </PinGate>
  );
}
import { sql } from '@/lib/db';
import { BASE_NPS_FIXED_PRINCIPAL } from '@/lib/npsUtils';

export const INVEST_ACCOUNT_CODES = [
  'DC_SHINHAN',
  'PENSION_SAVINGS_1',
  'IRP_PERSONAL',
  'ISA_MIRAE',
  'PENSION_SAVINGS_2',
] as const;

export type InvestAccountCode = (typeof INVEST_ACCOUNT_CODES)[number];

export const ACCOUNT_LABEL_MAP: Record<InvestAccountCode, string> = {
  DC_SHINHAN: '신한은행 DC',
  PENSION_SAVINGS_1: '연금저축1',
  IRP_PERSONAL: '개인형 IRP',
  ISA_MIRAE: '중개형 ISA',
  PENSION_SAVINGS_2: '연금저축2',
};

export function isValidInvestAccount(code: string): code is InvestAccountCode {
  return (INVEST_ACCOUNT_CODES as readonly string[]).includes(code);
}

// 투자 계좌(3·4·5번 탭) 순수 납입원금 동기화 (배당·이자 제외)
export async function syncAccountPrincipal(accountCode: InvestAccountCode) {
  const rows = await sql`
    SELECT COALESCE(SUM(amount_krw), 0) AS total_principal
    FROM transactions
    WHERE account_code = ${accountCode}
      AND tx_type NOT LIKE '배당%'
      AND tx_type NOT LIKE '이자%'
  `;
  const totalPrincipal = Math.max(0, Number(rows[0]?.total_principal || 0));

  if (accountCode === 'ISA_MIRAE') {
    await sql`
      UPDATE accounts
      SET principal_krw = ${totalPrincipal},
          updated_at = CURRENT_TIMESTAMP
      WHERE account_code IN ('ISA_MIRAE', 'ISA_MAIN', 'ISA_BROKERAGE')
    `;
  } else {
    await sql`
      UPDATE accounts
      SET principal_krw = ${totalPrincipal},
          updated_at = CURRENT_TIMESTAMP
      WHERE account_code = ${accountCode}
    `;
  }
}

// 투자 계좌(3·4·5번 탭) 현재 평가금액 동기화 (보유 종목 + 현금성 대기자산)
export async function syncAccountBalance(accountCode: InvestAccountCode) {
  const rows = await sql`
    SELECT
      COALESCE(
        SUM(
          CASE
            WHEN is_cash = TRUE THEN cash_amount_krw
            ELSE ROUND(current_price * quantity)
          END
        ),
        0
      ) AS total_balance
    FROM portfolio_holdings
    WHERE account_code = ${accountCode}
  `;
  const totalBalance = Number(rows[0]?.total_balance || 0);

  if (accountCode === 'ISA_MIRAE') {
    await sql`
      UPDATE accounts
      SET current_balance_krw = ${totalBalance},
          updated_at = CURRENT_TIMESTAMP
      WHERE account_code IN ('ISA_MIRAE', 'ISA_MAIN', 'ISA_BROKERAGE')
    `;
  } else {
    await sql`
      UPDATE accounts
      SET current_balance_krw = ${totalBalance},
          updated_at = CURRENT_TIMESTAMP
      WHERE account_code = ${accountCode}
    `;
  }
}

// 1층 국민연금 누적 원금 동기화
export async function syncNpsAccountPrincipal() {
  const sumRows = await sql`
    SELECT COALESCE(SUM(amount_krw), 0) AS added_total
    FROM transactions
    WHERE account_code = 'NPS_MAIN'
  `;
  const addedTotal = Number(sumRows[0]?.added_total || 0);
  const newTotalPrincipal = BASE_NPS_FIXED_PRINCIPAL + addedTotal;

  await sql`
    UPDATE accounts
    SET principal_krw = ${newTotalPrincipal},
        current_balance_krw = ${newTotalPrincipal},
        updated_at = CURRENT_TIMESTAMP
    WHERE account_code = 'NPS_MAIN'
  `;
}
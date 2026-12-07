'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import { classifyDcAssetType, fetchNaverStockQuote } from '@/lib/naverStock';
import {
  ACCOUNT_LABEL_MAP,
  INVEST_ACCOUNT_CODES,
  InvestAccountCode,
  isValidInvestAccount,
  syncAccountBalance,
} from '@/lib/accountSync';

const UNAUTH_MSG = '보안 인증이 필요합니다. 화면을 새로고침해 PIN을 다시 입력해 주세요.';

// 1. 네이버증권 종목코드 단건 조회
export async function lookupTickerAction(ticker: string) {
  if (!(await isAuthenticated())) {
    return {
      success: false,
      ticker,
      stockName: '',
      currentPrice: 0,
      assetType: '위험자산' as const,
      message: UNAUTH_MSG,
    };
  }
  return fetchNaverStockQuote(ticker);
}

// 2. 보유 투자 종목 등록 및 수정 (평균 매입단가 avg_buy_price 지원)
export async function saveHoldingAction(params: {
  id?: number;
  accountCode: string;
  allowedAccounts?: readonly InvestAccountCode[];
  productName: string;
  ticker: string;
  currentPrice: number;
  avgBuyPrice?: number;
  quantity: number;
  assetTypeOverride?: 'AUTO' | '위험자산' | '안전자산';
}) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const allowed = params.allowedAccounts ?? INVEST_ACCOUNT_CODES;
  if (
    !isValidInvestAccount(params.accountCode) ||
    !allowed.includes(params.accountCode)
  ) {
    return { success: false, message: '올바른 투자 계좌를 선택해 주세요.' };
  }

  const cleanTicker = params.ticker.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');
  let finalName = params.productName.trim();
  let finalPrice = Number(params.currentPrice) || 0;
  const finalAvgBuyPrice = Math.max(0, Number(params.avgBuyPrice) || 0);
  let priceUpdated = false;

  // 상품명 또는 현재가가 비어 있을 때만 네이버증권 자동 조회
  if (cleanTicker.length >= 5 && (!finalName || finalPrice <= 0)) {
    const quote = await fetchNaverStockQuote(cleanTicker);
    if (quote.success && quote.currentPrice > 0) {
      if (finalPrice <= 0) finalPrice = quote.currentPrice;
      if (!finalName) finalName = quote.stockName;
      priceUpdated = true;
    }
  }

  if (!finalName) {
    return {
      success: false,
      message: '상품명을 입력하거나 종목코드 조회를 진행해 주세요.',
    };
  }

  const qty = Number(params.quantity);
  if (Number.isNaN(qty) || qty < 0) {
    return { success: false, message: '현재수량을 0 이상으로 입력해 주세요.' };
  }

  if (finalPrice <= 0) {
    return {
      success: false,
      message: '현재가를 입력하거나 올바른 종목코드를 입력해 주세요.',
    };
  }

  const finalAssetType: '위험자산' | '안전자산' =
    params.assetTypeOverride && params.assetTypeOverride !== 'AUTO'
      ? params.assetTypeOverride
      : classifyDcAssetType(finalName, false);

  const acctLabel = ACCOUNT_LABEL_MAP[params.accountCode];

  if (params.id && params.id > 0) {
    const prevRows = await sql`
      SELECT account_code FROM portfolio_holdings
      WHERE id = ${params.id} AND is_cash = FALSE
      LIMIT 1
    `;
    const prevCode = prevRows[0]?.account_code as string | undefined;

    if (!prevCode || !isValidInvestAccount(prevCode) || !allowed.includes(prevCode)) {
      return { success: false, message: '수정할 보유 종목을 찾을 수 없습니다.' };
    }

    await sql`
      UPDATE portfolio_holdings
      SET account_code = ${params.accountCode},
          asset_type = ${finalAssetType},
          product_name = ${finalName},
          ticker = ${cleanTicker},
          current_price = ${finalPrice},
          avg_buy_price = ${finalAvgBuyPrice},
          quantity = ${qty},
          price_updated_at = CASE
            WHEN ${priceUpdated} THEN CURRENT_TIMESTAMP
            ELSE price_updated_at
          END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${params.id} AND is_cash = FALSE
    `;

    if (prevCode !== params.accountCode) {
      await syncAccountBalance(prevCode);
    }
  } else {
    const hasTickerPrice = cleanTicker.length >= 5 && finalPrice > 0;
    await sql`
      INSERT INTO portfolio_holdings (
        account_code, asset_type, product_name, ticker,
        current_price, avg_buy_price, quantity, is_cash, cash_amount_krw, price_updated_at
      )
      VALUES (
        ${params.accountCode},
        ${finalAssetType},
        ${finalName},
        ${cleanTicker},
        ${finalPrice},
        ${finalAvgBuyPrice},
        ${qty},
        FALSE,
        0,
        CASE WHEN ${priceUpdated || hasTickerPrice} THEN CURRENT_TIMESTAMP ELSE NULL END
      )
    `;
  }

  await syncAccountBalance(params.accountCode);
  revalidatePath('/');

  const priceNote = priceUpdated
    ? ` (네이버 현재가 ${finalPrice.toLocaleString()}원 반영)`
    : '';

  return {
    success: true,
    message: params.id
      ? `[${acctLabel} · ${finalName}] 보유 내역이 수정되었습니다.${priceNote}`
      : `[${acctLabel} · ${finalName}] (${finalAssetType}) 종목이 저장되었습니다.${priceNote}`,
  };
}

// 3. 계좌별 고정 '현금성 대기자산' 금액 저장
export async function updateCashHoldingAction(
  accountCode: string,
  cashAmountKrw: number,
  allowedAccounts?: readonly InvestAccountCode[]
) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const allowed = allowedAccounts ?? INVEST_ACCOUNT_CODES;
  if (!isValidInvestAccount(accountCode) || !allowed.includes(accountCode)) {
    return { success: false, message: '올바른 계좌를 선택해 주세요.' };
  }

  const amount = Math.max(0, Math.round(Number(cashAmountKrw) || 0));
  const acctLabel = ACCOUNT_LABEL_MAP[accountCode];

  const existing = await sql`
    SELECT id FROM portfolio_holdings
    WHERE account_code = ${accountCode} AND is_cash = TRUE
    LIMIT 1
  `;

  if (existing.length > 0) {
    await sql`
      UPDATE portfolio_holdings
      SET cash_amount_krw = ${amount},
          asset_type = '안전자산',
          product_name = '현금성 대기자산',
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${existing[0].id}
    `;
  } else {
    await sql`
      INSERT INTO portfolio_holdings (
        account_code, asset_type, product_name, ticker,
        current_price, avg_buy_price, quantity, is_cash, cash_amount_krw
      )
      VALUES (${accountCode}, '안전자산', '현금성 대기자산', '', 1, 0, 0, TRUE, ${amount})
    `;
  }

  await syncAccountBalance(accountCode);
  revalidatePath('/');

  return {
    success: true,
    message: `[${acctLabel}] 현금성 대기자산이 ${amount.toLocaleString()}원으로 저장되었습니다.`,
  };
}

// 4. 보유 투자 종목 삭제 (고정 현금성 대기자산 행은 삭제 불가)
export async function deleteHoldingAction(
  holdingId: number,
  allowedAccounts?: readonly InvestAccountCode[]
) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  const allowed = allowedAccounts ?? INVEST_ACCOUNT_CODES;
  const rows = await sql`
    SELECT account_code FROM portfolio_holdings
    WHERE id = ${holdingId} AND is_cash = FALSE
    LIMIT 1
  `;
  const code = rows[0]?.account_code as string | undefined;

  if (!code || !isValidInvestAccount(code) || !allowed.includes(code)) {
    return { success: false, message: '삭제할 보유 종목을 찾을 수 없습니다.' };
  }

  await sql`
    DELETE FROM portfolio_holdings
    WHERE id = ${holdingId} AND is_cash = FALSE
  `;

  await syncAccountBalance(code);
  revalidatePath('/');
  return { success: true, message: '선택한 투자 종목이 삭제되었습니다.' };
}

// 5. 대상 계좌(또는 전 계좌) 네이버증권 실시간 현재가 일괄 갱신
export async function refreshHoldingPricesAction(
  accountCodes?: readonly InvestAccountCode[]
) {
  if (!(await isAuthenticated())) {
    return { success: false, updatedCount: 0, message: UNAUTH_MSG };
  }

  const targetAccounts =
    accountCodes && accountCodes.length > 0 ? accountCodes : INVEST_ACCOUNT_CODES;
  const targetSet = new Set<string>(targetAccounts);

  const allHoldings = await sql`
    SELECT id, account_code, ticker
    FROM portfolio_holdings
    WHERE is_cash = FALSE
      AND ticker IS NOT NULL
      AND TRIM(ticker) <> ''
  `;

  const holdings = allHoldings
    .filter((row) => targetSet.has(String(row.account_code)))
    .map((row) => ({
      id: Number(row.id),
      accountCode: String(row.account_code) as InvestAccountCode,
      ticker: String(row.ticker).trim().toUpperCase(),
    }));

  if (holdings.length === 0) {
    return {
      success: true,
      updatedCount: 0,
      message: '종목코드가 등록된 투자 항목이 없습니다.',
    };
  }

  const uniqueTickers = Array.from(new Set(holdings.map((h) => h.ticker)));
  const quoteEntries = await Promise.all(
    uniqueTickers.map(async (ticker) => {
      const quote = await fetchNaverStockQuote(ticker);
      return [ticker, quote] as const;
    })
  );
  const quoteMap = new Map(quoteEntries);

  const updatableHoldings = holdings
    .map((h) => {
      const quote = quoteMap.get(h.ticker);
      return {
        ...h,
        newPrice: quote?.success && quote.currentPrice > 0 ? quote.currentPrice : 0,
      };
    })
    .filter((h) => h.newPrice > 0);

  if (updatableHoldings.length === 0) {
    return {
      success: true,
      updatedCount: 0,
      message: '네이버증권에서 시세를 가져오지 못했습니다. 종목코드를 확인해 주세요.',
    };
  }

  await sql.transaction((tx) =>
    updatableHoldings.map(
      (item) => tx`
        UPDATE portfolio_holdings
        SET current_price = ${item.newPrice},
            price_updated_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ${item.id}
      `
    )
  );

  const affectedAccounts = Array.from(
    new Set(updatableHoldings.map((item) => item.accountCode))
  );
  await Promise.all(affectedAccounts.map((code) => syncAccountBalance(code)));
  revalidatePath('/');

  return {
    success: true,
    updatedCount: updatableHoldings.length,
    message: `네이버증권 실시간 시세 ${updatableHoldings.length}/${holdings.length}개 종목(${uniqueTickers.length}개 고유 종목코드)을 최신 현재가로 반영했습니다.`,
  };
}
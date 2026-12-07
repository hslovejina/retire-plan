export interface NaverQuoteResult {
  success: boolean;
  ticker: string;
  stockName: string;
  currentPrice: number;
  assetType: '위험자산' | '안전자산';
  message?: string;
}

/**
 * DC 퇴직연금 감독규정 기준 위험자산 / 안전자산 자동 판별
 * - 현금성 대기자산, 채권·국채·채권혼합·TDF·금리형·원리금보장 -> 안전자산
 * - 일반 주식형·섹터·테마 ETF -> 위험자산
 */
export function classifyDcAssetType(
  productName: string,
  isCash = false
): '위험자산' | '안전자산' {
  if (isCash) return '안전자산';
  const normalized = productName.replace(/\s+/g, '');
  const safePattern =
    /(현금|대기자산|예수금|정기예금|예금|원리금|MMF|RP|머니마켓|채권|국채|국고채|미국채|회사채|종합채|단기채|혼합|TDF|TRF|CD금리|KOFR|SOFR|금리액티브|통안)/i;
  return safePattern.test(normalized) ? '안전자산' : '위험자산';
}

function parsePriceNumber(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const num = Number(val.replace(/,/g, '').trim());
    return Number.isFinite(num) ? num : 0;
  }
  return 0;
}

/**
 * 네이버증권 실시간 시세 조회 (국내 상장 ETF·주식 6자리 종목코드)
 */
export async function fetchNaverStockQuote(rawTicker: string): Promise<NaverQuoteResult> {
  const ticker = rawTicker.trim().toUpperCase().replace(/[^0-9A-Z]/g, '');

  if (!ticker || ticker.length < 5) {
    return {
      success: false,
      ticker,
      stockName: '',
      currentPrice: 0,
      assetType: '위험자산',
      message: '종목코드 6자리를 정확히 입력해 주세요. (예: 069500)',
    };
  }

  const headers = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    Referer: 'https://m.stock.naver.com/',
  };

  // 1순위: 네이버증권 실시간 폴링 API
  try {
    const res = await fetch(
      `https://polling.finance.naver.com/api/realtime/domestic/stock/${encodeURIComponent(
        ticker
      )}`,
      {
        method: 'GET',
        headers,
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const first = data?.datas?.[0];
      const price = parsePriceNumber(first?.closePriceRaw ?? first?.closePrice);
      const name = typeof first?.stockName === 'string' ? first.stockName.trim() : '';

      if (price > 0) {
        return {
          success: true,
          ticker,
          stockName: name || ticker,
          currentPrice: price,
          assetType: classifyDcAssetType(name || ''),
        };
      }
    }
  } catch {
    // 2순위 API로 자동 전환
  }

  // 2순위: 네이버 모바일 증권 기본정보 API (장 마감/휴장일 백업)
  try {
    const res = await fetch(
      `https://m.stock.naver.com/api/stock/${encodeURIComponent(ticker)}/basic`,
      {
        method: 'GET',
        headers,
        cache: 'no-store',
        signal: AbortSignal.timeout(5000),
      }
    );

    if (res.ok) {
      const data = await res.json();
      const price = parsePriceNumber(data?.closePrice);
      const name = typeof data?.stockName === 'string' ? data.stockName.trim() : '';

      if (price > 0) {
        return {
          success: true,
          ticker,
          stockName: name || ticker,
          currentPrice: price,
          assetType: classifyDcAssetType(name || ''),
        };
      }
    }
  } catch {
    // 오류 반환 처리
  }

  return {
    success: false,
    ticker,
    stockName: '',
    currentPrice: 0,
    assetType: '위험자산',
    message: `종목코드(${ticker})의 네이버증권 시세를 찾지 못했습니다. 코드를 다시 확인해 주세요.`,
  };
}
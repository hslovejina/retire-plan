import { PortfolioHoldingRow } from '@/types/pension';

export function isWithdrawalTx(txType?: string | null): boolean {
  return Boolean(txType && txType.startsWith('출금'));
}

export function isDividendTx(txType?: string | null): boolean {
  return Boolean(txType && txType.startsWith('배당'));
}

export function isInterestTx(txType?: string | null): boolean {
  return Boolean(txType && txType.startsWith('이자'));
}

export function parseNumericInput(val: string | number): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  return Number(val.replace(/,/g, '')) || 0;
}

export function sumHoldingsEval(
  holdings: PortfolioHoldingRow[],
  accountCode?: string
): number {
  return holdings
    .filter((h) => !accountCode || h.account_code === accountCode)
    .reduce((sum, h) => {
      if (h.is_cash) {
        return sum + Math.max(0, Math.round(Number(h.cash_amount_krw || 0)));
      }
      return (
        sum +
        Math.round((Number(h.current_price) || 0) * (Number(h.quantity) || 0))
      );
    }, 0);
}

// 숫자 금액을 한글 단위로 변환 (예: 30000000 -> "3,000만 원", 258780 -> "25만 8,780원")
export function formatKoreanWon(val: string | number): string {
  const num = parseNumericInput(val);
  const abs = Math.round(Math.abs(num));
  if (abs === 0) return '';

  const sign = num < 0 ? '-' : '';
  const eok = Math.floor(abs / 100000000);
  const man = Math.floor((abs % 100000000) / 10000);
  const rest = abs % 10000;

  if (eok === 0 && man === 0) {
    return `${sign}${rest.toLocaleString()}원`;
  }

  const parts: string[] = [];
  if (eok > 0) parts.push(`${eok.toLocaleString()}억`);
  if (man > 0) parts.push(`${man.toLocaleString()}만`);
  if (rest > 0) {
    parts.push(rest.toLocaleString());
    return `${sign}${parts.join(' ')}원`;
  }
  return `${sign}${parts.join(' ')} 원`;
}

// 억/만 원 요약 표기 (예: 385440000 -> "3억 8,544만 원")
export function formatEokMan(krw: number): string {
  const abs = Math.round(Math.abs(krw));
  const sign = krw < 0 ? '-' : '';
  const eok = Math.floor(abs / 100000000);
  const man = Math.round((abs % 100000000) / 10000);
  if (eok > 0 && man > 0) return `${sign}${eok}억 ${man.toLocaleString()}만 원`;
  if (eok > 0) return `${sign}${eok}억 원`;
  return `${sign}${man.toLocaleString()}만 원`;
}
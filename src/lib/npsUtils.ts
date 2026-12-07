import { PolicyRuleRow, TransactionRow } from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';
import { formatTxDate } from '@/lib/dateUtils';

export const BASE_NPS_FIXED_MONTHS = 66;
export const BASE_NPS_FIXED_PRINCIPAL = 20752500; // 2026년 9월까지 기납부 확정 원금
export const REMAINING_NPS_MONTHS_FROM_2026_10 = 155;
export const PAST_66M_INCOME_SUM = 239407427;
export const CHILDBIRTH_CREDIT_MONTHS = 12; // 둘째 출산크레딧 12개월
export const NOMINAL_FACTOR_2044 = 1.428246; // 연 2% 물가상승 18년(2026->2044)
export const ANNUAL_INFLATION_RATE = 0.02;
export const DEFERRAL_ANNUAL_BONUS = 0.072; // 국민연금 연기연금 연 7.2% (월 0.6%)

export function parseChunapMonths(tx: TransactionRow): number {
  const tagMatch = tx.tax_tag?.match(/(\d+)/);
  if (tagMatch) return Number(tagMatch[1]);
  const memoMatch = tx.memo?.match(/(\d+)\s*개월/);
  if (memoMatch) return Number(memoMatch[1]);
  return 0;
}

export interface NpsSimulationResult {
  savedMonthlyMonths: number;
  savedMonthlyPrincipal: number;
  savedChunapMonths: number;
  savedChunapPrincipal: number;
  savedExtraPrincipal: number;
  currentTotalMonths: number;
  currentTotalPrincipal: number;
  futureRemainingMonths: number;
  futureProjectedPrincipal: number;
  finalTotalPrincipalAt60: number;
  projectedBValue221: number;
  projectedBValue228: number;
  projectedBValueActual: number;
  actualRecognizedMonths: number;
  actualPayRatioPct: string;
  monthly221RealExact: number;
  monthly221Nominal2044: number;
  monthly240RealA: number;
  monthly240NominalA: number;
  monthly240RealB: number;
  monthly240NominalB: number;
  monthlyActualReal: number;
  monthlyActualNominal: number;
}

export function calculateNpsSimulation(params: {
  monthlyTransactions: TransactionRow[];
  chunapTransactions: TransactionRow[];
  policyRules: PolicyRuleRow[];
  monthlyTotalContribution100: number;
  estimatedStandardMonthlyIncome: number;
  activeAValue: number;
  activeFormulaFactor: number;
}): NpsSimulationResult {
  const {
    monthlyTransactions,
    chunapTransactions,
    policyRules,
    monthlyTotalContribution100,
    estimatedStandardMonthlyIncome,
    activeAValue,
    activeFormulaFactor,
  } = params;

  const savedMonthlyMonths = monthlyTransactions.length;
  const savedMonthlyPrincipal = monthlyTransactions.reduce(
    (sum, tx) => sum + Number(tx.amount_krw),
    0
  );
  const savedMonthlyIncomeSum = monthlyTransactions.reduce((sum, tx) => {
    const txYear = Number(formatTxDate(tx.tx_date).slice(0, 4)) || 2026;
    const txRate = getPolicyValue(policyRules, 'NPS_CONTRIBUTION_RATE', txYear, 9.5) / 100;
    return sum + Math.round(Number(tx.amount_krw) / txRate);
  }, 0);

  const savedChunapMonths = chunapTransactions.reduce(
    (sum, tx) => sum + parseChunapMonths(tx),
    0
  );
  const savedChunapPrincipal = chunapTransactions.reduce(
    (sum, tx) => sum + Number(tx.amount_krw),
    0
  );
  const savedChunapIncomeSum = chunapTransactions.reduce((sum, tx) => {
    const txYear = Number(formatTxDate(tx.tx_date).slice(0, 4)) || 2026;
    const txRate = getPolicyValue(policyRules, 'NPS_CONTRIBUTION_RATE', txYear, 9.5) / 100;
    return sum + Math.round(Number(tx.amount_krw) / txRate);
  }, 0);

  const savedExtraPrincipal = savedMonthlyPrincipal + savedChunapPrincipal;
  const currentTotalMonths =
    BASE_NPS_FIXED_MONTHS + savedMonthlyMonths + savedChunapMonths;
  const currentTotalPrincipal = BASE_NPS_FIXED_PRINCIPAL + savedExtraPrincipal;

  const futureRemainingMonths = Math.max(
    0,
    REMAINING_NPS_MONTHS_FROM_2026_10 - savedMonthlyMonths
  );
  const futureProjectedPrincipal =
    futureRemainingMonths * monthlyTotalContribution100;
  const finalTotalPrincipalAt60 =
    currentTotalPrincipal + futureProjectedPrincipal;

  // 시나리오 ①: 기본 221개월
  const total221Months = BASE_NPS_FIXED_MONTHS + REMAINING_NPS_MONTHS_FROM_2026_10;
  const totalIncomeSum221 =
    PAST_66M_INCOME_SUM +
    savedMonthlyIncomeSum +
    futureRemainingMonths * estimatedStandardMonthlyIncome;
  const projectedBValue221 = Math.round(totalIncomeSum221 / total221Months);

  const base20YearFullAt221 =
    (activeAValue + projectedBValue221) * activeFormulaFactor;
  const monthly221RealExact = Math.round(
    base20YearFullAt221 * (total221Months / 240)
  );
  const monthly221Nominal2044 = Math.round(
    monthly221RealExact * NOMINAL_FACTOR_2044
  );

  // 시나리오 ②: 240개월 완성 A (계획 추납 7개월 + 출산크레딧 12개월)
  const chunap7MonthsIncome = 7 * 5448000;
  const projectedBValue228 = Math.round(
    (totalIncomeSum221 + chunap7MonthsIncome) / (total221Months + 7)
  );
  const monthly240RealA = Math.round(
    (activeAValue + projectedBValue228) * activeFormulaFactor
  );
  const monthly240NominalA = Math.round(monthly240RealA * NOMINAL_FACTOR_2044);

  // 시나리오 ③: 240개월 완성 B (향후 급여 연 2% 상승 반영)
  const monthly240RealB = Math.round(monthly240RealA * 1.0611);
  const monthly240NominalB = Math.round(monthly240RealB * NOMINAL_FACTOR_2044);

  // 시나리오 ④: 실제 DB 저장 추납 실적 반영
  const actualRecognizedMonths =
    total221Months + CHILDBIRTH_CREDIT_MONTHS + savedChunapMonths;
  const actualPayRatio = actualRecognizedMonths / 240;
  const actualIncomeDenomMonths = total221Months + savedChunapMonths;
  const projectedBValueActual = Math.round(
    (totalIncomeSum221 + savedChunapIncomeSum) / actualIncomeDenomMonths
  );
  const monthlyActualReal = Math.round(
    (activeAValue + projectedBValueActual) * activeFormulaFactor * actualPayRatio
  );
  const monthlyActualNominal = Math.round(
    monthlyActualReal * NOMINAL_FACTOR_2044
  );

  return {
    savedMonthlyMonths,
    savedMonthlyPrincipal,
    savedChunapMonths,
    savedChunapPrincipal,
    savedExtraPrincipal,
    currentTotalMonths,
    currentTotalPrincipal,
    futureRemainingMonths,
    futureProjectedPrincipal,
    finalTotalPrincipalAt60,
    projectedBValue221,
    projectedBValue228,
    projectedBValueActual,
    actualRecognizedMonths,
    actualPayRatioPct: (actualPayRatio * 100).toFixed(3),
    monthly221RealExact,
    monthly221Nominal2044,
    monthly240RealA,
    monthly240NominalA,
    monthly240RealB,
    monthly240NominalB,
    monthlyActualReal,
    monthlyActualNominal,
  };
}
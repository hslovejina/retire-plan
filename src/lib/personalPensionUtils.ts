import { NOMINAL_FACTOR_2044 } from '@/lib/npsUtils';

export interface PersonalPensionTaxRates {
  pensionTax55to69Pct: number;
  pensionTax70to79Pct: number;
  pensionTax80PlusPct: number;
}

export interface PersonalPensionAgeBracket {
  label: string;
  period: string;
  taxRatePct: number;
  monthlyGross: number;
  monthlyTax: number;
  monthlyNetNominal: number;
  monthlyNetReal: number;
}

export interface PersonalPensionSimulationResult {
  startBalance: number;
  monthsToRetire: number;
  projectedCorpus: number;
  projectedPrincipal: number;
  projectedEarnings: number;
  annualGrossDividend: number;
  monthlyGrossDividend: number;
  isOverSeparateLimit: boolean;
  isSeparateTaxSafe: boolean;
  firstPhaseMonthlyNet: number;
  firstPhaseMonthlyNetReal: number;
  ageBrackets: PersonalPensionAgeBracket[];
}

export function simulatePersonalPension(params: {
  currentPrincipalKrw: number;
  currentEvalKrw: number;
  monthlyDepositKrw: number;
  isaTransferKrw: number;
  accumReturnPct: number;
  dividendYieldPct: number;
  separateTaxLimitKrw: number;
  taxRates: PersonalPensionTaxRates;
  currentYear?: number;
  currentMonth?: number;
}): PersonalPensionSimulationResult {
  const {
    currentPrincipalKrw,
    currentEvalKrw,
    monthlyDepositKrw,
    isaTransferKrw,
    accumReturnPct,
    dividendYieldPct,
    separateTaxLimitKrw,
    taxRates,
  } = params;

  const cleanPrincipal = Math.max(0, Math.round(currentPrincipalKrw));
  const cleanEval = Math.max(0, Math.round(currentEvalKrw));
  const startBalance = cleanEval > 0 ? cleanEval : cleanPrincipal;

  const monthlyDeposit = Math.max(0, Math.round(monthlyDepositKrw));
  const isaTransfer = Math.max(0, Math.round(isaTransferKrw));

  const now = new Date();
  const nowYear = params.currentYear ?? now.getFullYear();
  const nowMonth = params.currentMonth ?? now.getMonth() + 1;

  const monthsToRetire = Math.max(
    1,
    (2044 - nowYear) * 12 + (8 - nowMonth)
  );
  const monthlyRate = accumReturnPct / 100 / 12;

  const fvStart = startBalance * Math.pow(1 + monthlyRate, monthsToRetire);
  const fvMonthly =
    monthlyRate > 0
      ? monthlyDeposit *
        ((Math.pow(1 + monthlyRate, monthsToRetire) - 1) / monthlyRate)
      : monthlyDeposit * monthsToRetire;

  const monthsFromIsa = Math.max(0, (2044 - 2028) * 12);
  const fvIsa =
    isaTransfer > 0
      ? isaTransfer *
        Math.pow(1 + monthlyRate, Math.min(monthsToRetire, monthsFromIsa))
      : 0;

  const projectedCorpus = Math.round(fvStart + fvMonthly + fvIsa);
  const projectedPrincipal =
    cleanPrincipal + monthlyDeposit * monthsToRetire + isaTransfer;
  const projectedEarnings = Math.max(0, projectedCorpus - projectedPrincipal);

  const annualGrossDividend = Math.round(
    projectedCorpus * (dividendYieldPct / 100)
  );
  const monthlyGrossDividend = Math.round(annualGrossDividend / 12);
  const isOverSeparateLimit = annualGrossDividend > separateTaxLimitKrw;

  const ageBrackets: PersonalPensionAgeBracket[] = [
    {
      label: '만 65~69세 (초기 5년)',
      period: '2044.09 – 2049.08',
      taxRatePct: taxRates.pensionTax55to69Pct,
    },
    {
      label: '만 70~79세 (중기 10년)',
      period: '2049.09 – 2059.08',
      taxRatePct: taxRates.pensionTax70to79Pct,
    },
    {
      label: '만 80세 이상 (종신)',
      period: '2059.09 – 종신',
      taxRatePct: taxRates.pensionTax80PlusPct,
    },
  ].map((b) => {
    const monthlyTax = Math.round(monthlyGrossDividend * (b.taxRatePct / 100));
    const monthlyNetNominal = monthlyGrossDividend - monthlyTax;
    const monthlyNetReal = Math.round(
      monthlyNetNominal / NOMINAL_FACTOR_2044
    );
    return {
      ...b,
      monthlyGross: monthlyGrossDividend,
      monthlyTax,
      monthlyNetNominal,
      monthlyNetReal,
    };
  });

  return {
    startBalance,
    monthsToRetire,
    projectedCorpus,
    projectedPrincipal,
    projectedEarnings,
    annualGrossDividend,
    monthlyGrossDividend,
    isOverSeparateLimit,
    isSeparateTaxSafe: !isOverSeparateLimit,
    firstPhaseMonthlyNet: ageBrackets[0].monthlyNetNominal,
    firstPhaseMonthlyNetReal: ageBrackets[0].monthlyNetReal,
    ageBrackets,
  };
}
import { PolicyRuleRow } from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';

export interface DcTaxPolicyRates {
  reduction1to10Pct: number;
  reduction11to20Pct: number;
  reduction21PlusPct: number;
  pensionTax55to69Pct: number;
  pensionTax70to79Pct: number;
  pensionTax80PlusPct: number;
}

export function getDcTaxPolicyRates(
  policyRules: PolicyRuleRow[],
  targetYear: number
): DcTaxPolicyRates {
  return {
    reduction1to10Pct: getPolicyValue(
      policyRules,
      'DC_RETIRE_TAX_REDUCTION_1_10',
      targetYear,
      30
    ),
    reduction11to20Pct: getPolicyValue(
      policyRules,
      'DC_RETIRE_TAX_REDUCTION_11_20',
      targetYear,
      40
    ),
    reduction21PlusPct: getPolicyValue(
      policyRules,
      'DC_RETIRE_TAX_REDUCTION_21_PLUS',
      targetYear,
      50
    ),
    pensionTax55to69Pct: getPolicyValue(
      policyRules,
      'PENSION_TAX_RATE_55_69',
      targetYear,
      5.5
    ),
    pensionTax70to79Pct: getPolicyValue(
      policyRules,
      'PENSION_TAX_RATE_70_79',
      targetYear,
      4.4
    ),
    pensionTax80PlusPct: getPolicyValue(
      policyRules,
      'PENSION_TAX_RATE_80_PLUS',
      targetYear,
      3.3
    ),
  };
}

export interface LumpSumTaxBreakdown {
  serviceDeduction: number;
  convertedSalary: number;
  convertedDeduction: number;
  taxBase: number;
  nationalTax: number;
  localTax: number;
  totalLumpSumTax: number;
  effectiveRate: number;
}

export interface PayoutPhaseSummary {
  phaseLabel: string;
  ageRangeLabel: string;
  periodLabel: string;
  yearsCount: number;
  avgMonthlyGross: number;
  avgMonthlyTax: number;
  avgMonthlyNet: number;
  taxDetailLabel: string;
}

export interface DcSimulationResult {
  projectedPrincipal: number;
  projectedEarnings: number;
  projectedCorpus: number;
  lumpSumTax: LumpSumTaxBreakdown;
  payoutYears: number;
  totalMonths: number;
  startYm: string;
  endYm: string;
  monthlyGross: number;
  avgMonthlyNet: number;
  totalGrossReceived: number;
  totalRetireTaxPaid: number;
  totalRetireTaxSaved: number;
  totalEarningsTaxPaid: number;
  totalAllTaxPaid: number;
  totalNetReceived: number;
  phases: PayoutPhaseSummary[];
}

export function calcKoreanRetirementTax(
  retirementPrincipalKrw: number,
  serviceYears: number
): LumpSumTaxBreakdown {
  const principal = Math.max(0, Math.round(retirementPrincipalKrw));
  const years = Math.max(1, Math.floor(serviceYears));
  if (principal === 0) {
    return {
      serviceDeduction: 0,
      convertedSalary: 0,
      convertedDeduction: 0,
      taxBase: 0,
      nationalTax: 0,
      localTax: 0,
      totalLumpSumTax: 0,
      effectiveRate: 0,
    };
  }

  let serviceDeduction = 0;
  if (years <= 5) {
    serviceDeduction = 1_000_000 * years;
  } else if (years <= 10) {
    serviceDeduction = 5_000_000 + 2_000_000 * (years - 5);
  } else if (years <= 20) {
    serviceDeduction = 15_000_000 + 2_500_000 * (years - 10);
  } else {
    serviceDeduction = 40_000_000 + 3_000_000 * (years - 20);
  }

  const convertedSalary = Math.max(
    0,
    Math.round(((principal - serviceDeduction) * 12) / years)
  );

  let convertedDeduction = 0;
  if (convertedSalary <= 8_000_000) {
    convertedDeduction = convertedSalary;
  } else if (convertedSalary <= 70_000_000) {
    convertedDeduction = 8_000_000 + (convertedSalary - 8_000_000) * 0.6;
  } else if (convertedSalary <= 100_000_000) {
    convertedDeduction = 45_200_000 + (convertedSalary - 70_000_000) * 0.55;
  } else if (convertedSalary <= 300_000_000) {
    convertedDeduction = 61_700_000 + (convertedSalary - 100_000_000) * 0.45;
  } else {
    convertedDeduction = 151_700_000 + (convertedSalary - 300_000_000) * 0.35;
  }

  const taxBase = Math.max(0, Math.round(convertedSalary - convertedDeduction));

  let convertedTax = 0;
  if (taxBase <= 14_000_000) {
    convertedTax = taxBase * 0.06;
  } else if (taxBase <= 50_000_000) {
    convertedTax = 840_000 + (taxBase - 14_000_000) * 0.15;
  } else if (taxBase <= 88_000_000) {
    convertedTax = 6_240_000 + (taxBase - 50_000_000) * 0.24;
  } else if (taxBase <= 150_000_000) {
    convertedTax = 15_360_000 + (taxBase - 88_000_000) * 0.35;
  } else if (taxBase <= 300_000_000) {
    convertedTax = 37_060_000 + (taxBase - 150_000_000) * 0.38;
  } else if (taxBase <= 500_000_000) {
    convertedTax = 94_060_000 + (taxBase - 300_000_000) * 0.4;
  } else if (taxBase <= 1_000_000_000) {
    convertedTax = 174_060_000 + (taxBase - 500_000_000) * 0.42;
  } else {
    convertedTax = 384_060_000 + (taxBase - 1_000_000_000) * 0.45;
  }

  const nationalTax = Math.round((convertedTax * years) / 12);
  const localTax = Math.round(nationalTax * 0.1);
  const totalLumpSumTax = nationalTax + localTax;

  return {
    serviceDeduction,
    convertedSalary,
    convertedDeduction: Math.round(convertedDeduction),
    taxBase,
    nationalTax,
    localTax,
    totalLumpSumTax,
    effectiveRate: principal > 0 ? totalLumpSumTax / principal : 0,
  };
}

export function simulateDcRetirement(params: {
  currentPrincipalKrw: number;
  currentBalanceKrw: number;
  baseAnnualDepositKrw: number;
  wageGrowthPct: number;
  accumReturnPct: number;
  payoutReturnPct: number;
  payoutYears: number;
  serviceYears: number;
  policyRates: DcTaxPolicyRates;
  currentYear?: number;
  currentMonth?: number;
  currentYearDepositedKrw?: number;
}): DcSimulationResult {
  const {
    currentPrincipalKrw,
    currentBalanceKrw,
    baseAnnualDepositKrw,
    wageGrowthPct,
    accumReturnPct,
    payoutReturnPct,
    payoutYears,
    serviceYears,
    policyRates,
  } = params;

  const retireYear = 2044;
  const now = new Date();
  const nowYear = params.currentYear ?? now.getFullYear();
  const nowMonth = params.currentMonth ?? now.getMonth() + 1;
  const cleanBaseAnnualDeposit = Math.max(0, Math.round(baseAnnualDepositKrw));
  const depositedThisYear = Math.max(
    0,
    Math.round(params.currentYearDepositedKrw ?? cleanBaseAnnualDeposit)
  );

  let projectedPrincipal = Math.max(0, Math.round(currentPrincipalKrw));
  let projectedCorpus = Math.max(0, Math.round(currentBalanceKrw));

  const wageRate = wageGrowthPct / 100;
  const accumRate = accumReturnPct / 100;

  let wageGrowthStartIdx = 0;

  // 1) 당해 연도 잔여 개월 복리 및 잔여 예정 부담금 반영 (연초 소액 정산 입금 시 누락 방지)
  if (nowYear < retireYear) {
    const remainingMonthsInCurrentYear = Math.max(0, 12 - nowMonth);
    if (remainingMonthsInCurrentYear > 0) {
      const compoundWeight = remainingMonthsInCurrentYear / 12;
      const isCurrentYearDone =
        cleanBaseAnnualDeposit === 0 ||
        depositedThisYear >= cleanBaseAnnualDeposit * 0.7;
      const remainingDeposit = isCurrentYearDone
        ? 0
        : Math.max(0, cleanBaseAnnualDeposit - depositedThisYear);

      projectedPrincipal += remainingDeposit;
      projectedCorpus =
        projectedCorpus * Math.pow(1 + accumRate, compoundWeight) +
        remainingDeposit * Math.pow(1 + accumRate, compoundWeight * 0.5);

      if (remainingDeposit > 0) {
        wageGrowthStartIdx = 1;
      }
    }
  } else if (nowYear === retireYear) {
    const remainingMonthsToRetire = Math.max(0, 8 - nowMonth);
    if (remainingMonthsToRetire > 0) {
      const compoundWeight = remainingMonthsToRetire / 12;
      const retireYearTarget = Math.round(cleanBaseAnnualDeposit * (8 / 12));
      const isRetireYearDone =
        retireYearTarget === 0 || depositedThisYear >= retireYearTarget * 0.7;
      const remainingDeposit = isRetireYearDone
        ? 0
        : Math.max(0, retireYearTarget - depositedThisYear);

      projectedPrincipal += remainingDeposit;
      projectedCorpus =
        projectedCorpus * Math.pow(1 + accumRate, compoundWeight) +
        remainingDeposit * Math.pow(1 + accumRate, compoundWeight * 0.5);
    }
  }

  // 2) 내년부터 정년(2044년 8월)까지 연간 적립 및 복리 성장
  for (let y = nowYear + 1; y <= retireYear; y += 1) {
    const idx = y - (nowYear + 1) + wageGrowthStartIdx;
    const isRetireYear = y === retireYear;
    const yearWeight = isRetireYear ? 8 / 12 : 1;

    const deposit = Math.round(
      cleanBaseAnnualDeposit * Math.pow(1 + wageRate, idx) * yearWeight
    );

    projectedPrincipal += deposit;
    projectedCorpus =
      projectedCorpus * Math.pow(1 + accumRate, yearWeight) +
      deposit * Math.pow(1 + accumRate, yearWeight * 0.5);
  }

  projectedCorpus = Math.round(projectedCorpus);
  const projectedEarnings = Math.max(0, projectedCorpus - projectedPrincipal);
  const lumpSumTax = calcKoreanRetirementTax(projectedPrincipal, serviceYears);

  const safePayoutYears = Math.max(10, Math.min(35, Math.floor(payoutYears)));
  const totalMonths = safePayoutYears * 12;
  const monthlyRate = payoutReturnPct / 100 / 12;

  const monthlyGross =
    projectedCorpus <= 0
      ? 0
      : monthlyRate <= 0
      ? Math.round(projectedCorpus / totalMonths)
      : Math.round(
          (projectedCorpus * monthlyRate) /
            (1 - Math.pow(1 + monthlyRate, -totalMonths))
        );

  const startAge = 65;
  let remainingPrincipal = projectedPrincipal;
  let totalRetireTaxPaid = 0;
  let totalRetireTaxSaved = 0;
  let totalEarningsTaxPaid = 0;

  interface YearRow {
    yearNo: number;
    age: number;
    gross: number;
    tax: number;
    net: number;
    hasPrincipal: boolean;
    hasEarnings: boolean;
    reductionPct: number;
    pensionTaxPct: number;
  }

  const yearlyRows: YearRow[] = [];

  for (let yearNo = 1; yearNo <= safePayoutYears; yearNo += 1) {
    const age = startAge + yearNo - 1;
    const annualGross = monthlyGross * 12;

    const principalDrawn = Math.min(remainingPrincipal, annualGross);
    remainingPrincipal = Math.max(0, remainingPrincipal - principalDrawn);
    const earningsDrawn = Math.max(0, annualGross - principalDrawn);

    const reductionPct =
      yearNo <= 10
        ? policyRates.reduction1to10Pct
        : yearNo <= 20
        ? policyRates.reduction11to20Pct
        : policyRates.reduction21PlusPct;

    const pensionTaxPct =
      age <= 69
        ? policyRates.pensionTax55to69Pct
        : age <= 79
        ? policyRates.pensionTax70to79Pct
        : policyRates.pensionTax80PlusPct;

    const rawRetireTax = principalDrawn * lumpSumTax.effectiveRate;
    const retireTaxPaid = Math.round(rawRetireTax * (1 - reductionPct / 100));
    const retireTaxSaved = Math.round(rawRetireTax * (reductionPct / 100));
    const earningsTaxPaid = Math.round(earningsDrawn * (pensionTaxPct / 100));

    totalRetireTaxPaid += retireTaxPaid;
    totalRetireTaxSaved += retireTaxSaved;
    totalEarningsTaxPaid += earningsTaxPaid;

    const annualTax = retireTaxPaid + earningsTaxPaid;
    yearlyRows.push({
      yearNo,
      age,
      gross: annualGross,
      tax: annualTax,
      net: annualGross - annualTax,
      hasPrincipal: principalDrawn > 0,
      hasEarnings: earningsDrawn > 0,
      reductionPct,
      pensionTaxPct,
    });
  }

  const buckets = [
    { start: 1, end: Math.min(10, safePayoutYears), label: '1~10년차' },
    { start: 11, end: Math.min(20, safePayoutYears), label: '11~20년차' },
    { start: 21, end: safePayoutYears, label: `21~${safePayoutYears}년차` },
  ].filter((b) => b.start <= b.end);

  const phases: PayoutPhaseSummary[] = buckets.map((b) => {
    const slice = yearlyRows.filter(
      (r) => r.yearNo >= b.start && r.yearNo <= b.end
    );
    const yearsCount = slice.length;
    const sumGross = slice.reduce((s, r) => s + r.gross, 0);
    const sumTax = slice.reduce((s, r) => s + r.tax, 0);
    const sumNet = slice.reduce((s, r) => s + r.net, 0);
    const hasPrincipal = slice.some((r) => r.hasPrincipal);
    const hasEarnings = slice.some((r) => r.hasEarnings);
    const reductionPct = slice[0]?.reductionPct ?? 30;
    const minPenRate = Math.min(...slice.map((r) => r.pensionTaxPct));
    const maxPenRate = Math.max(...slice.map((r) => r.pensionTaxPct));
    const penRateText =
      minPenRate === maxPenRate
        ? `${minPenRate}%`
        : `${minPenRate}~${maxPenRate}%`;

    let taxDetailLabel = '';
    if (hasPrincipal && hasEarnings) {
      taxDetailLabel = `원금(퇴직세 ${reductionPct}% 감면) → 수익(연금세 ${penRateText})`;
    } else if (hasPrincipal) {
      taxDetailLabel = `퇴직금 원금 인출 (퇴직소득세 ${reductionPct}% 감면)`;
    } else {
      taxDetailLabel = `운용수익 인출 (연금소득세 ${penRateText})`;
    }

    const startCalendarYear = 2044 + (b.start - 1);
    const endCalendarYear = 2044 + b.end;

    return {
      phaseLabel: b.label,
      ageRangeLabel: `만 ${startAge + b.start - 1}세 – 만 ${startAge + b.end - 1}세`,
      periodLabel: `${startCalendarYear}.09 – ${endCalendarYear}.08`,
      yearsCount,
      avgMonthlyGross: Math.round(sumGross / (yearsCount * 12)),
      avgMonthlyTax: Math.round(sumTax / (yearsCount * 12)),
      avgMonthlyNet: Math.round(sumNet / (yearsCount * 12)),
      taxDetailLabel,
    };
  });

  const totalGrossReceived = monthlyGross * totalMonths;
  const totalAllTaxPaid = totalRetireTaxPaid + totalEarningsTaxPaid;
  const totalNetReceived = totalGrossReceived - totalAllTaxPaid;

  return {
    projectedPrincipal,
    projectedEarnings,
    projectedCorpus,
    lumpSumTax,
    payoutYears: safePayoutYears,
    totalMonths,
    startYm: '2044년 9월',
    endYm: `${2044 + safePayoutYears}년 8월`,
    monthlyGross,
    avgMonthlyNet: Math.round(totalNetReceived / totalMonths),
    totalGrossReceived,
    totalRetireTaxPaid,
    totalRetireTaxSaved,
    totalEarningsTaxPaid,
    totalAllTaxPaid,
    totalNetReceived,
    phases,
  };
}
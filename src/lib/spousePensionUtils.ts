import { SpouseUnitChangeRow } from '@/types/pension';

export type SpouseScenarioKey = 'early2029' | 'mid2033' | 'max2036';
export type ReinvestMode = 'modeA' | 'modeB1' | 'modeB2';
export type PrivatePensionTaxMode = 'progressive' | 'flat524';

export const KTC_UNIT_PRICE_KRW = 600;
export const KTC_BASE_UNITS = 2100;
export const KTC_MAX_UNITS = 2500;
export const KTC_BASE_PRINCIPAL_OCT2026 = 112200000;
export const KTC_BASE_BALANCE_OCT2026 = 153522680;
export const KTC_DEFAULT_INSTALLMENT_RATE_PCT = 5.0;

const KTC_INSTALLMENT_MONTHS = 360;

export interface SpouseScenarioMeta {
  key: SpouseScenarioKey;
  badge: string;
  label: string;
  retireDate: string; // 'YYYY-MM-DD'
  retireYm: string; // 'YYYY-MM'
  retireAgeLabel: string;
  extraMonthsFromDec2026: number;
  tpsTotalMonths: number;
  ktcTotalMonths: number;
  installmentStartYm: string;
  installmentEndYm: string;
  installmentEndAgeLabel: string;
  gapMonths: number; // 퇴직 직후 ~ 2041.07
  phase2Months: number; // 2041.08 ~ 분할만기
  // 보고서 기준 사학연금(2026년 불변가치)
  tpsRetireAllowanceKrw: number; // 비과세 퇴직수당 (일시불)
  tpsTaxSavedVsLumpSumKrw: number; // 전액 일시금 대비 면제 세액
  tpsGrossMonthlyKrw: number; // 2041.08 개시 세전 월액
  tpsProgressiveNetMonthlyKrw: number; // 누진 간이세액표 세후 월액
  tpsFlatNetMonthlyKrw: number; // 단일세율 5.24% 세후 월액
  tpsProgressiveTaxRatePct: number;
}

export const SPOUSE_SCENARIOS: readonly SpouseScenarioMeta[] = [
  {
    key: 'early2029',
    badge: '시나리오 ①',
    label: '조기 은퇴형 (2029.08 퇴직)',
    retireDate: '2029-08-31',
    retireYm: '2029-08',
    retireAgeLabel: '만 50세 0개월',
    extraMonthsFromDec2026: 33,
    tpsTotalMonths: 331,
    ktcTotalMonths: 306,
    installmentStartYm: '2029-10',
    installmentEndYm: '2059-09',
    installmentEndAgeLabel: '만 80세 1개월',
    gapMonths: 142,
    phase2Months: 218,
    tpsRetireAllowanceKrw: 73034600,
    tpsTaxSavedVsLumpSumKrw: 10210000,
    tpsGrossMonthlyKrw: 2442930,
    tpsProgressiveNetMonthlyKrw: 2290800,
    tpsFlatNetMonthlyKrw: 2310000,
    tpsProgressiveTaxRatePct: 6.23,
  },
  {
    key: 'mid2033',
    badge: '시나리오 ②',
    label: '중기 균형형 (2033.04 퇴직)',
    retireDate: '2033-04-30',
    retireYm: '2033-04',
    retireAgeLabel: '만 53세 8개월',
    extraMonthsFromDec2026: 77,
    tpsTotalMonths: 375,
    ktcTotalMonths: 350,
    installmentStartYm: '2033-06',
    installmentEndYm: '2063-05',
    installmentEndAgeLabel: '만 83세 9개월',
    gapMonths: 98,
    phase2Months: 262,
    tpsRetireAllowanceKrw: 82742100,
    tpsTaxSavedVsLumpSumKrw: 11250000,
    tpsGrossMonthlyKrw: 2767670,
    tpsProgressiveNetMonthlyKrw: 2568200,
    tpsFlatNetMonthlyKrw: 2605000,
    tpsProgressiveTaxRatePct: 7.21,
  },
  {
    key: 'max2036',
    badge: '시나리오 ③',
    label: '복리 극대화형 (2036.10 퇴직)',
    retireDate: '2036-10-31',
    retireYm: '2036-10',
    retireAgeLabel: '만 57세 2개월',
    extraMonthsFromDec2026: 119,
    tpsTotalMonths: 417,
    ktcTotalMonths: 392,
    installmentStartYm: '2036-12',
    installmentEndYm: '2066-11',
    installmentEndAgeLabel: '만 87세 3개월',
    gapMonths: 56,
    phase2Months: 304,
    tpsRetireAllowanceKrw: 92008200,
    tpsTaxSavedVsLumpSumKrw: 12590000,
    tpsGrossMonthlyKrw: 3077640,
    tpsProgressiveNetMonthlyKrw: 2832000,
    tpsFlatNetMonthlyKrw: 2885000,
    tpsProgressiveTaxRatePct: 7.98,
  },
] as const;

export interface KtcInstallmentYearRow {
  yearIndex: number; // 1 ~ 30년 차
  periodLabel: string; // 예: '2033.06–2034.05'
  startBalanceKrw: number; // 연초 잔여 원금
  annualGrossKrw: number; // 연간 세전 지급액
  annualPrincipalKrw: number; // 연간 원금 상환분 (비과세)
  annualInterestKrw: number; // 연간 이자 발생분 (저율 분리과세)
  annualTaxKrw: number; // 연간 예상 세금
  annualNetKrw: number; // 연간 세후 실수령액
  avgMonthlyTaxKrw: number; // 해당 연차 월평균 세금
  avgMonthlyNetKrw: number; // 해당 연차 월평균 세후 실수령액
  endBalanceKrw: number; // 연말 잔여 원금 (중도해지 시 원금 잔액)
}

export interface KtcProjectionResult {
  totalPrincipalKrw: number;
  grossInterestKrw: number;
  grossTotalKrw: number;
  taxKrw: number;
  effectiveTaxRatePct: number;
  netLumpSumKrw: number;
  convertedPrincipalKrw: number; // 100만 원 단위 전환 원금
  leftoverCashKrw: number; // 100만 원 미만 끝수 일시금
  accumRatePct: number; // 적용된 적립기 연복리 금리(%)
  installmentRatePct: number; // 적용된 분할급여 연복리 금리(%)
  installmentMonthlyGrossKrw: number;
  installmentMonthlyTaxKrw: number;
  installmentMonthlyNetKrw: number; // 30년 월평균 세후 실수령액
  firstYearMonthlyNetKrw: number; // 1년 차 실제 세후 월 실수령액
  lastYearMonthlyNetKrw: number; // 30년 차 실제 세후 월 실수령액
  installment30yrTotalNetKrw: number;
  installment30yrExtraNetInterestKrw: number;
  multipleOnPrincipal: number;
  finalUnitsAtRetire: number;
  yearlySchedule: KtcInstallmentYearRow[]; // 1–30년 차 연도별 원금·이자·잔여원금 스케줄
}

export interface SpouseScenarioSimulation {
  meta: SpouseScenarioMeta;
  ktcAccumRatePct: number;
  ktcInstallmentRatePct: number;
  ktcKeep2100: KtcProjectionResult;
  ktcActualSchedule: KtcProjectionResult;
  ktcFull2500: KtcProjectionResult;
  // 현재 DB 증좌 실적 반영 vs 기존 2,100구좌 유지 변화량
  deltaNetLumpSumFrom2100: number;
  deltaMonthlyNetFrom2100: number;
  delta30yrTotalFrom2100: number;
  // 2,500구좌 달성 시 추가 상승 여력
  extraMonthlyPotentialTo2500: number;
  // 사학연금 (선택 세율 기준)
  tpsMonthlyNetKrw: number;
  retireDayLumpSumKrw: number; // 비과세 퇴직수당 + 분할 끝수
  // 공백기 재투자 결과 (현재 DB 증좌 실적 반영 기준)
  reinvestPrincipalB1Krw: number;
  reinvestCorpusB1Krw: number;
  reinvestMonthlyDrawB1Krw: number;
  reinvestPrincipalB2Krw: number;
  reinvestCorpusB2Krw: number;
  reinvestMonthlyDrawB2Krw: number;
  // 생애 3대 구간 월 세후 실수령액 (선택 모드 기준)
  phase1MonthlyNetKrw: number;
  phase2MonthlyNetKrw: number;
  phase3MonthlyNetKrw: number;
  // 100세(2079.08, 사학 456개월) · 110세(2089.08, 사학 576개월) 생애 누적 자산가치
  lifetime100BasicKrw: number;
  lifetime100SelectedModeKrw: number;
  lifetime100NominalKrw: number;
  lifetime110BasicKrw: number;
  lifetime110SelectedModeKrw: number;
  lifetime110NominalKrw: number;
}

function addMonthsToYm(ym: string, add: number): string {
  const [y, m] = ym.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1 + add, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function formatYmDot(ym: string): string {
  return ym.replace('-', '.');
}

// 소득세법 제63조 직장공제회 초과반환금 저율 분리과세 산출
function calculateKtcExcessReturnTax(
  grossInterestKrw: number,
  totalMonths: number
): { taxKrw: number; effectiveTaxRatePct: number } {
  if (grossInterestKrw <= 0) {
    return { taxKrw: 0, effectiveTaxRatePct: 0 };
  }

  const years = Math.max(1, Math.ceil(totalMonths / 12));
  // 정률공제 (약 42.3%) + 납입연수공제
  const rateDeduction = Math.round(grossInterestKrw * 0.423);
  let serviceDeduction = 0;
  if (years <= 5) {
    serviceDeduction = 300000 * years;
  } else if (years <= 10) {
    serviceDeduction = 1500000 + 500000 * (years - 5);
  } else if (years <= 20) {
    serviceDeduction = 4000000 + 800000 * (years - 10);
  } else {
    serviceDeduction = 12000000 + 1200000 * (years - 20);
  }

  const taxBase = Math.max(
    0,
    grossInterestKrw - rateDeduction - serviceDeduction
  );
  const annualBase = taxBase / years;

  let annualIncomeTax = 0;
  if (annualBase <= 14000000) {
    annualIncomeTax = annualBase * 0.06;
  } else if (annualBase <= 50000000) {
    annualIncomeTax = annualBase * 0.15 - 1260000;
  } else if (annualBase <= 88000000) {
    annualIncomeTax = annualBase * 0.24 - 5760000;
  } else {
    annualIncomeTax = annualBase * 0.35 - 15440000;
  }

  const totalTax = Math.max(
    0,
    Math.round((annualIncomeTax * years * 1.1) / 100) * 100
  );
  const effectiveTaxRatePct = (totalTax / grossInterestKrw) * 100;

  return { taxKrw: totalTax, effectiveTaxRatePct };
}

// 1–360회차 실제 원리금 균등 상환 루프 → 1–30년 차 연도별 원금·이자·세금·잔여원금 스케줄 산출
function buildKtcYearlyAmortizationSchedule(params: {
  convertedPrincipalKrw: number;
  installmentMonthlyRate: number;
  exactMonthlyGross: number;
  effectiveTaxRatePct: number;
  installmentStartYm?: string;
}): {
  yearlySchedule: KtcInstallmentYearRow[];
  firstYearMonthlyNetKrw: number;
  lastYearMonthlyNetKrw: number;
} {
  const {
    convertedPrincipalKrw,
    installmentMonthlyRate,
    exactMonthlyGross,
    effectiveTaxRatePct,
    installmentStartYm,
  } = params;

  const taxRatio = Math.max(0, effectiveTaxRatePct) / 100;
  const totalYears = KTC_INSTALLMENT_MONTHS / 12;
  const yearlySchedule: KtcInstallmentYearRow[] = [];

  let remBalance = Math.max(0, convertedPrincipalKrw);

  for (let yr = 1; yr <= totalYears; yr += 1) {
    const startBalanceKrw = Math.round(remBalance);
    let annualGross = 0;
    let annualPrincipal = 0;
    let annualInterest = 0;
    let annualTax = 0;
    let annualNet = 0;

    for (let m = 1; m <= 12; m += 1) {
      const monthIdx = (yr - 1) * 12 + m;
      const monthInterest = remBalance * installmentMonthlyRate;

      let monthPrincipal = 0;
      let monthGross = 0;
      if (monthIdx === KTC_INSTALLMENT_MONTHS) {
        monthPrincipal = remBalance;
        monthGross = monthPrincipal + monthInterest;
      } else {
        monthPrincipal = Math.min(
          remBalance,
          Math.max(0, exactMonthlyGross - monthInterest)
        );
        monthGross = monthPrincipal + monthInterest;
      }

      remBalance = Math.max(0, remBalance - monthPrincipal);
      const monthTax = monthInterest * taxRatio;
      const monthNet = Math.max(0, monthGross - monthTax);

      annualGross += monthGross;
      annualPrincipal += monthPrincipal;
      annualInterest += monthInterest;
      annualTax += monthTax;
      annualNet += monthNet;
    }

    const periodLabel = installmentStartYm
      ? `${formatYmDot(
          addMonthsToYm(installmentStartYm, (yr - 1) * 12)
        )}–${formatYmDot(addMonthsToYm(installmentStartYm, yr * 12 - 1))}`
      : `${yr}년 차`;

    yearlySchedule.push({
      yearIndex: yr,
      periodLabel,
      startBalanceKrw,
      annualGrossKrw: Math.round(annualGross),
      annualPrincipalKrw: Math.round(annualPrincipal),
      annualInterestKrw: Math.round(annualInterest),
      annualTaxKrw: Math.round(annualTax),
      annualNetKrw: Math.round(annualNet),
      avgMonthlyTaxKrw: Math.round(annualTax / 12 / 10) * 10,
      avgMonthlyNetKrw: Math.round(annualNet / 12 / 10) * 10,
      endBalanceKrw: yr === totalYears ? 0 : Math.round(remBalance),
    });
  }

  const firstYearMonthlyNetKrw = yearlySchedule[0]?.avgMonthlyNetKrw || 0;
  const lastYearMonthlyNetKrw =
    yearlySchedule[yearlySchedule.length - 1]?.avgMonthlyNetKrw || 0;

  return {
    yearlySchedule,
    firstYearMonthlyNetKrw,
    lastYearMonthlyNetKrw,
  };
}

// 월별 구좌 스케줄을 적용한 교직원공제회 장기저축급여 · 30년 분할급여 정밀 계산
export function projectKtcBySchedule(params: {
  retireYm: string;
  ktcTotalMonths: number;
  unitChanges: readonly SpouseUnitChangeRow[];
  overrideFixedUnitsFromDec2026?: number;
  ktcAccumRatePct?: number;
  ktcInstallmentRatePct?: number;
  installmentStartYm?: string;
}): KtcProjectionResult {
  const {
    retireYm,
    ktcTotalMonths,
    unitChanges,
    overrideFixedUnitsFromDec2026,
    ktcAccumRatePct = KTC_DEFAULT_INSTALLMENT_RATE_PCT,
    ktcInstallmentRatePct = KTC_DEFAULT_INSTALLMENT_RATE_PCT,
    installmentStartYm,
  } = params;

  const sortedChanges = [...unitChanges].sort((a, b) =>
    a.effective_ym.localeCompare(b.effective_ym)
  );

  // 적립기: DB 연동 공제회 연복리 금리(기본 5.00%)의 월 실효 이자율
  const safeAccumRatePct = Math.max(0, ktcAccumRatePct);
  const accumAnnualRate = safeAccumRatePct / 100;
  const accumMonthlyRate =
    accumAnnualRate > 0 ? Math.pow(1 + accumAnnualRate, 1 / 12) - 1 : 0;

  let principal = KTC_BASE_PRINCIPAL_OCT2026;
  let balance = KTC_BASE_BALANCE_OCT2026;
  let activeUnits = KTC_BASE_UNITS;

  // 2026-11부터 퇴직월(retireYm)까지 매월 복리 적립
  let cursorYm = '2026-11';
  let safetyGuard = 0;

  while (cursorYm <= retireYm && safetyGuard < 300) {
    if (overrideFixedUnitsFromDec2026 !== undefined) {
      activeUnits =
        cursorYm >= '2026-12' ? overrideFixedUnitsFromDec2026 : KTC_BASE_UNITS;
    } else {
      let resolved = KTC_BASE_UNITS;
      for (const ch of sortedChanges) {
        if (ch.effective_ym <= cursorYm) {
          resolved = ch.total_units;
        }
      }
      activeUnits = resolved;
    }

    const monthlyDeposit = activeUnits * KTC_UNIT_PRICE_KRW;
    principal += monthlyDeposit;
    balance = balance * (1 + accumMonthlyRate) + monthlyDeposit;

    cursorYm = addMonthsToYm(cursorYm, 1);
    safetyGuard += 1;
  }

  const grossTotalKrw = Math.round(balance / 100) * 100;
  const grossInterestKrw = Math.max(0, grossTotalKrw - principal);
  const { taxKrw, effectiveTaxRatePct } = calculateKtcExcessReturnTax(
    grossInterestKrw,
    ktcTotalMonths
  );
  const netLumpSumKrw = Math.max(0, grossTotalKrw - taxKrw);

  // 100만 원 단위 분할급여 전환 원금 + 끝수 일시금
  const convertedPrincipalKrw = Math.floor(netLumpSumKrw / 1000000) * 1000000;
  const leftoverCashKrw = netLumpSumKrw - convertedPrincipalKrw;

  // 수령기(분할급여): 선택 변동금리(기본 DB 최신 금리) 적용 30년(360회) 원리금균등 분할급여
  const safeInstallmentRatePct = Math.max(0, ktcInstallmentRatePct);
  const installmentAnnualRate = safeInstallmentRatePct / 100;
  const installmentMonthlyRate =
    installmentAnnualRate > 0
      ? Math.pow(1 + installmentAnnualRate, 1 / 12) - 1
      : 0;

  let exactMonthlyGross = 0;
  if (installmentMonthlyRate > 0) {
    const pow360 = Math.pow(1 + installmentMonthlyRate, KTC_INSTALLMENT_MONTHS);
    const annuityFactor = (installmentMonthlyRate * pow360) / (pow360 - 1);
    exactMonthlyGross = convertedPrincipalKrw * annuityFactor;
  } else {
    exactMonthlyGross = convertedPrincipalKrw / KTC_INSTALLMENT_MONTHS;
  }

  const installmentMonthlyGrossKrw = Math.round(exactMonthlyGross / 10) * 10;

  // 월평균 이자분에 퇴직 시 확정 저율 분리과세율 동결 적용 (30년 총세금과 수학적으로 일치)
  const monthlyPrincipalPart = convertedPrincipalKrw / KTC_INSTALLMENT_MONTHS;
  const monthlyInterestPart = Math.max(
    0,
    installmentMonthlyGrossKrw - monthlyPrincipalPart
  );
  const installmentMonthlyTaxKrw =
    Math.round((monthlyInterestPart * (effectiveTaxRatePct / 100)) / 10) * 10;
  const installmentMonthlyNetKrw = Math.max(
    0,
    installmentMonthlyGrossKrw - installmentMonthlyTaxKrw
  );

  const installment30yrTotalNetKrw =
    installmentMonthlyNetKrw * KTC_INSTALLMENT_MONTHS;
  const installment30yrExtraNetInterestKrw = Math.max(
    0,
    installment30yrTotalNetKrw - convertedPrincipalKrw
  );
  const multipleOnPrincipal =
    principal > 0 ? installment30yrTotalNetKrw / principal : 0;

  // 1–30년 차 연도별 원금·이자·세금·잔여원금 스케줄 산출
  const { yearlySchedule, firstYearMonthlyNetKrw, lastYearMonthlyNetKrw } =
    buildKtcYearlyAmortizationSchedule({
      convertedPrincipalKrw,
      installmentMonthlyRate,
      exactMonthlyGross,
      effectiveTaxRatePct,
      installmentStartYm,
    });

  return {
    totalPrincipalKrw: principal,
    grossInterestKrw,
    grossTotalKrw,
    taxKrw,
    effectiveTaxRatePct,
    netLumpSumKrw,
    convertedPrincipalKrw,
    leftoverCashKrw,
    accumRatePct: safeAccumRatePct,
    installmentRatePct: safeInstallmentRatePct,
    installmentMonthlyGrossKrw,
    installmentMonthlyTaxKrw,
    installmentMonthlyNetKrw,
    firstYearMonthlyNetKrw,
    lastYearMonthlyNetKrw,
    installment30yrTotalNetKrw,
    installment30yrExtraNetInterestKrw,
    multipleOnPrincipal,
    finalUnitsAtRetire: activeUnits,
    yearlySchedule,
  };
}

// 사학연금 연 2.0% 물가연동 명목 누적 수령액 계산 (만 62세 2041.08 개시 기준)
function calcInflationIndexedTpsCumulative(
  baseMonthly2026RealKrw: number,
  payoutYears: number,
  inflationRate = 0.02
): number {
  const startFactor2041 = Math.pow(1 + inflationRate, 2041 - 2026);
  let total = 0;
  for (let yr = 0; yr < payoutYears; yr += 1) {
    const annualAmt =
      baseMonthly2026RealKrw *
      12 *
      startFactor2041 *
      Math.pow(1 + inflationRate, yr);
    total += annualAmt;
  }
  return Math.round(total);
}

export function simulateSpouseScenario(params: {
  meta: SpouseScenarioMeta;
  unitChanges: readonly SpouseUnitChangeRow[];
  reinvestMode: ReinvestMode;
  reinvestReturnPct: number;
  drawRatePct?: number;
  tpsTaxMode: PrivatePensionTaxMode;
  ktcAccumRatePct?: number;
  ktcInstallmentRatePct?: number;
}): SpouseScenarioSimulation {
  const {
    meta,
    unitChanges,
    reinvestMode,
    reinvestReturnPct,
    drawRatePct = 5.0,
    tpsTaxMode,
    ktcAccumRatePct = KTC_DEFAULT_INSTALLMENT_RATE_PCT,
    ktcInstallmentRatePct = ktcAccumRatePct,
  } = params;

  const ktcKeep2100 = projectKtcBySchedule({
    retireYm: meta.retireYm,
    ktcTotalMonths: meta.ktcTotalMonths,
    unitChanges: [],
    overrideFixedUnitsFromDec2026: KTC_BASE_UNITS,
    ktcAccumRatePct,
    ktcInstallmentRatePct,
    installmentStartYm: meta.installmentStartYm,
  });

  const ktcActualSchedule = projectKtcBySchedule({
    retireYm: meta.retireYm,
    ktcTotalMonths: meta.ktcTotalMonths,
    unitChanges,
    ktcAccumRatePct,
    ktcInstallmentRatePct,
    installmentStartYm: meta.installmentStartYm,
  });

  const ktcFull2500 = projectKtcBySchedule({
    retireYm: meta.retireYm,
    ktcTotalMonths: meta.ktcTotalMonths,
    unitChanges: [],
    overrideFixedUnitsFromDec2026: KTC_MAX_UNITS,
    ktcAccumRatePct,
    ktcInstallmentRatePct,
    installmentStartYm: meta.installmentStartYm,
  });

  const tpsMonthlyNetKrw =
    tpsTaxMode === 'flat524'
      ? meta.tpsFlatNetMonthlyKrw
      : meta.tpsProgressiveNetMonthlyKrw;

  const retireDayLumpSumKrw =
    meta.tpsRetireAllowanceKrw + ktcActualSchedule.leftoverCashKrw;

  // 공백기 절세 재투자 (서민형 ISA 400만 반복 비과세 + 9.9% 분리과세 반영 후 실질 수익률 근사)
  const monthlyReinvestRate = Math.pow(1 + reinvestReturnPct / 100, 1 / 12) - 1;
  const gapMonths = meta.gapMonths;
  const ktcMonthlyNet = ktcActualSchedule.installmentMonthlyNetKrw;

  const reinvestPrincipalB1Krw = ktcMonthlyNet * gapMonths;
  const fvB1Gross =
    monthlyReinvestRate > 0
      ? ktcMonthlyNet *
        ((Math.pow(1 + monthlyReinvestRate, gapMonths) - 1) /
          monthlyReinvestRate)
      : reinvestPrincipalB1Krw;

  // 3년 주기 서민형 ISA 400만 비과세 + 초과분 9.9% 분리과세 차감
  const isaCyclesInGap = Math.max(1, Math.round(gapMonths / 36));
  const taxFreeAllowanceB1 = isaCyclesInGap * 4000000;
  const gainB1 = Math.max(0, fvB1Gross - reinvestPrincipalB1Krw);
  const taxB1 = Math.round(Math.max(0, gainB1 - taxFreeAllowanceB1) * 0.099);
  const reinvestCorpusB1Krw = Math.round(fvB1Gross - taxB1);
  const reinvestMonthlyDrawB1Krw = Math.round(
    (reinvestCorpusB1Krw * (drawRatePct / 100)) / 12
  );

  // 모드 B-2: 분할급여 + 퇴직 일시불(퇴직수당+끝수) 통합 재투자
  const reinvestPrincipalB2Krw = reinvestPrincipalB1Krw + retireDayLumpSumKrw;
  const fvLumpSum =
    retireDayLumpSumKrw * Math.pow(1 + monthlyReinvestRate, gapMonths);
  const fvB2Gross = fvB1Gross + fvLumpSum;
  // 부부 ISA 합산 비과세(아내 400만 + 남편 200만)
  const taxFreeAllowanceB2 = isaCyclesInGap * 6000000;
  const gainB2 = Math.max(0, fvB2Gross - reinvestPrincipalB2Krw);
  const taxB2 = Math.round(Math.max(0, gainB2 - taxFreeAllowanceB2) * 0.099);
  const reinvestCorpusB2Krw = Math.round(fvB2Gross - taxB2);
  const reinvestMonthlyDrawB2Krw = Math.round(
    (reinvestCorpusB2Krw * (drawRatePct / 100)) / 12
  );

  const selectedReinvestCorpus =
    reinvestMode === 'modeB2'
      ? reinvestCorpusB2Krw
      : reinvestMode === 'modeB1'
      ? reinvestCorpusB1Krw
      : 0;
  const selectedReinvestMonthlyDraw =
    reinvestMode === 'modeB2'
      ? reinvestMonthlyDrawB2Krw
      : reinvestMode === 'modeB1'
      ? reinvestMonthlyDrawB1Krw
      : 0;

  // 생애 3대 구간 월 세후 실수령액
  const phase1MonthlyNetKrw = reinvestMode === 'modeA' ? ktcMonthlyNet : 0;
  const phase2MonthlyNetKrw =
    tpsMonthlyNetKrw + ktcMonthlyNet + selectedReinvestMonthlyDraw;
  const phase3MonthlyNetKrw = tpsMonthlyNetKrw + selectedReinvestMonthlyDraw;

  // 100세(만 62–100세 = 38년 = 456개월) · 110세(만 62–110세 = 48년 = 576개월) 생애 누적 자산가치
  const tps100Real = tpsMonthlyNetKrw * 456;
  const tps110Real = tpsMonthlyNetKrw * 576;
  const tps100Nominal = calcInflationIndexedTpsCumulative(tpsMonthlyNetKrw, 38);
  const tps110Nominal = calcInflationIndexedTpsCumulative(tpsMonthlyNetKrw, 48);

  const lifetime100BasicKrw =
    retireDayLumpSumKrw +
    ktcActualSchedule.installment30yrTotalNetKrw +
    tps100Real;
  const lifetime110BasicKrw =
    retireDayLumpSumKrw +
    ktcActualSchedule.installment30yrTotalNetKrw +
    tps110Real;

  const remainingKtcAfterGap = ktcMonthlyNet * meta.phase2Months;
  const lumpSumKeptOutside =
    reinvestMode === 'modeB1' ? retireDayLumpSumKrw : 0;

  const lifetime100SelectedModeKrw =
    reinvestMode === 'modeA'
      ? lifetime100BasicKrw
      : lumpSumKeptOutside +
        remainingKtcAfterGap +
        tps100Real +
        selectedReinvestMonthlyDraw * 456 +
        selectedReinvestCorpus;

  const lifetime110SelectedModeKrw =
    reinvestMode === 'modeA'
      ? lifetime110BasicKrw
      : lumpSumKeptOutside +
        remainingKtcAfterGap +
        tps110Real +
        selectedReinvestMonthlyDraw * 576 +
        selectedReinvestCorpus;

  const lifetime100NominalKrw =
    retireDayLumpSumKrw +
    ktcActualSchedule.installment30yrTotalNetKrw +
    tps100Nominal;
  const lifetime110NominalKrw =
    retireDayLumpSumKrw +
    ktcActualSchedule.installment30yrTotalNetKrw +
    tps110Nominal;

  return {
    meta,
    ktcAccumRatePct,
    ktcInstallmentRatePct,
    ktcKeep2100,
    ktcActualSchedule,
    ktcFull2500,
    deltaNetLumpSumFrom2100:
      ktcActualSchedule.netLumpSumKrw - ktcKeep2100.netLumpSumKrw,
    deltaMonthlyNetFrom2100:
      ktcActualSchedule.installmentMonthlyNetKrw -
      ktcKeep2100.installmentMonthlyNetKrw,
    delta30yrTotalFrom2100:
      ktcActualSchedule.installment30yrTotalNetKrw -
      ktcKeep2100.installment30yrTotalNetKrw,
    extraMonthlyPotentialTo2500: Math.max(
      0,
      ktcFull2500.installmentMonthlyNetKrw -
        ktcActualSchedule.installmentMonthlyNetKrw
    ),
    tpsMonthlyNetKrw,
    retireDayLumpSumKrw,
    reinvestPrincipalB1Krw,
    reinvestCorpusB1Krw,
    reinvestMonthlyDrawB1Krw,
    reinvestPrincipalB2Krw,
    reinvestCorpusB2Krw,
    reinvestMonthlyDrawB2Krw,
    phase1MonthlyNetKrw,
    phase2MonthlyNetKrw,
    phase3MonthlyNetKrw,
    lifetime100BasicKrw,
    lifetime100SelectedModeKrw,
    lifetime100NominalKrw,
    lifetime110BasicKrw,
    lifetime110SelectedModeKrw,
    lifetime110NominalKrw,
  };
}
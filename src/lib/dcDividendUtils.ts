import { NOMINAL_FACTOR_2044, ANNUAL_INFLATION_RATE } from '@/lib/npsUtils';

export type DcPayoutMode = 'split25' | 'dividend100';

export interface DcTransferStepGuide {
  step: string;
  timing: string;
  title: string;
  method: string;
  caution: string;
  taxBenefit: string;
}

export const DC_TRANSFER_EXECUTION_STEPS: DcTransferStepGuide[] = [
  {
    step: '1단계',
    timing: '2039년 (만 60세 전후)',
    title: '타 증권사(삼성증권 등) IRP · 연금저축펀드 2계좌 사전 개설',
    method:
      '기존 미래에셋 계좌(연금저축1·IRP)와 금융사 단위로 완전히 분리하기 위해 타 증권사에 신규 개인형 IRP와 신규 연금저축펀드 2개를 미리 개설해 둡니다.',
    caution:
      '정년퇴임 전까지 개인 자금이나 세액공제용 납입금을 단 1원도 입금하지 말고 잔고 0원(빈 통장) 상태로 유지해야 합니다.',
    taxBenefit: '세액공제 재원(미래에셋)과 퇴직금 재원(타 증권사) 원천 분리',
  },
  {
    step: '2단계',
    timing: '2044년 8월 (만 65세 정년)',
    title: '신한은행 DC 퇴직급여 → 타 증권사 신규 IRP 전액 이전',
    method:
      '정년퇴임 시 신한은행 DC 적립금 전액을 사전 개설한 타 증권사 퇴직금 전용 IRP로 이전합니다. 보유 중인 ETF를 팔지 않고 그대로 옮기는 실물이전 제도를 활용할 수 있습니다.',
    caution:
      '기존 미래에셋 개인형 IRP로 합쳐 받으면 법정 인출 순서 충돌 및 중도해지 동반 페널티가 발생하므로 절대 합치지 마세요.',
    taxBenefit: '퇴직소득세 과세이연 및 이연퇴직소득 자격 유지',
  },
  {
    step: '3단계',
    timing: '2044년 9월 (만 65세 직후)',
    title: '타 증권사 신규 IRP → 동일 증권사 신규 연금저축펀드 전액 계좌이체',
    method:
      'IRP → 연금저축펀드 구간은 제도가 달라 실물이전이 불가합니다. 신규 IRP 안에서 보유 자산을 매도해 현금화한 뒤, 증권사 앱/창구에서 연금계좌 이체(IRP → 연금저축)를 신청합니다.',
    caution:
      '반드시 계좌 잔액 100% 전액을 한 번에 이체해야 합니다. 일부만 이체하면 일시금 인출(연금외수령)로 간주되어 퇴직소득세 감면이 취소됩니다.',
    taxBenefit: 'IRP 위험자산 70% 한도 해제 · 계좌 수수료 0원 · 부분 인출 가능',
  },
  {
    step: '4단계',
    timing: '2044년 9월 이후 (만 65세 – 종신)',
    title: '미국배당다우존스 월배당 ETF 100% 매수 및 분배금(월배당) 수령',
    method:
      '신규 연금저축펀드로 넘어온 현금 전액으로 KODEX·TIGER·SOL·ACE 미국배당다우존스 등 월배당 ETF를 100% 매수(필요 시 타겟커버드콜 일부 혼합)하고, 매월 들어오는 분배금만 연금으로 수령합니다.',
    caution:
      '누적 인출액이 DC 이전 원금에 도달하기 전(초반 약 20–25년)까지는 이연퇴직소득으로 과세되어 미래에셋 연 1,500만 원 분리과세 한도에 미포함되나, 원금 소진 이후(만 85세 전후)부터는 운용수익으로 전환되어 합산 관리해야 합니다.',
    taxBenefit:
      '연차별 퇴직소득세 30%→40%→50% 감면 · 만 90세 이후 소득 절벽 해소 · 원금 보존',
  },
];

// 현행 퇴직소득세(근속연수공제 + 환산급여공제 + 지방소득세 10% 포함) 실효세율 산출
export function calculateRetireEffectiveTaxRate(
  retirementIncomeKrw: number,
  serviceYears: number
): number {
  if (retirementIncomeKrw <= 0) return 0;
  const y = Math.max(1, Math.round(serviceYears));

  let serviceDeduction = 0;
  if (y <= 5) serviceDeduction = 1000000 * y;
  else if (y <= 10) serviceDeduction = 5000000 + 2000000 * (y - 5);
  else if (y <= 20) serviceDeduction = 15000000 + 2500000 * (y - 10);
  else serviceDeduction = 40000000 + 3000000 * (y - 20);

  const convertedPay = Math.max(
    0,
    ((retirementIncomeKrw - serviceDeduction) * 12) / y
  );

  let convertedDeduction = 0;
  if (convertedPay <= 8000000) {
    convertedDeduction = convertedPay;
  } else if (convertedPay <= 70000000) {
    convertedDeduction = 8000000 + (convertedPay - 8000000) * 0.6;
  } else if (convertedPay <= 100000000) {
    convertedDeduction = 45200000 + (convertedPay - 70000000) * 0.55;
  } else if (convertedPay <= 300000000) {
    convertedDeduction = 61700000 + (convertedPay - 100000000) * 0.45;
  } else {
    convertedDeduction = 151700000 + (convertedPay - 300000000) * 0.35;
  }

  const taxBase = Math.max(0, convertedPay - convertedDeduction);

  let convertedTax = 0;
  if (taxBase <= 14000000) convertedTax = taxBase * 0.06;
  else if (taxBase <= 50000000) convertedTax = taxBase * 0.15 - 1260000;
  else if (taxBase <= 88000000) convertedTax = taxBase * 0.24 - 5760000;
  else if (taxBase <= 150000000) convertedTax = taxBase * 0.35 - 15440000;
  else if (taxBase <= 300000000) convertedTax = taxBase * 0.38 - 19940000;
  else if (taxBase <= 500000000) convertedTax = taxBase * 0.4 - 25940000;
  else if (taxBase <= 1000000000) convertedTax = taxBase * 0.42 - 35940000;
  else convertedTax = taxBase * 0.45 - 65940000;

  const retireTax = Math.max(0, (convertedTax / 12) * y);
  const totalWithLocal = retireTax * 1.1;
  return totalWithLocal / retirementIncomeKrw;
}

export interface DcDividendYearPoint {
  yearIndex: number; // 1 = 만 65세(2044)
  age: number;
  calendarYear: number;
  dividendMonthlyGrossNominal: number;
  dividendMonthlyNetNominal: number;
  dividendMonthlyNetReal: number;
  splitMonthlyNetReal: number;
  isWithinDeferredPrincipal: boolean;
  appliedTaxLabel: string;
}

export interface DcDividendSimulationResult {
  projectedCorpus: number;
  effectiveRetireTaxRatePct: number;
  firstYearMonthlyGrossNominal: number;
  firstYearMonthlyNetNominal: number;
  firstYearMonthlyNetReal: number;
  principalExhaustYearIndex: number | null; // 누적 인출이 퇴직금 원금을 소진하는 연차
  principalExhaustAge: number | null;
  crossoverAge: number | null; // 실질 월배당이 25년 분할수령을 추월하는 만 나이
  totalRetireTaxSaved30yr: number;
  milestones: DcDividendYearPoint[]; // 만 65, 75, 80, 85, 90, 95세 요약
}

export function simulateDcDividendMode(params: {
  projectedCorpusKrw: number;
  serviceYears: number;
  dividendYieldPct: number;
  dividendGrowthPct: number;
  splitMonthlyNominalKrw: number;
  splitPayoutYears: number;
  pensionTax55to69Pct?: number;
  pensionTax70to79Pct?: number;
  pensionTax80PlusPct?: number;
  inflationRate?: number;
  baseNominalFactor2044?: number;
}): DcDividendSimulationResult {
  const {
    projectedCorpusKrw,
    serviceYears,
    dividendYieldPct,
    dividendGrowthPct,
    splitMonthlyNominalKrw,
    splitPayoutYears,
    pensionTax55to69Pct = 5.5,
    pensionTax70to79Pct = 4.4,
    pensionTax80PlusPct = 3.3,
    inflationRate = ANNUAL_INFLATION_RATE,
    baseNominalFactor2044 = NOMINAL_FACTOR_2044,
  } = params;

  const corpus = Math.max(0, Math.round(projectedCorpusKrw));
  const effRate = calculateRetireEffectiveTaxRate(corpus, serviceYears);
  const yieldRate = Math.max(0, dividendYieldPct) / 100;
  const growthRate = Math.max(0, dividendGrowthPct) / 100;

  let remainingDeferredPrincipal = corpus;
  let principalExhaustYearIndex: number | null = null;
  let principalExhaustAge: number | null = null;
  let crossoverAge: number | null = null;
  let totalRetireTaxSaved30yr = 0;

  const year1AnnualGross = corpus * yieldRate;
  const allPoints: DcDividendYearPoint[] = [];

  for (let yearIdx = 1; yearIdx <= 35; yearIdx++) {
    const age = 64 + yearIdx; // yearIdx 1 -> 만 65세
    const calendarYear = 2043 + yearIdx; // yearIdx 1 -> 2044년
    const annualGross =
      year1AnnualGross * Math.pow(1 + growthRate, yearIdx - 1);

    // 연차별 퇴직소득세 감면율 (2026 개정: 1~10년 30%, 11~20년 40%, 21년+ 50%)
    const reductionRatio =
      yearIdx <= 10 ? 0.3 : yearIdx <= 20 ? 0.4 : 0.5;
    const retirePayRatio = 1 - reductionRatio;

    const pensionRate =
      (age >= 80
        ? pensionTax80PlusPct
        : age >= 70
        ? pensionTax70to79Pct
        : pensionTax55to69Pct) / 100;

    let deferredPart = 0;
    let profitPart = 0;

    if (remainingDeferredPrincipal > 0) {
      deferredPart = Math.min(remainingDeferredPrincipal, annualGross);
      profitPart = Math.max(0, annualGross - deferredPart);
      remainingDeferredPrincipal = Math.max(
        0,
        remainingDeferredPrincipal - deferredPart
      );
      if (remainingDeferredPrincipal === 0 && principalExhaustYearIndex === null) {
        principalExhaustYearIndex = yearIdx;
        principalExhaustAge = age;
      }
    } else {
      profitPart = annualGross;
    }

    const deferredTax = deferredPart * effRate * retirePayRatio;
    const deferredSaved = deferredPart * effRate * reductionRatio;
    if (yearIdx <= 30) {
      totalRetireTaxSaved30yr += deferredSaved;
    }

    const profitTax = profitPart * pensionRate;
    const annualNet = Math.max(0, annualGross - deferredTax - profitTax);

    const inflationFactorAtYear =
      baseNominalFactor2044 * Math.pow(1 + inflationRate, yearIdx - 1);

    const dividendMonthlyGrossNominal = Math.round(annualGross / 12);
    const dividendMonthlyNetNominal = Math.round(annualNet / 12);
    const dividendMonthlyNetReal = Math.round(
      dividendMonthlyNetNominal / inflationFactorAtYear
    );

    const splitActive = yearIdx <= splitPayoutYears;
    const splitMonthlyNetReal = splitActive
      ? Math.round(splitMonthlyNominalKrw / inflationFactorAtYear)
      : 0;

    if (
      crossoverAge === null &&
      dividendMonthlyNetReal >= splitMonthlyNetReal &&
      corpus > 0
    ) {
      crossoverAge = age;
    }

    const isWithinDeferredPrincipal = profitPart === 0;
    const appliedTaxLabel = isWithinDeferredPrincipal
      ? `퇴직소득세 ${Math.round(reductionRatio * 100)}% 감면 (한도 미포함)`
      : deferredPart > 0
      ? `원금 소진 전환 (감면+연금세 ${(pensionRate * 100).toFixed(1)}%)`
      : `연금소득세 ${(pensionRate * 100).toFixed(1)}% (1,500만 한도 합산)`;

    allPoints.push({
      yearIndex: yearIdx,
      age,
      calendarYear,
      dividendMonthlyGrossNominal,
      dividendMonthlyNetNominal,
      dividendMonthlyNetReal,
      splitMonthlyNetReal,
      isWithinDeferredPrincipal,
      appliedTaxLabel,
    });
  }

  const first = allPoints[0];
  const milestoneAges = new Set([65, 75, 80, 85, 90, 95]);
  const milestones = allPoints.filter((p) => milestoneAges.has(p.age));

  return {
    projectedCorpus: corpus,
    effectiveRetireTaxRatePct: effRate * 100,
    firstYearMonthlyGrossNominal: first?.dividendMonthlyGrossNominal || 0,
    firstYearMonthlyNetNominal: first?.dividendMonthlyNetNominal || 0,
    firstYearMonthlyNetReal: first?.dividendMonthlyNetReal || 0,
    principalExhaustYearIndex,
    principalExhaustAge,
    crossoverAge,
    totalRetireTaxSaved30yr: Math.round(totalRetireTaxSaved30yr),
    milestones,
  };
}
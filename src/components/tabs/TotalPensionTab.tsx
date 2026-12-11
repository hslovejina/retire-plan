'use client';

import React, { useState, useMemo } from 'react';
import {
  Layers,
  TrendingUp,
  Target,
  ShieldCheck,
  CalendarClock,
  Landmark,
  Briefcase,
  Coins,
  ShieldAlert,
  ArrowRight,
  SlidersHorizontal,
  CheckCircle2,
  RefreshCw,
  Download,
  RotateCcw,
  HeartHandshake,
  Users,
} from 'lucide-react';
import {
  AccountRow,
  TransactionRow,
  PortfolioHoldingRow,
  PolicyRuleRow,
  MilestoneRow,
  IsaCycleRow,
  SpouseUnitChangeRow,
  AssetSnapshotRow,
  TabKey,
} from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';
import { simulateDcRetirement, getDcTaxPolicyRates } from '@/lib/dcTaxUtils';
import { DcPayoutMode, simulateDcDividendMode } from '@/lib/dcDividendUtils';
import { simulatePersonalPension } from '@/lib/personalPensionUtils';
import { formatTxDate } from '@/lib/dateUtils';
import {
  isDividendTx,
  isInterestTx,
  parseNumericInput,
  sumHoldingsEval,
  formatKoreanWon,
  formatEokMan,
} from '@/lib/txUtils';
import {
  BASE_NPS_FIXED_MONTHS,
  BASE_NPS_FIXED_PRINCIPAL,
  NOMINAL_FACTOR_2044,
  ANNUAL_INFLATION_RATE,
  DEFERRAL_ANNUAL_BONUS,
  parseChunapMonths,
  calculateNpsSimulation,
} from '@/lib/npsUtils';
import {
  SPOUSE_SCENARIOS,
  SpouseScenarioKey,
  SpouseScenarioSimulation,
  ReinvestMode,
  PrivatePensionTaxMode,
  KTC_BASE_UNITS,
  KTC_DEFAULT_INSTALLMENT_RATE_PCT,
  formatYmDot,
  simulateSpouseScenario,
} from '@/lib/spousePensionUtils';
import { usePersistentState } from '@/lib/usePersistentState';
import {
  exportTransactionsCsv,
  exportHoldingsCsv,
  exportSpouseUnitChangesCsv,
  exportFullBackupJson,
} from '@/lib/csvExport';
import { refreshHoldingPricesAction } from '@/app/actions/portfolio';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';
import CoupleCashflowChart from '@/components/total/CoupleCashflowChart';
import RetirementTaxHealthPanel from '@/components/total/RetirementTaxHealthPanel';
import DividendInterestReport from '@/components/total/DividendInterestReport';
import SmartCheckBanner from '@/components/total/SmartCheckBanner';
import UnifiedHoldingsCard from '@/components/total/UnifiedHoldingsCard';
import StressTestPanel from '@/components/total/StressTestPanel';
import AssetSnapshotTracker from '@/components/total/AssetSnapshotTracker';

interface TotalPensionTabProps {
  accounts: AccountRow[];
  npsTransactions: TransactionRow[];
  dcTransactions: TransactionRow[];
  dcHoldings: PortfolioHoldingRow[];
  personalTransactions: TransactionRow[];
  personalHoldings: PortfolioHoldingRow[];
  emergencyTransactions: TransactionRow[];
  emergencyHoldings: PortfolioHoldingRow[];
  isaCycles: IsaCycleRow[];
  milestones: MilestoneRow[];
  policyRules: PolicyRuleRow[];
  spouseUnitChanges: SpouseUnitChangeRow[];
  assetSnapshots: AssetSnapshotRow[];
  onNavigateTab: (tab: TabKey) => void;
}

const TARGET_MONTHLY_REAL_KRW = 3000000;
type NpsMode = 'plan240A' | 'actualChunap' | 'base221';

// 배우자 황금기(만 65세 시점) 2044년 명목 월액: 물가연동되는 사학연금만 물가계수 반영, 고정 명목인 공제회 분할급여·재투자 인출은 그대로 합산
function calcSpousePhase2Nominal2044(
  sim: SpouseScenarioSimulation,
  mode: ReinvestMode
): number {
  const tpsNominal2044 = Math.round(sim.tpsMonthlyNetKrw * NOMINAL_FACTOR_2044);
  const ktcFixedNominal = sim.ktcActualSchedule.installmentMonthlyNetKrw;
  const reinvestDrawNominal =
    mode === 'modeB2'
      ? sim.reinvestMonthlyDrawB2Krw
      : mode === 'modeB1'
      ? sim.reinvestMonthlyDrawB1Krw
      : 0;
  return tpsNominal2044 + ktcFixedNominal + reinvestDrawNominal;
}

export default function TotalPensionTab({
  accounts,
  npsTransactions,
  dcTransactions,
  dcHoldings,
  personalTransactions,
  personalHoldings,
  emergencyTransactions,
  emergencyHoldings,
  isaCycles,
  milestones,
  policyRules,
  spouseUnitChanges,
  assetSnapshots,
  onNavigateTab,
}: TotalPensionTabProps) {
  const { showToast } = useUiFeedback();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const policyTargetYear = Math.max(currentYear, 2044);

  const [isRefreshingAll, setIsRefreshingAll] = useState(false);

  // DB 정책 연동 (국민연금 · 분리과세 한도 · 교직원공제회 급여율 - 미래 시행 확정분 포함)
  const activeRatePct = getPolicyValue(
    policyRules,
    'NPS_CONTRIBUTION_RATE',
    currentYear,
    9.5
  );
  const activeAValue = getPolicyValue(
    policyRules,
    'NPS_A_VALUE',
    currentYear,
    3193511
  );
  const activeFormulaFactor = getPolicyValue(
    policyRules,
    'NPS_FORMULA_FACTOR',
    currentYear,
    0.1071437
  );
  const separateTaxLimit = getPolicyValue(
    policyRules,
    'PENSION_SEPARATE_TAX_LIMIT',
    policyTargetYear,
    15000000
  );
  const dbKtcRatePct = getPolicyValue(
    policyRules,
    'KTC_SAVINGS_RATE',
    policyTargetYear,
    KTC_DEFAULT_INSTALLMENT_RATE_PCT
  );

  // 1) 국민연금 시뮬레이터 설정
  const [npsMode, setNpsMode] = usePersistentState<NpsMode>(
    'retire_sim_total_nps_mode',
    'plan240A'
  );
  const [npsDelayYears, setNpsDelayYears] = usePersistentState<0 | 1 | 2 | 3>(
    'retire_sim_total_nps_delay',
    0
  );

  // 2) 3번 DC 탭과 localStorage 키 완전 동기화
  const [dcBaseAnnualDepositInput] = usePersistentState<string>(
    'retire_sim_dc_annual_deposit',
    '5800000'
  );
  const [dcWageGrowthPct] = usePersistentState<number>(
    'retire_sim_dc_wage_growth',
    2.0
  );
  const [dcAccumReturnPct, setDcAccumReturnPct] = usePersistentState<number>(
    'retire_sim_dc_accum_return',
    5.0
  );
  const [dcPayoutReturnPct] = usePersistentState<number>(
    'retire_sim_dc_payout_return',
    3.0
  );
  const [dcPayoutYears] = usePersistentState<number>(
    'retire_sim_dc_payout_years',
    25
  );
  const [dcServiceYears] = usePersistentState<number>(
    'retire_sim_dc_service_years',
    22
  );
  const [dcPayoutMode, setDcPayoutMode] = usePersistentState<DcPayoutMode>(
    'retire_sim_dc_payout_mode',
    'dividend100'
  );
  const [dcDivYieldPct, setDcDivYieldPct] = usePersistentState<number>(
    'retire_sim_dc_div_yield',
    3.2
  );
  const [dcDivGrowthPct, setDcDivGrowthPct] = usePersistentState<number>(
    'retire_sim_dc_div_growth',
    4.5
  );

  // 3) 4번 개인연금 탭과 localStorage 키 완전 동기화
  const [personalMonthlyAddInput, setPersonalMonthlyAddInput] =
    usePersistentState<string>('retire_sim_ps_monthly', '750000');
  const [personalIsaTransferInput] = usePersistentState<string>(
    'retire_sim_ps_isa_transfer',
    '0'
  );
  const [personalAccumReturnPct, setPersonalAccumReturnPct] =
    usePersistentState<number>('retire_sim_ps_accum_return', 6.0);
  const [personalDivYieldPct, setPersonalDivYieldPct] =
    usePersistentState<number>('retire_sim_ps_div_yield', 3.8);

  // 4) 7번 배우자 탭과 localStorage 키 완전 동기화 (null = DB 최신 금리 자동 추종)
  const [spouseScenarioKey, setSpouseScenarioKey] =
    usePersistentState<SpouseScenarioKey>(
      'retire_sim_spouse_scenario',
      'mid2033'
    );
  const [spouseReinvestMode, setSpouseReinvestMode] =
    usePersistentState<ReinvestMode>('retire_sim_spouse_reinvest_mode', 'modeB2');
  const [spouseReinvestReturnPct, setSpouseReinvestReturnPct] =
    usePersistentState<number>('retire_sim_spouse_reinvest_return', 6.0);
  const [spouseTpsTaxMode, setSpouseTpsTaxMode] =
    usePersistentState<PrivatePensionTaxMode>(
      'retire_sim_spouse_tps_tax',
      'progressive'
    );
  const [spouseKtcRateOverride, setSpouseKtcRateOverride] = usePersistentState<
    number | null
  >('retire_sim_spouse_ktc_rate_override', null);

  const spouseKtcRatePct =
    spouseKtcRateOverride !== null ? spouseKtcRateOverride : dbKtcRatePct;
  const isCustomSpouseKtcRate =
    spouseKtcRateOverride !== null &&
    Math.abs(spouseKtcRateOverride - dbKtcRatePct) >= 0.01;

  const handleChangeSpouseKtcRate = (nextRate: number) => {
    if (Math.abs(nextRate - dbKtcRatePct) < 0.01) {
      setSpouseKtcRateOverride(null);
    } else {
      setSpouseKtcRateOverride(nextRate);
    }
  };

  // CSV 백업 및 일괄 시세갱신용 전체 통합 데이터
  const allTransactions = useMemo(
    () =>
      [
        ...npsTransactions,
        ...dcTransactions,
        ...personalTransactions,
        ...emergencyTransactions,
      ].sort((a, b) =>
        formatTxDate(b.tx_date).localeCompare(formatTxDate(a.tx_date))
      ),
    [npsTransactions, dcTransactions, personalTransactions, emergencyTransactions]
  );

  const allHoldings = useMemo(
    () => [...dcHoldings, ...personalHoldings, ...emergencyHoldings],
    [dcHoldings, personalHoldings, emergencyHoldings]
  );

  const totalTickerHoldingCount = useMemo(
    () =>
      allHoldings.filter(
        (h) => !h.is_cash && h.ticker && h.ticker.trim() !== ''
      ).length,
    [allHoldings]
  );

  const handleRefreshAllAccounts = async () => {
    if (isRefreshingAll) return;
    setIsRefreshingAll(true);
    try {
      const res = await refreshHoldingPricesAction();
      showToast(res.message, res.success ? 'info' : 'error');
    } catch {
      showToast('전 계좌 실시간 시세 갱신 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsRefreshingAll(false);
    }
  };

  const handleExportTransactions = () => {
    if (allTransactions.length === 0) {
      showToast('백업할 거래 원장 내역이 없습니다.', 'info');
      return;
    }
    exportTransactionsCsv(allTransactions);
    showToast(
      `전체 거래 원장 ${allTransactions.length}건을 CSV 파일로 내려받았습니다.`,
      'success'
    );
  };

  const handleExportHoldings = () => {
    if (allHoldings.length === 0) {
      showToast('백업할 포트폴리오 데이터가 없습니다.', 'info');
      return;
    }
    exportHoldingsCsv(allHoldings);
    showToast(
      `전체 보유 종목·현금 ${allHoldings.length}건을 CSV 파일로 내려받았습니다.`,
      'success'
    );
  };

  const handleExportSpouseUnits = () => {
    if (spouseUnitChanges.length === 0) {
      showToast('백업할 배우자 구좌 증설 내역이 없습니다.', 'info');
      return;
    }
    exportSpouseUnitChangesCsv(spouseUnitChanges);
    showToast(
      `배우자 구좌 증설 이력 ${spouseUnitChanges.length}건을 CSV 파일로 내려받았습니다.`,
      'success'
    );
  };

  const handleExportFullJson = () => {
    exportFullBackupJson({
      accounts,
      transactions: allTransactions,
      holdings: allHoldings,
      isaCycles,
      milestones,
      policyRules,
      spouseUnitChanges,
      assetSnapshots,
    });
    showToast(
      '전체 계좌·원장·포트폴리오·ISA·로드맵·스냅샷 통합 JSON 백업을 내려받았습니다.',
      'success'
    );
  };

  const handleResetTotalSim = () => {
    setNpsMode('plan240A');
    setNpsDelayYears(0);
    setDcAccumReturnPct(5.0);
    setDcPayoutMode('dividend100');
    setDcDivYieldPct(3.2);
    setDcDivGrowthPct(4.5);
    setPersonalAccumReturnPct(6.0);
    setPersonalDivYieldPct(3.8);
    setPersonalMonthlyAddInput('750000');
    showToast('통합 시뮬레이터 설정을 기본값으로 복원했습니다.', 'info');
  };

  const taxPolicyRates = useMemo(
    () => getDcTaxPolicyRates(policyRules, policyTargetYear),
    [policyRules, policyTargetYear]
  );

  // 1. 계좌별 원금 · 평가액 통합 집계
  const assetSummary = useMemo(() => {
    const npsMonthlyTxs = npsTransactions.filter((t) => t.tx_type !== '추납');
    const npsChunapTxs = npsTransactions.filter((t) => t.tx_type === '추납');
    const npsAddedPrincipal = npsTransactions.reduce(
      (s, t) => s + Number(t.amount_krw || 0),
      0
    );
    const npsPrincipal = BASE_NPS_FIXED_PRINCIPAL + npsAddedPrincipal;
    const npsChunapMonths = npsChunapTxs.reduce(
      (s, t) => s + parseChunapMonths(t),
      0
    );
    const npsTotalMonths =
      BASE_NPS_FIXED_MONTHS + npsMonthlyTxs.length + npsChunapMonths;

    const dcPrincipalTxs = dcTransactions.filter(
      (t) => !isDividendTx(t.tx_type) && !isInterestTx(t.tx_type)
    );
    const dcPurePrincipal = dcPrincipalTxs.reduce(
      (s, t) => s + Math.abs(Number(t.amount_krw || 0)),
      0
    );
    const dcCurrentYearDeposited = dcPrincipalTxs
      .filter(
        (t) =>
          Number(formatTxDate(t.tx_date).slice(0, 4)) === currentYear &&
          !t.tx_type.includes('이전')
      )
      .reduce((s, t) => s + Math.abs(Number(t.amount_krw || 0)), 0);

    const dcAccountFallback = Number(
      accounts.find((a) => a.account_code === 'DC_SHINHAN')
        ?.current_balance_krw || 0
    );
    const dcEvalRaw = sumHoldingsEval(dcHoldings);
    const dcEval =
      dcEvalRaw > 0 ? dcEvalRaw : dcAccountFallback || dcPurePrincipal;

    const calcPureIn = (txs: TransactionRow[], code: string) =>
      txs
        .filter(
          (t) =>
            t.account_code === code &&
            !isDividendTx(t.tx_type) &&
            !isInterestTx(t.tx_type)
        )
        .reduce((s, t) => s + Number(t.amount_krw || 0), 0);

    const ps1Principal = Math.max(
      0,
      calcPureIn(personalTransactions, 'PENSION_SAVINGS_1')
    );
    const irpPrincipal = Math.max(
      0,
      calcPureIn(personalTransactions, 'IRP_PERSONAL')
    );
    const ps1EvalRaw = sumHoldingsEval(personalHoldings, 'PENSION_SAVINGS_1');
    const irpEvalRaw = sumHoldingsEval(personalHoldings, 'IRP_PERSONAL');
    const ps1Eval = ps1EvalRaw > 0 ? ps1EvalRaw : ps1Principal;
    const irpEval = irpEvalRaw > 0 ? irpEvalRaw : irpPrincipal;

    const isaPrincipal = Math.max(
      0,
      calcPureIn(emergencyTransactions, 'ISA_MIRAE')
    );
    const ps2Principal = Math.max(
      0,
      calcPureIn(emergencyTransactions, 'PENSION_SAVINGS_2')
    );
    const isaEvalRaw = sumHoldingsEval(emergencyHoldings, 'ISA_MIRAE');
    const ps2EvalRaw = sumHoldingsEval(emergencyHoldings, 'PENSION_SAVINGS_2');
    const isaEval = isaEvalRaw > 0 ? isaEvalRaw : isaPrincipal;
    const ps2Eval = ps2EvalRaw > 0 ? ps2EvalRaw : ps2Principal;

    const investPrincipal =
      dcPurePrincipal + ps1Principal + irpPrincipal + isaPrincipal + ps2Principal;
    const investEval = dcEval + ps1Eval + irpEval + isaEval + ps2Eval;
    const investProfit = investEval - investPrincipal;
    const investReturnPct =
      investPrincipal > 0 ? (investProfit / investPrincipal) * 100 : 0;

    return {
      npsPrincipal,
      npsTotalMonths,
      npsMonthlyTxs,
      npsChunapTxs,
      npsChunapMonths,
      dcPurePrincipal,
      dcCurrentYearDeposited,
      dcEval,
      ps1Principal,
      ps1Eval,
      irpPrincipal,
      irpEval,
      personalEval: ps1Eval + irpEval,
      isaPrincipal,
      isaEval,
      ps2Principal,
      ps2Eval,
      investPrincipal,
      investEval,
      investProfit,
      investReturnPct,
      grandTotalAsset: npsPrincipal + investEval,
    };
  }, [
    accounts,
    currentYear,
    npsTransactions,
    dcTransactions,
    dcHoldings,
    personalTransactions,
    personalHoldings,
    emergencyTransactions,
    emergencyHoldings,
  ]);

  // 2. 3층 연금 통합 월 수령액 시뮬레이션 (3·4번 상세 탭과 동일 파라미터 동기화)
  const pensionSim = useMemo(() => {
    const latestMonthlyTotal =
      assetSummary.npsMonthlyTxs.length > 0
        ? Number(assetSummary.npsMonthlyTxs[0].amount_krw)
        : 517560;
    const activeRate = activeRatePct / 100;
    const estIncome =
      activeRate > 0 ? Math.round(latestMonthlyTotal / activeRate) : 5448000;

    const npsSim = calculateNpsSimulation({
      monthlyTransactions: assetSummary.npsMonthlyTxs,
      chunapTransactions: assetSummary.npsChunapTxs,
      policyRules,
      monthlyTotalContribution100: latestMonthlyTotal,
      estimatedStandardMonthlyIncome: estIncome,
      activeAValue,
      activeFormulaFactor,
    });

    const baseNpsReal =
      npsMode === 'base221'
        ? npsSim.monthly221RealExact
        : npsMode === 'actualChunap'
        ? npsSim.monthlyActualReal
        : npsSim.monthly240RealA;

    const delayMultiplier = 1 + npsDelayYears * DEFERRAL_ANNUAL_BONUS;
    const npsMonthlyReal = Math.round(baseNpsReal * delayMultiplier);
    const npsNominalFactor =
      NOMINAL_FACTOR_2044 * Math.pow(1 + ANNUAL_INFLATION_RATE, npsDelayYears);
    const npsMonthlyNominal = Math.round(npsMonthlyReal * npsNominalFactor);

    const parsedDcAnnualDeposit = Math.max(
      0,
      Math.round(parseNumericInput(dcBaseAnnualDepositInput))
    );

    const dcSim = simulateDcRetirement({
      currentPrincipalKrw: assetSummary.dcPurePrincipal,
      currentBalanceKrw: assetSummary.dcEval,
      baseAnnualDepositKrw: parsedDcAnnualDeposit,
      wageGrowthPct: dcWageGrowthPct,
      accumReturnPct: dcAccumReturnPct,
      payoutReturnPct: dcPayoutReturnPct,
      payoutYears: dcPayoutYears,
      serviceYears: dcServiceYears,
      policyRates: taxPolicyRates,
      currentYear,
      currentMonth,
      currentYearDepositedKrw: assetSummary.dcCurrentYearDeposited,
    });

    const dcDivSim = simulateDcDividendMode({
      projectedCorpusKrw: dcSim.projectedCorpus,
      serviceYears: dcServiceYears,
      dividendYieldPct: dcDivYieldPct,
      dividendGrowthPct: dcDivGrowthPct,
      splitMonthlyNominalKrw: dcSim.avgMonthlyNet,
      splitPayoutYears: dcPayoutYears,
    });

    const dcMonthlyNominal =
      dcPayoutMode === 'dividend100'
        ? dcDivSim.firstYearMonthlyNetNominal
        : dcSim.avgMonthlyNet;
    const dcMonthlyReal =
      dcPayoutMode === 'dividend100'
        ? dcDivSim.firstYearMonthlyNetReal
        : Math.round(dcMonthlyNominal / NOMINAL_FACTOR_2044);

    const personalMonthlyAdd = Math.max(
      0,
      Math.round(parseNumericInput(personalMonthlyAddInput))
    );
    const personalIsaTransfer = Math.max(
      0,
      Math.round(parseNumericInput(personalIsaTransferInput))
    );

    const personalSim = simulatePersonalPension({
      currentPrincipalKrw:
        assetSummary.ps1Principal + assetSummary.irpPrincipal,
      currentEvalKrw: assetSummary.personalEval,
      monthlyDepositKrw: personalMonthlyAdd,
      isaTransferKrw: personalIsaTransfer,
      accumReturnPct: personalAccumReturnPct,
      dividendYieldPct: personalDivYieldPct,
      separateTaxLimitKrw: separateTaxLimit,
      taxRates: taxPolicyRates,
      currentYear,
      currentMonth,
    });

    const personalProjectedCorpus = personalSim.projectedCorpus;
    const personalMonthlyNominal = personalSim.firstPhaseMonthlyNet;
    const personalMonthlyReal = personalSim.firstPhaseMonthlyNetReal;
    const totalMonthlyReal = npsMonthlyReal + dcMonthlyReal + personalMonthlyReal;
    const totalMonthlyNominal =
      npsMonthlyNominal + dcMonthlyNominal + personalMonthlyNominal;
    const goalRealPct = Math.min(
      150,
      (totalMonthlyReal / TARGET_MONTHLY_REAL_KRW) * 100
    );

    return {
      npsMonthlyReal,
      npsMonthlyNominal,
      npsRecognizedLabel:
        npsMode === 'base221'
          ? '221개월'
          : npsMode === 'actualChunap'
          ? `${npsSim.actualRecognizedMonths}개월`
          : '240개월',
      dcCorpus: dcSim.projectedCorpus,
      dcPayoutYears: dcSim.payoutYears,
      dcMonthlyReal,
      dcMonthlyNominal,
      dcTaxSaved:
        dcPayoutMode === 'dividend100'
          ? dcDivSim.totalRetireTaxSaved30yr
          : dcSim.totalRetireTaxSaved,
      dcPrincipalExhaustAge: dcDivSim.principalExhaustAge,
      dcCrossoverAge: dcDivSim.crossoverAge,
      personalProjectedCorpus,
      personalAnnualGross: personalSim.annualGrossDividend,
      personalIsaTransfer,
      personalMonthlyReal,
      personalMonthlyNominal,
      isSeparateTaxSafe: personalSim.isSeparateTaxSafe,
      totalMonthlyReal,
      totalMonthlyNominal,
      goalRealPct,
    };
  }, [
    assetSummary,
    activeRatePct,
    activeAValue,
    activeFormulaFactor,
    policyRules,
    npsMode,
    npsDelayYears,
    dcBaseAnnualDepositInput,
    dcWageGrowthPct,
    dcAccumReturnPct,
    dcPayoutReturnPct,
    dcPayoutYears,
    dcServiceYears,
    dcPayoutMode,
    dcDivYieldPct,
    dcDivGrowthPct,
    taxPolicyRates,
    currentYear,
    currentMonth,
    personalAccumReturnPct,
    personalDivYieldPct,
    personalMonthlyAddInput,
    personalIsaTransferInput,
    separateTaxLimit,
  ]);

  // 3. 주요 일정 D-Day & 로드맵 진행률
  const scheduleStats = useMemo(() => {
    const today = new Date();
    const todayMid = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );
    const retireDate = new Date(2044, 7, 31);
    const retireDays = Math.max(
      0,
      Math.ceil(
        (retireDate.getTime() - todayMid.getTime()) / (1000 * 60 * 60 * 24)
      )
    );
    const retireYears = (retireDays / 365.25).toFixed(1);

    const activeIsa =
      isaCycles.find((c) => c.status === 'ACTIVE') || isaCycles[0] || null;
    const isaMatStr = activeIsa
      ? formatTxDate(activeIsa.maturity_date)
      : '2028-08-10';
    const [my, mm, md] = isaMatStr.split('-').map(Number);
    const isaMatDate = new Date(my, (mm || 1) - 1, md || 1);
    const isaDays = Math.ceil(
      (isaMatDate.getTime() - todayMid.getTime()) / (1000 * 60 * 60 * 24)
    );

    const completedMilestones = milestones.filter((m) => m.is_completed).length;

    return {
      retireYears,
      isaMatStr,
      isaDays,
      completedMilestones,
      totalMilestones: milestones.length,
    };
  }, [isaCycles, milestones]);

  // 4. 계좌별 통합 현황 테이블 행
  const accountRows = useMemo(() => {
    const rows: {
      code: string;
      name: string;
      role: string;
      tab: TabKey;
      principal: number;
      evalAmt: number;
      isInvestment: boolean;
      note: string;
    }[] = [
      {
        code: 'NPS',
        name: '1층 국민연금',
        role: '종신 기본연금',
        tab: 'national',
        principal: assetSummary.npsPrincipal,
        evalAmt: assetSummary.npsPrincipal,
        isInvestment: false,
        note: `누적 ${assetSummary.npsTotalMonths}개월 (추납 ${assetSummary.npsChunapMonths}개월 포함)`,
      },
      {
        code: 'DC',
        name: '2층 신한은행 DC 퇴직연금',
        role:
          dcPayoutMode === 'dividend100'
            ? `연금저축 이전 · 월배당 ${dcDivYieldPct.toFixed(1)}%`
            : `${pensionSim.dcPayoutYears}년 분할수령`,
        tab: 'retirement',
        principal: assetSummary.dcPurePrincipal,
        evalAmt: assetSummary.dcEval,
        isInvestment: true,
        note:
          dcPayoutMode === 'dividend100'
            ? '정년 시 타증권사 IRP→연금저축 100% 전액이체 · 미국배당다우존스 월배당 (원금 소진 전 1,500만 한도 미포함)'
            : '정년 시 퇴직금 전용 IRP 이전 · 30–50% 감면',
      },
      {
        code: 'PS1',
        name: '3층 미래에셋 연금저축1',
        role: '세액공제 · 배당전환',
        tab: 'personal',
        principal: assetSummary.ps1Principal,
        evalAmt: assetSummary.ps1Eval,
        isInvestment: true,
        note: '연 600만 세액공제 · 위험자산 100% 가능',
      },
      {
        code: 'IRP',
        name: '3층 미래에셋 개인형 IRP',
        role: '세액공제 · 배당전환',
        tab: 'personal',
        principal: assetSummary.irpPrincipal,
        evalAmt: assetSummary.irpEval,
        isInvestment: true,
        note: '연 300만 추가 세액공제 · 위험자산 70% 한도',
      },
      {
        code: 'ISA',
        name: '비상금 미래에셋 중개형 ISA',
        role: '비과세 · 만기전환',
        tab: 'emergency',
        principal: assetSummary.isaPrincipal,
        evalAmt: assetSummary.isaEval,
        isInvestment: true,
        note: `만기 ${scheduleStats.isaMatStr} (${
          scheduleStats.isaDays <= 0
            ? '만기 도래'
            : `D-${scheduleStats.isaDays}일`
        })`,
      },
      {
        code: 'PS2',
        name: '학자금 미래에셋 연금저축2',
        role: '비공제 · 무세금 인출',
        tab: 'emergency',
        principal: assetSummary.ps2Principal,
        evalAmt: assetSummary.ps2Eval,
        isInvestment: true,
        note: '2030/2033 학자금 원금 인출 · 수익은 65세 연금화',
      },
    ];

    return rows.map((r) => {
      const profit = r.isInvestment ? r.evalAmt - r.principal : 0;
      const returnPct =
        r.isInvestment && r.principal > 0 ? (profit / r.principal) * 100 : 0;
      const weightPct =
        assetSummary.grandTotalAsset > 0
          ? (r.evalAmt / assetSummary.grandTotalAsset) * 100
          : 0;
      return { ...r, profit, returnPct, weightPct };
    });
  }, [
    assetSummary,
    scheduleStats,
    pensionSim.dcPayoutYears,
    dcPayoutMode,
    dcDivYieldPct,
  ]);

  // 5. 배우자 연금 & 부부 합산 시뮬레이션 (은퇴시점별 × 공백기 운용형태별 × 정책 DB/변동금리)
  const spouseCurrentUnits = useMemo(() => {
    if (spouseUnitChanges.length === 0) return KTC_BASE_UNITS;
    const sorted = [...spouseUnitChanges].sort((a, b) =>
      a.effective_ym.localeCompare(b.effective_ym)
    );
    return sorted[sorted.length - 1].total_units;
  }, [spouseUnitChanges]);

  const spouseScenarioList = useMemo(
    () =>
      SPOUSE_SCENARIOS.map((meta) =>
        simulateSpouseScenario({
          meta,
          unitChanges: spouseUnitChanges,
          reinvestMode: spouseReinvestMode,
          reinvestReturnPct: spouseReinvestReturnPct,
          tpsTaxMode: spouseTpsTaxMode,
          ktcAccumRatePct: dbKtcRatePct,
          ktcInstallmentRatePct: spouseKtcRatePct,
        })
      ),
    [
      spouseUnitChanges,
      spouseReinvestMode,
      spouseReinvestReturnPct,
      spouseTpsTaxMode,
      dbKtcRatePct,
      spouseKtcRatePct,
    ]
  );

  const activeSpouseSim = useMemo(
    () =>
      spouseScenarioList.find((s) => s.meta.key === spouseScenarioKey) ||
      spouseScenarioList[1],
    [spouseScenarioList, spouseScenarioKey]
  );

  const spouseModeComparisons = useMemo(() => {
    const modeDefs: {
      key: ReinvestMode;
      label: string;
      desc: string;
    }[] = [
      {
        key: 'modeA',
        label: '모드 A · 즉시 생활비 소비',
        desc: '공백기 분할급여 소비 · 퇴직수당 별도 보유',
      },
      {
        key: 'modeB1',
        label: '모드 B-1 · 분할급여 단독 재투자',
        desc: '분할급여 전액 절세 재투자 (퇴직수당 별도)',
      },
      {
        key: 'modeB2',
        label: '모드 B-2 · 분할+퇴직수당 통합 재투자',
        desc: '분할급여 + 비과세 퇴직수당·끝수 전액 재투자',
      },
    ];

    return modeDefs.map((m) => {
      const sim = simulateSpouseScenario({
        meta: activeSpouseSim.meta,
        unitChanges: spouseUnitChanges,
        reinvestMode: m.key,
        reinvestReturnPct: spouseReinvestReturnPct,
        tpsTaxMode: spouseTpsTaxMode,
        ktcAccumRatePct: dbKtcRatePct,
        ktcInstallmentRatePct: spouseKtcRatePct,
      });

      const reinvestCorpus =
        m.key === 'modeB2'
          ? sim.reinvestCorpusB2Krw
          : m.key === 'modeB1'
          ? sim.reinvestCorpusB1Krw
          : 0;
      const reinvestDraw =
        m.key === 'modeB2'
          ? sim.reinvestMonthlyDrawB2Krw
          : m.key === 'modeB1'
          ? sim.reinvestMonthlyDrawB1Krw
          : 0;

      return {
        ...m,
        sim,
        reinvestCorpus,
        reinvestDraw,
        couplePhase2Real: pensionSim.totalMonthlyReal + sim.phase2MonthlyNetKrw,
        couplePhase3Real: pensionSim.totalMonthlyReal + sim.phase3MonthlyNetKrw,
      };
    });
  }, [
    activeSpouseSim.meta,
    spouseUnitChanges,
    spouseReinvestReturnPct,
    spouseTpsTaxMode,
    dbKtcRatePct,
    spouseKtcRatePct,
    pensionSim.totalMonthlyReal,
  ]);

  const coupleActivePhase2Real =
    pensionSim.totalMonthlyReal + activeSpouseSim.phase2MonthlyNetKrw;
  const coupleActivePhase3Real =
    pensionSim.totalMonthlyReal + activeSpouseSim.phase3MonthlyNetKrw;
  const coupleActivePhase2Nominal2044 =
    pensionSim.totalMonthlyNominal +
    calcSpousePhase2Nominal2044(activeSpouseSim, spouseReinvestMode);

  const personalMonthlyKoreanWon = formatKoreanWon(personalMonthlyAddInput);

  return (
    <div className="space-y-6">
      {/* 0. 이번 달 스마트 점검 알림 배너 */}
      <SmartCheckBanner
        npsTransactions={npsTransactions}
        personalTransactions={personalTransactions}
        allHoldings={allHoldings}
        policyRules={policyRules}
        isaDays={scheduleStats.isaDays}
        isaMatStr={scheduleStats.isaMatStr}
        isRefreshingAll={isRefreshingAll}
        onRefreshPrices={handleRefreshAllAccounts}
        onNavigateTab={onNavigateTab}
      />

      {/* 1. 상단 통합 KPI 마스터 카드 + 전 계좌 시세갱신 · CSV 백업 도구바 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="flex items-center gap-2 text-blue-700 text-xs font-bold">
                <Layers className="w-4 h-4" />
                <span>1. 총연금 · 비상금 실시간 통합 대시보드 (2–7번 탭 DB 연동)</span>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
                정년(2044.08)까지 약 {scheduleStats.retireYears}년 · 로드맵{' '}
                {scheduleStats.completedMilestones}/{scheduleStats.totalMilestones} 완료
              </span>
            </div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-900">
              만 65세 월 300만 원(현재가치) · 3층 연금 통합 현황
            </h2>
            <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
              국민연금, 신한은행 DC 퇴직연금, 미래에셋 개인연금·비상금 계좌의 실제 DB 잔고와 네이버증권 실시간 평가액을 한눈에 모아 보여줍니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleRefreshAllAccounts}
              disabled={isRefreshingAll || totalTickerHoldingCount === 0}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`}
              />
              <span>
                {isRefreshingAll
                  ? '전 계좌 갱신 중...'
                  : `전 계좌 시세 일괄 갱신 (${totalTickerHoldingCount})`}
              </span>
            </button>

            <button
              type="button"
              onClick={handleExportTransactions}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="전체 6대 계좌 거래 원장을 엑셀 호환 CSV로 백업"
            >
              <Download className="w-3.5 h-3.5 text-emerald-600" />
              <span>원장 CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportHoldings}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="전체 보유 ETF·현금성 대기자산을 엑셀 호환 CSV로 백업"
            >
              <Download className="w-3.5 h-3.5 text-indigo-600" />
              <span>포트폴리오 CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportSpouseUnits}
              className="px-3 py-2 rounded-xl bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="배우자 교직원공제회 장기저축 구좌 증설 이력을 CSV로 백업"
            >
              <Download className="w-3.5 h-3.5 text-rose-600" />
              <span>배우자 CSV</span>
            </button>

            <button
              type="button"
              onClick={handleExportFullJson}
              className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              title="전체 DB 데이터(원장·포트폴리오·ISA·로드맵·정책·스냅샷)를 JSON으로 일괄 백업"
            >
              <Download className="w-3.5 h-3.5 text-amber-700" />
              <span>전체 JSON</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              ① 총 누적 노후·비상 자산
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">
              {assetSummary.grandTotalAsset.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              국민연금 {assetSummary.npsPrincipal.toLocaleString()} + 금융자산{' '}
              {assetSummary.investEval.toLocaleString()}
            </div>
          </div>

          <div
            className={`border rounded-xl p-4 ${
              assetSummary.investEval === 0
                ? 'bg-slate-50 border-slate-200/80'
                : assetSummary.investProfit >= 0
                ? 'bg-emerald-50/70 border-emerald-200/80'
                : 'bg-rose-50/70 border-rose-200/80'
            }`}
          >
            <div className="flex items-center gap-1 text-xs font-medium text-slate-600">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>② 금융투자 계좌 통합 수익률</span>
            </div>
            {assetSummary.investPrincipal > 0 && assetSummary.investEval > 0 ? (
              <>
                <div
                  className={`text-xl font-bold mt-1 tabular-nums ${
                    assetSummary.investProfit >= 0
                      ? 'text-emerald-800'
                      : 'text-rose-700'
                  }`}
                >
                  {assetSummary.investReturnPct >= 0 ? '+' : ''}
                  {assetSummary.investReturnPct.toFixed(2)}%
                </div>
                <div
                  className={`text-xs font-semibold mt-1 tabular-nums ${
                    assetSummary.investProfit >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                  }`}
                >
                  {assetSummary.investProfit >= 0 ? '+' : ''}
                  {assetSummary.investProfit.toLocaleString()}원 (원금{' '}
                  {assetSummary.investPrincipal.toLocaleString()}원)
                </div>
              </>
            ) : (
              <>
                <div className="text-xl font-bold text-slate-500 mt-1">-</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  3–5번 탭 원장·종목 등록 시 산출
                </div>
              </>
            )}
          </div>

          <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-4">
            <div className="flex items-center gap-1 text-xs font-medium text-blue-700">
              <Target className="w-3.5 h-3.5 text-blue-600" />
              <span>③ 만 65세 합산 월 연금 (현재가치)</span>
            </div>
            <div className="text-xl font-bold text-blue-900 mt-1 tabular-nums">
              월 {pensionSim.totalMonthlyReal.toLocaleString()}원
            </div>
            <div className="text-[11px] text-blue-800/80 font-semibold mt-1 tabular-nums">
              2044년 명목 월 {pensionSim.totalMonthlyNominal.toLocaleString()}원
              (목표 {pensionSim.goalRealPct.toFixed(1)}%)
            </div>
          </div>

          <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-4">
            <div className="flex items-center gap-1 text-xs font-medium text-amber-800">
              <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
              <span>④ ISA 만기 · 로드맵 현황</span>
            </div>
            <div className="text-xl font-bold text-amber-900 mt-1 tabular-nums">
              {scheduleStats.isaDays <= 0
                ? 'ISA 만기 도래'
                : `ISA D-${scheduleStats.isaDays}일`}
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              만기 {scheduleStats.isaMatStr} · 로드맵{' '}
              {scheduleStats.completedMilestones}/{scheduleStats.totalMilestones}
              단계 완료
            </div>
          </div>
        </div>
      </div>

      {/* 2. 만 65세 3층 연금 통합 시뮬레이터 */}
      <div className="bg-white border-2 border-blue-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-blue-700">
              <SlidersHorizontal className="w-4 h-4" />
              <span>
                3층 연금 통합 월 수령액 시뮬레이터 (3·4번 상세 탭 설정과 실시간 동기화)
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              국민연금 + 신한 DC(
              {dcPayoutMode === 'dividend100'
                ? '연금저축 100% 월배당'
                : `${pensionSim.dcPayoutYears}년 분할`}
              ) + 미래에셋 개인연금 배당(세후) 통합 비교
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`px-3 py-1 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${
                pensionSim.totalMonthlyReal >= TARGET_MONTHLY_REAL_KRW
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {pensionSim.totalMonthlyReal >= TARGET_MONTHLY_REAL_KRW
                  ? `현재가치 월 300만 원 목표 달성 (+${(
                      pensionSim.totalMonthlyReal - TARGET_MONTHLY_REAL_KRW
                    ).toLocaleString()}원)`
                  : `월 300만 원 목표 대비 -${(
                      TARGET_MONTHLY_REAL_KRW - pensionSim.totalMonthlyReal
                    ).toLocaleString()}원`}
              </span>
            </span>

            <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
              <button
                type="button"
                onClick={() => setDcPayoutMode('dividend100')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  dcPayoutMode === 'dividend100'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                DC 100% 월배당
              </button>
              <button
                type="button"
                onClick={() => setDcPayoutMode('split25')}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                  dcPayoutMode === 'split25'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                DC {pensionSim.dcPayoutYears}년 분할
              </button>
            </div>

            <button
              type="button"
              onClick={handleResetTotalSim}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
              title="시뮬레이터 슬라이더와 입력값을 기본값으로 복원"
            >
              <RotateCcw className="w-3 h-3" />
              <span>기본값</span>
            </button>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                국민연금 기준
              </label>
              <select
                value={npsMode}
                onChange={(e) => setNpsMode(e.target.value as NpsMode)}
                className="w-full h-9 px-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-800"
              >
                <option value="plan240A">240개월 완성 (권장)</option>
                <option value="actualChunap">실제 DB 추납 반영</option>
                <option value="base221">기본 221개월만</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                국민연금 지연 수령
              </label>
              <select
                value={npsDelayYears}
                onChange={(e) =>
                  setNpsDelayYears(Number(e.target.value) as 0 | 1 | 2 | 3)
                }
                className="w-full h-9 px-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-800"
              >
                <option value={0}>정상 (만 65세 · 0%)</option>
                <option value={1}>1년 지연 (만 66세 · +7.2%)</option>
                <option value={2}>2년 지연 (만 67세 · +14.4%)</option>
                <option value={3}>3년 지연 (만 68세 · +21.6%)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                DC 적립 수익률:{' '}
                <span className="text-emerald-700">
                  {dcAccumReturnPct.toFixed(1)}%
                </span>
              </label>
              <input
                type="range"
                min={1}
                max={10}
                step={0.5}
                value={dcAccumReturnPct}
                onChange={(e) => setDcAccumReturnPct(Number(e.target.value))}
                className="w-full accent-emerald-600 mt-2 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                개인연금 수익률:{' '}
                <span className="text-indigo-700">
                  {personalAccumReturnPct.toFixed(1)}%
                </span>
              </label>
              <input
                type="range"
                min={2}
                max={12}
                step={0.5}
                value={personalAccumReturnPct}
                onChange={(e) =>
                  setPersonalAccumReturnPct(Number(e.target.value))
                }
                className="w-full accent-indigo-600 mt-2 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-[11px] font-bold text-slate-700">
                  개인연금 월 적립
                </label>
                {personalMonthlyKoreanWon && (
                  <span className="text-[10px] font-bold text-indigo-700 tabular-nums">
                    {personalMonthlyKoreanWon}
                  </span>
                )}
              </div>
              <input
                type="number"
                step={50000}
                value={personalMonthlyAddInput}
                onChange={(e) => setPersonalMonthlyAddInput(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                개인연금 배당률:{' '}
                <span className="text-blue-700">
                  {personalDivYieldPct.toFixed(1)}%
                </span>
              </label>
              <input
                type="range"
                min={2}
                max={7}
                step={0.2}
                value={personalDivYieldPct}
                onChange={(e) => setPersonalDivYieldPct(Number(e.target.value))}
                className="w-full accent-blue-600 mt-2 cursor-pointer"
              />
            </div>
          </div>

          {dcPayoutMode === 'dividend100' && (
            <div className="pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-3 items-center">
              <div className="text-[11px] font-bold text-emerald-800">
                DC 연금저축 이전 후 100% 월배당 설정
                <span className="block text-[10px] font-medium text-slate-500 mt-0.5">
                  {pensionSim.dcCrossoverAge
                    ? `만 ${pensionSim.dcCrossoverAge}세부터 분할수령 역전 · `
                    : ''}
                  {pensionSim.dcPrincipalExhaustAge
                    ? `만 ${pensionSim.dcPrincipalExhaustAge - 1}세까지 1,500만 한도 미포함`
                    : '35년 이상 한도 미포함'}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1">
                  <span>DC 전환 초기 배당률 (실유입)</span>
                  <span className="text-emerald-700 tabular-nums">
                    연 {dcDivYieldPct.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={2.5}
                  max={10.0}
                  step={0.1}
                  value={dcDivYieldPct}
                  onChange={(e) => setDcDivYieldPct(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 mb-1">
                  <span>DC 연평균 배당성장률</span>
                  <span className="text-indigo-700 tabular-nums">
                    연 +{dcDivGrowthPct.toFixed(1)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={8.0}
                  step={0.5}
                  value={dcDivGrowthPct}
                  onChange={(e) => setDcDivGrowthPct(Number(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>
            </div>
          )}
        </div>

        {/* 월 300만 원 목표 달성 게이지 바 */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span className="text-slate-700">
              현재가치 기준 목표 달성률 (목표: 월 3,000,000원)
            </span>
            <span className="text-blue-800 tabular-nums">
              월 {pensionSim.totalMonthlyReal.toLocaleString()}원 (
              {pensionSim.goalRealPct.toFixed(1)}%)
            </span>
          </div>
          <div className="h-4 w-full rounded-full bg-slate-200 overflow-hidden flex">
            <div
              className="h-full bg-blue-600 transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  (pensionSim.npsMonthlyReal / TARGET_MONTHLY_REAL_KRW) * 100
                )}%`,
              }}
              title="1층 국민연금"
            />
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  (pensionSim.dcMonthlyReal / TARGET_MONTHLY_REAL_KRW) * 100
                )}%`,
              }}
              title="2층 DC 퇴직연금"
            />
            <div
              className="h-full bg-indigo-500 transition-all duration-300"
              style={{
                width: `${Math.min(
                  100,
                  (pensionSim.personalMonthlyReal / TARGET_MONTHLY_REAL_KRW) *
                    100
                )}%`,
              }}
              title="3층 개인연금 배당"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
              1층 국민연금 ({pensionSim.npsMonthlyReal.toLocaleString()}원)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
              2층 DC ({dcPayoutMode === 'dividend100' ? '100% 월배당' : '분할수령'}{' '}
              {pensionSim.dcMonthlyReal.toLocaleString()}원)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
              3층 개인연금 배당 ({pensionSim.personalMonthlyReal.toLocaleString()}
              원)
            </span>
          </div>
        </div>

        {/* 3층 연금 통합 비교 테이블 */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">연금 층 / 계좌</th>
                <th className="py-3 px-4 whitespace-nowrap">수령 방식 · 세무 특성</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">정년(2044) 예상 재원</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">현재가치 월 수령액</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">2044년 명목 월 수령액</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              <tr className="hover:bg-slate-50 transition">
                <td className="py-3.5 px-4 font-bold text-blue-800 flex items-center gap-2 whitespace-nowrap">
                  <Landmark className="w-4 h-4 shrink-0" />
                  <span>1층 국민연금 ({pensionSim.npsRecognizedLabel})</span>
                </td>
                <td className="py-3.5 px-4 text-xs text-slate-600">
                  만 {65 + npsDelayYears}세 개시 · 종신 지급 · 매년 물가상승률 연동
                </td>
                <td className="py-3.5 px-4 text-right text-slate-500 text-xs whitespace-nowrap">
                  공적 종신연금
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                  월 {pensionSim.npsMonthlyReal.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-blue-700 tabular-nums whitespace-nowrap">
                  월 {pensionSim.npsMonthlyNominal.toLocaleString()}원
                </td>
              </tr>

              <tr className="hover:bg-slate-50 transition">
                <td className="py-3.5 px-4 font-bold text-emerald-800 flex items-center gap-2 whitespace-nowrap">
                  <Briefcase className="w-4 h-4 shrink-0" />
                  <span>
                    2층 신한은행 DC (
                    {dcPayoutMode === 'dividend100'
                      ? '연금저축 100% 월배당'
                      : `${pensionSim.dcPayoutYears}년 분할`}
                    )
                  </span>
                </td>
                <td className="py-3.5 px-4 text-xs text-slate-600">
                  {dcPayoutMode === 'dividend100' ? (
                    <>
                      타증권사 IRP→연금저축 전액이체 · 배당 {dcDivYieldPct.toFixed(1)}%
                      (연 +{dcDivGrowthPct.toFixed(1)}% 성장 · 종신) ·{' '}
                      <span className="font-bold text-emerald-700">
                        {pensionSim.dcPrincipalExhaustAge
                          ? `만 ${pensionSim.dcPrincipalExhaustAge - 1}세까지 1,500만 한도 미포함`
                          : '원금 소진 전 1,500만 한도 미포함'}
                      </span>
                    </>
                  ) : (
                    <>
                      {pensionSim.dcPayoutYears}년 분할(만 65–
                      {65 + pensionSim.dcPayoutYears}세) · 퇴직소득세 30–50% 감면
                      (약 {pensionSim.dcTaxSaved.toLocaleString()}원 절세)
                    </>
                  )}
                </td>
                <td className="py-3.5 px-4 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                  {pensionSim.dcCorpus.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                  월 {pensionSim.dcMonthlyReal.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                  월 {pensionSim.dcMonthlyNominal.toLocaleString()}원
                </td>
              </tr>

              <tr className="hover:bg-slate-50 transition">
                <td className="py-3.5 px-4 font-bold text-indigo-800 flex items-center gap-2 whitespace-nowrap">
                  <Coins className="w-4 h-4 shrink-0" />
                  <span>3층 미래에셋 개인연금 (연금1+IRP)</span>
                </td>
                <td className="py-3.5 px-4 text-xs text-slate-600">
                  원금보존 배당전환({personalDivYieldPct}%)
                  {pensionSim.personalIsaTransfer > 0
                    ? ` · ISA전환 ${formatEokMan(pensionSim.personalIsaTransfer)} 반영`
                    : ''}{' '}
                  ·{' '}
                  <span
                    className={
                      pensionSim.isSeparateTaxSafe
                        ? 'font-bold text-emerald-700'
                        : 'font-bold text-rose-700'
                    }
                  >
                    {pensionSim.isSeparateTaxSafe
                      ? '분리과세(1,500만) 안전'
                      : '분리과세 한도 초과 주의'}
                  </span>
                </td>
                <td className="py-3.5 px-4 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                  {pensionSim.personalProjectedCorpus.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                  월 {pensionSim.personalMonthlyReal.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-indigo-700 tabular-nums whitespace-nowrap">
                  월 {pensionSim.personalMonthlyNominal.toLocaleString()}원
                </td>
              </tr>
            </tbody>

            <tfoot className="bg-blue-50/80 border-t-2 border-blue-200 font-bold text-slate-900">
              <tr>
                <td colSpan={3} className="py-3.5 px-4 text-sm whitespace-nowrap">
                  3층 연금 합계 (세후 예상 월 실수령액)
                </td>
                <td className="py-3.5 px-4 text-right text-base text-blue-900 tabular-nums whitespace-nowrap">
                  월 {pensionSim.totalMonthlyReal.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right text-base text-emerald-800 tabular-nums whitespace-nowrap">
                  월 {pensionSim.totalMonthlyNominal.toLocaleString()}원
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 2-2. 수익률 · 물가 스트레스 테스트 & 월 300만 원 추가납입 역산 */}
      <StressTestPanel
        npsMonthlyReal={pensionSim.npsMonthlyReal}
        dcPurePrincipal={assetSummary.dcPurePrincipal}
        dcEval={assetSummary.dcEval}
        dcBaseAnnualDeposit={Math.max(
          0,
          Math.round(parseNumericInput(dcBaseAnnualDepositInput))
        )}
        dcWageGrowthPct={dcWageGrowthPct}
        dcAccumReturnPct={dcAccumReturnPct}
        dcPayoutReturnPct={dcPayoutReturnPct}
        dcPayoutYears={dcPayoutYears}
        dcServiceYears={dcServiceYears}
        dcCurrentYearDeposited={assetSummary.dcCurrentYearDeposited}
        personalPrincipal={assetSummary.ps1Principal + assetSummary.irpPrincipal}
        personalEval={assetSummary.personalEval}
        personalMonthlyAdd={Math.max(
          0,
          Math.round(parseNumericInput(personalMonthlyAddInput))
        )}
        personalIsaTransfer={pensionSim.personalIsaTransfer}
        personalAccumReturnPct={personalAccumReturnPct}
        personalDivYieldPct={personalDivYieldPct}
        separateTaxLimit={separateTaxLimit}
        taxPolicyRates={taxPolicyRates}
        currentYear={currentYear}
        currentMonth={currentMonth}
        dcPayoutMode={dcPayoutMode}
        dcDivYieldPct={dcDivYieldPct}
        dcDivGrowthPct={dcDivGrowthPct}
      />

      {/* 3. 계좌별 실시간 자산 현황 통합표 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>전체 6대 연금 · 비상금 계좌 실시간 현황 (클릭 시 상세 탭 이동)</span>
          </h3>
          <span className="text-xs font-semibold text-slate-500">
            네이버증권 최근 갱신 시세 및 DB 원장 기준
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">계좌명</th>
                <th className="py-3 px-4 whitespace-nowrap">역할</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">순수 납입원금</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">현재 평가액</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">수익률 (손익)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">비중</th>
                <th className="py-3 px-4 whitespace-nowrap">핵심 메모</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {accountRows.map((row) => (
                <tr
                  key={row.code}
                  onClick={() => onNavigateTab(row.tab)}
                  className="hover:bg-blue-50/50 transition cursor-pointer group"
                >
                  <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5 group-hover:text-blue-700">
                      {row.name}
                      <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition text-blue-600" />
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-xs font-semibold text-slate-600 whitespace-nowrap">
                    {row.role}
                  </td>
                  <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {row.principal.toLocaleString()}원
                  </td>
                  <td className="py-3.5 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {row.evalAmt.toLocaleString()}원
                  </td>
                  <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                    {row.isInvestment && row.principal > 0 ? (
                      <span
                        className={`font-bold ${
                          row.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                        }`}
                      >
                        {row.returnPct >= 0 ? '+' : ''}
                        {row.returnPct.toFixed(1)}%
                      </span>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right font-semibold text-indigo-700 tabular-nums whitespace-nowrap">
                    {row.weightPct.toFixed(1)}%
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-500 min-w-[180px]">
                    {row.note}
                  </td>
                </tr>
              ))}
            </tbody>

            <tfoot className="bg-slate-100/90 border-t-2 border-slate-300 font-bold text-slate-900">
              <tr>
                <td colSpan={2} className="py-3.5 px-4 text-sm whitespace-nowrap">
                  전체 6대 계좌 합계
                </td>
                <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                  {(
                    assetSummary.npsPrincipal + assetSummary.investPrincipal
                  ).toLocaleString()}
                  원
                </td>
                <td className="py-3.5 px-4 text-right text-base text-blue-900 tabular-nums whitespace-nowrap">
                  {assetSummary.grandTotalAsset.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right text-xs text-emerald-700 tabular-nums whitespace-nowrap">
                  {assetSummary.investPrincipal > 0
                    ? `투자 ${
                        assetSummary.investReturnPct >= 0 ? '+' : ''
                      }${assetSummary.investReturnPct.toFixed(1)}%`
                    : '-'}
                </td>
                <td className="py-3.5 px-4 text-right tabular-nums whitespace-nowrap">
                  100.0%
                </td>
                <td className="py-3.5 px-4 text-xs font-medium text-slate-500 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onNavigateTab('roadmap')}
                    className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-bold cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>6번 로드맵 · 분리 운용 가이드 보기</span>
                  </button>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 3-2. 전 계좌 통합 종목(티커) 합산 & 자산군 집중도 */}
      <UnifiedHoldingsCard holdings={allHoldings} />

      {/* 3-3. 월별 순자산 스냅샷 기록 & 성장 곡선 */}
      <AssetSnapshotTracker
        snapshots={assetSnapshots}
        currentGrandTotal={assetSummary.grandTotalAsset}
        currentInvestEval={assetSummary.investEval}
        projected2044InvestCorpus={
          pensionSim.dcCorpus + pensionSim.personalProjectedCorpus
        }
      />

      {/* 4. 부부 합산 월 연금 시뮬레이션 (내 3층 연금 + 배우자 사학연금·교직원공제회) */}
      <div className="bg-white border-2 border-rose-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-rose-700">
              <HeartHandshake className="w-4 h-4" />
              <span>
                부부 합산 월 연금 통합 시뮬레이션 (HS ♥ JA · 7번 배우자 탭 · 정책 DB 실시간 연동)
              </span>
              <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-[11px] tabular-nums">
                배우자 장기저축 {spouseCurrentUnits.toLocaleString()}구좌 반영
              </span>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 text-[11px] tabular-nums">
                공제회 적립 {dbKtcRatePct.toFixed(2)}% / 분할{' '}
                {spouseKtcRatePct.toFixed(2)}%
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              배우자 은퇴시점 · 공백기 운용형태별 수령액 & 내 3층 연금 합산 (2026년 현재가치 세후)
            </h3>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('spouse')}
            className="self-start md:self-auto px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <HeartHandshake className="w-3.5 h-3.5" />
            <span>7. 배우자 상세 · 구좌 관리</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 부부 합산 요약 KPI 카드 3개 (만 65세 동시수령 기준) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4">
            <div className="text-xs font-semibold text-blue-700">
              ① 나의 3층 연금 (2044.09 만 65세–)
            </div>
            <div className="text-xl font-bold text-blue-950 mt-1 tabular-nums">
              월 {pensionSim.totalMonthlyReal.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              국민 {pensionSim.npsMonthlyReal.toLocaleString()} + DC{' '}
              {pensionSim.dcMonthlyReal.toLocaleString()} + 개인{' '}
              {pensionSim.personalMonthlyReal.toLocaleString()}
            </div>
          </div>

          <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4">
            <div className="text-xs font-semibold text-rose-700">
              ② 배우자 연금 ({activeSpouseSim.meta.badge} ·{' '}
              {spouseReinvestMode === 'modeB2'
                ? '통합재투자 B-2'
                : spouseReinvestMode === 'modeB1'
                ? '분할재투자 B-1'
                : '즉시소비 A'}
              )
            </div>
            <div className="text-xl font-bold text-rose-950 mt-1 tabular-nums">
              월 {activeSpouseSim.phase2MonthlyNetKrw.toLocaleString()}원
            </div>
            <div className="text-[11px] text-rose-800/80 font-semibold mt-1 tabular-nums">
              {activeSpouseSim.meta.installmentEndAgeLabel} 분할종료 후: 월{' '}
              {activeSpouseSim.phase3MonthlyNetKrw.toLocaleString()}원 (종신)
            </div>
          </div>

          <div className="bg-emerald-50/80 border-2 border-emerald-300 rounded-xl p-4">
            <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
              <Users className="w-3.5 h-3.5 text-emerald-600" />
              <span>③ 부부 합산 월 실수령액 (만 65세 황금기)</span>
            </div>
            <div className="text-xl font-bold text-emerald-950 mt-1 tabular-nums">
              월 {coupleActivePhase2Real.toLocaleString()}원
            </div>
            <div className="text-[11px] text-emerald-800 font-semibold mt-1 tabular-nums">
              2044년 명목 월 {coupleActivePhase2Nominal2044.toLocaleString()}원 ·
              초고령기 월 {coupleActivePhase3Real.toLocaleString()}원
            </div>
          </div>
        </div>

        {/* 배우자 조건 선택 컨트롤 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              배우자 은퇴 시점
            </label>
            <select
              value={spouseScenarioKey}
              onChange={(e) =>
                setSpouseScenarioKey(e.target.value as SpouseScenarioKey)
              }
              className="w-full h-9 px-2.5 rounded-lg bg-white border border-rose-300 text-xs font-bold text-rose-900"
            >
              {SPOUSE_SCENARIOS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.badge} · {formatYmDot(s.retireYm)} ({s.retireAgeLabel})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              공백기 퇴직수당·분할급여 운용형태
            </label>
            <select
              value={spouseReinvestMode}
              onChange={(e) =>
                setSpouseReinvestMode(e.target.value as ReinvestMode)
              }
              className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-800"
            >
              <option value="modeA">모드 A · 즉시 생활비 소비</option>
              <option value="modeB1">모드 B-1 · 분할급여 단독 재투자</option>
              <option value="modeB2">
                모드 B-2 · 분할+퇴직수당 통합 재투자
              </option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              공백기 재투자 수익률:{' '}
              <span className="text-emerald-700">
                연 {spouseReinvestReturnPct.toFixed(1)}%
              </span>
            </label>
            <div className="flex items-center gap-1.5 mt-1">
              {[5.0, 6.0, 7.5].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setSpouseReinvestReturnPct(rate)}
                  className={`flex-1 h-8 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                    spouseReinvestReturnPct === rate
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {rate.toFixed(1)}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              사학연금 세율 기준
            </label>
            <select
              value={spouseTpsTaxMode}
              onChange={(e) =>
                setSpouseTpsTaxMode(e.target.value as PrivatePensionTaxMode)
              }
              className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-800"
            >
              <option value="progressive">누진 간이세액표 (6.23–7.98%)</option>
              <option value="flat524">현행 단일세율 (5.24%)</option>
            </select>
          </div>
        </div>

        {/* 교직원공제회 분할급여 변동금리 빠른 전환 바 (정책 DB · 7번 탭 동기화) */}
        <div className="bg-blue-50/50 border border-blue-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-blue-900">
            교직원공제회 분할급여 변동금리 (DB 기준 연 {dbKtcRatePct.toFixed(2)}%):{' '}
            <span className="text-blue-700 tabular-nums">
              적용 연 {spouseKtcRatePct.toFixed(2)}%
              {!isCustomSpouseKtcRate ? ' (자동 연동)' : ' (수동 테스트)'}
            </span>
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {[4.0, 4.5, 5.0, 5.5].map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => handleChangeSpouseKtcRate(rate)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer tabular-nums ${
                  Math.abs(spouseKtcRatePct - rate) < 0.01
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-600 border-slate-300 hover:bg-blue-50'
                }`}
              >
                {rate.toFixed(1)}%
              </button>
            ))}
            {isCustomSpouseKtcRate && (
              <button
                type="button"
                onClick={() => setSpouseKtcRateOverride(null)}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold transition cursor-pointer"
              >
                DB 기준 복원
              </button>
            )}
          </div>
        </div>

        {/* 표 1: 배우자 은퇴시점별(3대 시나리오) 부부 합산 월 연금 비교표 */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700">
            <span>
              ① 배우자 은퇴시점별 부부 합산 월 연금 비교 (클릭 시 은퇴시점 선택 전환)
            </span>
            <span className="text-[11px] font-semibold text-rose-700">
              적용 운용형태:{' '}
              {spouseReinvestMode === 'modeB2'
                ? '모드 B-2 (분할+퇴직수당 통합 재투자)'
                : spouseReinvestMode === 'modeB1'
                ? '모드 B-1 (분할급여 단독 재투자)'
                : '모드 A (즉시 생활비 소비)'}
            </span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="py-3 px-3.5 whitespace-nowrap">
                    배우자 은퇴시점 (만 나이)
                  </th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">
                    내 3층 연금
                    <span className="block text-[10px] font-normal text-slate-400">
                      만 65세 현재가치
                    </span>
                  </th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">
                    배우자 황금기
                    <span className="block text-[10px] font-normal text-slate-400">
                      만 62세 – 분할종료
                    </span>
                  </th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">
                    부부 합산 (황금기)
                    <span className="block text-[10px] font-normal text-slate-400">
                      만 65세 – 분할종료
                    </span>
                  </th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">
                    배우자 초고령기
                    <span className="block text-[10px] font-normal text-slate-400">
                      분할종료 후 – 종신
                    </span>
                  </th>
                  <th className="py-3 px-3.5 text-right whitespace-nowrap">
                    부부 합산 (초고령기)
                    <span className="block text-[10px] font-normal text-slate-400">
                      분할종료 후 – 종신
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {spouseScenarioList.map((sim) => {
                  const isSelected = sim.meta.key === spouseScenarioKey;
                  const couplePhase2 =
                    pensionSim.totalMonthlyReal + sim.phase2MonthlyNetKrw;
                  const couplePhase2Nominal2044 =
                    pensionSim.totalMonthlyNominal +
                    calcSpousePhase2Nominal2044(sim, spouseReinvestMode);
                  const couplePhase3 =
                    pensionSim.totalMonthlyReal + sim.phase3MonthlyNetKrw;

                  return (
                    <tr
                      key={sim.meta.key}
                      onClick={() => setSpouseScenarioKey(sim.meta.key)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? 'bg-rose-50/70 font-semibold'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3.5 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            {sim.meta.badge} {formatYmDot(sim.meta.retireYm)}
                          </span>
                          {isSelected && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-600 text-white font-bold">
                              선택됨
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {sim.meta.retireAgeLabel} 퇴직 · 분할종료{' '}
                          <strong className="text-amber-800">
                            {sim.meta.installmentEndAgeLabel}
                          </strong>
                        </div>
                      </td>

                      <td className="py-3.5 px-3.5 text-right font-semibold text-blue-800 tabular-nums whitespace-nowrap">
                        월 {pensionSim.totalMonthlyReal.toLocaleString()}원
                      </td>

                      <td className="py-3.5 px-3.5 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-rose-800">
                          월 {sim.phase2MonthlyNetKrw.toLocaleString()}원
                        </div>
                        <div className="text-[10px] text-slate-500">
                          사학 {Math.round(sim.tpsMonthlyNetKrw / 10000)}만 +
                          분할{' '}
                          {Math.round(
                            sim.ktcActualSchedule.installmentMonthlyNetKrw /
                              10000
                          )}
                          만
                        </div>
                      </td>

                      <td className="py-3.5 px-3.5 text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-emerald-800 text-sm md:text-base">
                          월 {couplePhase2.toLocaleString()}원
                        </div>
                        <div className="text-[10px] text-slate-500">
                          2044 명목 약{' '}
                          {Math.round(
                            couplePhase2Nominal2044 / 10000
                          ).toLocaleString()}
                          만
                        </div>
                      </td>

                      <td className="py-3.5 px-3.5 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        월 {sim.phase3MonthlyNetKrw.toLocaleString()}원
                      </td>

                      <td className="py-3.5 px-3.5 text-right font-bold text-indigo-800 text-sm md:text-base tabular-nums whitespace-nowrap">
                        월 {couplePhase3.toLocaleString()}원
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* 표 2: 선택 은퇴시점의 공백기 운용형태별(모드 A / B-1 / B-2) 부부 합산 비교표 */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700">
            <span>
              ② {activeSpouseSim.meta.badge} ({formatYmDot(activeSpouseSim.meta.retireYm)} 퇴직) 기준 공백기 운용형태별 부부 합산 비교 (클릭 시 모드 전환)
            </span>
            <span className="text-[11px] font-semibold text-slate-500">
              퇴직 당월 비과세 일시불: {formatEokMan(activeSpouseSim.retireDayLumpSumKrw)} · 공백기 {activeSpouseSim.meta.gapMonths}개월
            </span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">
                    공백기 운용형태
                  </th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    만 62세 완성 목돈
                    <span className="block text-[10px] font-normal text-slate-400">
                      연 {spouseReinvestReturnPct.toFixed(1)}% · 연 5% 인출
                    </span>
                  </th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    배우자 황금기
                  </th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    부부 합산 (황금기)
                  </th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    배우자 초고령기
                  </th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                    부부 합산 (초고령기)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {spouseModeComparisons.map((row) => {
                  const isSelected = row.key === spouseReinvestMode;
                  return (
                    <tr
                      key={row.key}
                      onClick={() => setSpouseReinvestMode(row.key)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? 'bg-emerald-50/75 font-semibold'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">
                            {row.label}
                          </span>
                          {isSelected && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-600 text-white font-bold">
                              선택됨
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {row.desc}
                        </div>
                      </td>

                      <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                        {row.reinvestCorpus > 0 ? (
                          <>
                            <div className="font-bold text-indigo-800">
                              {formatEokMan(row.reinvestCorpus)}
                            </div>
                            <div className="text-[10px] font-semibold text-emerald-700">
                              (+월 {row.reinvestDraw.toLocaleString()}원)
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400 text-xs">
                            미적립 (즉시소비)
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3.5 text-right font-semibold text-rose-800 tabular-nums whitespace-nowrap">
                        월 {row.sim.phase2MonthlyNetKrw.toLocaleString()}원
                      </td>

                      <td className="py-3 px-3.5 text-right font-bold text-emerald-800 text-sm md:text-base tabular-nums whitespace-nowrap">
                        월 {row.couplePhase2Real.toLocaleString()}원
                      </td>

                      <td className="py-3 px-3.5 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                        월 {row.sim.phase3MonthlyNetKrw.toLocaleString()}원
                      </td>

                      <td className="py-3 px-3.5 text-right font-bold text-indigo-800 text-sm md:text-base tabular-nums whitespace-nowrap">
                        월 {row.couplePhase3Real.toLocaleString()}원
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 5. 부부 통합 생애 현금흐름 타임라인 차트 (2029–2089) */}
      <CoupleCashflowChart
        npsMonthlyReal={pensionSim.npsMonthlyReal}
        npsDelayYears={npsDelayYears}
        dcMonthlyReal={pensionSim.dcMonthlyReal}
        dcPayoutYears={
          dcPayoutMode === 'dividend100' ? 45 : pensionSim.dcPayoutYears
        }
        personalMonthlyReal={pensionSim.personalMonthlyReal}
        activeSpouseSim={activeSpouseSim}
        spouseReinvestMode={spouseReinvestMode}
      />

      {/* 6. 은퇴 후 건보료 · 사적연금 분리과세 통합 점검 */}
      <RetirementTaxHealthPanel
        npsMonthlyReal={pensionSim.npsMonthlyReal}
        personalAnnualGross={pensionSim.personalAnnualGross}
        separateTaxLimit={separateTaxLimit}
        couplePhase2Real={coupleActivePhase2Real}
        activeSpouseSim={activeSpouseSim}
      />

      {/* 7. 전 계좌 배당금 · 이자 연간 누적 리포트 */}
      <DividendInterestReport
        dcTransactions={dcTransactions}
        personalTransactions={personalTransactions}
        emergencyTransactions={emergencyTransactions}
      />
    </div>
  );
}
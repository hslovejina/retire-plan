'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  ShieldAlert,
  Save,
  Pencil,
  Trash2,
  TrendingUp,
  X,
  SlidersHorizontal,
  ShieldCheck,
  ReceiptText,
  GraduationCap,
  CalendarClock,
  Wallet,
  CalendarPlus,
  RotateCcw,
  History,
} from 'lucide-react';
import {
  TransactionRow,
  PortfolioHoldingRow,
  PolicyRuleRow,
  IsaCycleRow,
} from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';
import { usePersistentState } from '@/lib/usePersistentState';
import { useLedgerFilter } from '@/lib/useLedgerFilter';
import {
  formatTxDate,
  getTodayDateStr,
  addYearsToDateStr,
  addDaysToDateStr,
} from '@/lib/dateUtils';
import {
  isWithdrawalTx,
  isDividendTx,
  isInterestTx,
  parseNumericInput,
  sumHoldingsEval,
  formatKoreanWon,
} from '@/lib/txUtils';
import {
  saveIsaCycleAction,
  extendIsaCycleAction,
  renewNewIsaCycleAction,
  deleteIsaCycleAction,
  saveEmergencyTxAction,
  deleteEmergencyTxAction,
} from '@/app/actions/emergencyFund';
import PortfolioSection, {
  PortfolioAccountOption,
} from '@/components/common/PortfolioSection';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';
import LedgerFilterBar from '@/components/common/LedgerFilterBar';

interface EmergencyFundTabProps {
  emergencyTransactions: TransactionRow[];
  emergencyHoldings: PortfolioHoldingRow[];
  isaCycles: IsaCycleRow[];
  policyRules: PolicyRuleRow[];
}

type AccountFilter = 'ALL' | 'ISA_MIRAE' | 'PENSION_SAVINGS_2';
type EmergencyAccountCode = 'ISA_MIRAE' | 'PENSION_SAVINGS_2';
type IsaPanelMode = 'NONE' | 'EDIT' | 'EXTEND' | 'RENEW';

const getTxYear = (tx: TransactionRow) => formatTxDate(tx.tx_date).slice(0, 4);

const EMERGENCY_ACCOUNTS: readonly PortfolioAccountOption[] = [
  {
    code: 'ISA_MIRAE',
    shortLabel: '중개형 ISA',
    filterLabel: '중개형 ISA (비과세)',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    code: 'PENSION_SAVINGS_2',
    shortLabel: '연금저축2',
    filterLabel: '연금저축2 (학자금·비상금)',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
] as const;

const ACCOUNT_META: Record<
  EmergencyAccountCode,
  { short: string; badgeClass: string }
> = {
  ISA_MIRAE: {
    short: '중개형 ISA',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  PENSION_SAVINGS_2: {
    short: '연금저축2',
    badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
  },
};

const EMERGENCY_TX_TYPE_OPTIONS = [
  {
    value: '입금(ISA납입)',
    label: '입금(ISA납입)',
    placeholder: '예: 중개형 ISA 정기 납입금',
  },
  {
    value: '입금(ISA만기전환)',
    label: '입금(ISA만기전환)',
    placeholder: '예: ISA 만기 자금 연금저축2 전환 입금 (60일 특례)',
  },
  {
    value: '입금(비공제원금)',
    label: '입금(비공제원금)',
    placeholder: '예: 연금저축2 비공제 원금(학자금·비상금) 납입',
  },
  {
    value: '출금(학자금/비상금)',
    label: '출금(학자금/비상금)',
    placeholder: '예: 자녀 대학 등록금 비과세 원금 인출',
  },
  {
    value: '출금(ISA만기전환)',
    label: '출금(ISA만기전환)',
    placeholder: '예: ISA 만기 자금 연금계좌 전환 출금',
  },
  {
    value: '배당(분배금)',
    label: '배당(분배금)',
    placeholder: '예: ETF 분배금 / 배당금 입금',
  },
  {
    value: '이자(예수금이자)',
    label: '이자(예수금이자)',
    placeholder: '예: 예수금 이용료 / 대기자금 이자',
  },
] as const;

export default function EmergencyFundTab({
  emergencyTransactions,
  emergencyHoldings,
  isaCycles,
  policyRules,
}: EmergencyFundTabProps) {
  const { showToast, confirmDelete } = useUiFeedback();
  const isaSectionRef = useRef<HTMLDivElement>(null);
  const txFormRef = useRef<HTMLDivElement>(null);

  const currentYear = new Date().getFullYear();

  // 현재 운용 중인 ISA 회차
  const activeIsaCycle: IsaCycleRow = useMemo(() => {
    const foundActive = isaCycles.find((c) => c.status === 'ACTIVE');
    if (foundActive) return foundActive;
    if (isaCycles.length > 0) return isaCycles[0];
    return {
      id: 0,
      cycle_no: 1,
      account_name: '미래에셋 중개형 ISA (1기)',
      isa_type: '일반형',
      open_date: '2025-08-10',
      maturity_date: '2028-08-10',
      status: 'ACTIVE',
      extended_count: 0,
      closed_date: null,
      transfer_to_pension_krw: 0,
      memo: '',
    };
  }, [isaCycles]);

  // DB 정책 실시간 연동
  const isaAnnualLimit = getPolicyValue(
    policyRules,
    'ISA_ANNUAL_LIMIT',
    currentYear,
    20000000
  );
  const isaTotalLimit = getPolicyValue(
    policyRules,
    'ISA_TOTAL_LIMIT',
    currentYear,
    100000000
  );
  const isaTaxFreeGeneral = getPolicyValue(
    policyRules,
    'ISA_TAX_FREE_GENERAL',
    currentYear,
    2000000
  );
  const isaTaxFreeLowIncome = getPolicyValue(
    policyRules,
    'ISA_TAX_FREE_LOW_INCOME',
    currentYear,
    4000000
  );

  // 필터 & ISA 유형
  const [accountFilter, setAccountFilter] = useState<AccountFilter>('ALL');
  const [isaTypeOverride, setIsaTypeOverride] = useState<
    'general' | 'lowIncome' | null
  >(null);
  const activeIsaTypeKey: 'general' | 'lowIncome' =
    isaTypeOverride ??
    (activeIsaCycle.isa_type === '서민형' ? 'lowIncome' : 'general');

  // 0. ISA 개설일·만기일·갱신·신규개설 관리 상태
  const [isaPanelMode, setIsaPanelMode] = useState<IsaPanelMode>('NONE');
  const [editingCycleId, setEditingCycleId] = useState<number | null>(null);
  const [isaNameInput, setIsaNameInput] = useState<string>('');
  const [isaTypeInput, setIsaTypeInput] = useState<'일반형' | '서민형'>('일반형');
  const [isaOpenDateInput, setIsaOpenDateInput] = useState<string>('');
  const [isaMaturityDateInput, setIsaMaturityDateInput] = useState<string>('');
  const [isaMemoInput, setIsaMemoInput] = useState<string>('');

  // 만기 연장(갱신) 입력 상태
  const [extendMaturityDateInput, setExtendMaturityDateInput] =
    useState<string>('');
  const [extendMemoInput, setExtendMemoInput] = useState<string>('');

  // 만기 후 신규 개설(다음 기수) 입력 상태
  const [closeDateInput, setCloseDateInput] = useState<string>('');
  const [closeTransferInput, setCloseTransferInput] =
    useState<string>('30000000');
  const [closeTargetPension, setCloseTargetPension] = useState<
    'PENSION_SAVINGS_1' | 'IRP_PERSONAL' | 'PENSION_SAVINGS_2'
  >('PENSION_SAVINGS_1');
  const [autoRecordTransferLedger, setAutoRecordTransferLedger] =
    useState<boolean>(true);
  const [closeMemoInput, setCloseMemoInput] = useState<string>('');
  const [newCycleNameInput, setNewCycleNameInput] = useState<string>('');
  const [newCycleTypeInput, setNewCycleTypeInput] = useState<'일반형' | '서민형'>(
    '일반형'
  );
  const [newCycleOpenDateInput, setNewCycleOpenDateInput] = useState<string>('');
  const [newCycleMaturityDateInput, setNewCycleMaturityDateInput] =
    useState<string>('');
  const [newCycleMemoInput, setNewCycleMemoInput] = useState<string>('');

  const [isSavingIsaCycle, setIsSavingIsaCycle] = useState<boolean>(false);

  // ISA 만기 & 학자금 인출 시뮬레이터 파라미터 (브라우저 영구 저장)
  const [isaMonthlyAddInput, setIsaMonthlyAddInput] =
    usePersistentState<string>('retire_sim_emg_isa_monthly', '500000');
  const [ps2MonthlyAddInput, setPs2MonthlyAddInput] =
    usePersistentState<string>('retire_sim_emg_ps2_monthly', '300000');
  const [expectedReturnPct, setExpectedReturnPct] =
    usePersistentState<number>('retire_sim_emg_return', 6.0);
  const [isaTransferToPensionInput, setIsaTransferToPensionInput] =
    usePersistentState<string>('retire_sim_emg_isa_transfer', '30000000');
  const [tuitionChild1Input, setTuitionChild1Input] =
    usePersistentState<string>('retire_sim_emg_tuition1', '20000000');
  const [tuitionChild2Input, setTuitionChild2Input] =
    usePersistentState<string>('retire_sim_emg_tuition2', '20000000');

  const handleResetPlanSim = () => {
    setIsaMonthlyAddInput('500000');
    setPs2MonthlyAddInput('300000');
    setExpectedReturnPct(6.0);
    setIsaTransferToPensionInput('30000000');
    setTuitionChild1Input('20000000');
    setTuitionChild2Input('20000000');
    showToast('ISA·학자금 시뮬레이터 설정을 기본값으로 복원했습니다.', 'info');
  };

  // 원장 등록/수정 상태
  const [editingTxId, setEditingTxId] = useState<number | null>(null);
  const [txAccountCode, setTxAccountCode] =
    useState<EmergencyAccountCode>('ISA_MIRAE');
  const [txDate, setTxDate] = useState<string>(() => getTodayDateStr());
  const [txType, setTxType] = useState<string>('입금(ISA납입)');
  const [txAmount, setTxAmount] = useState<string>('');
  const [txMemo, setTxMemo] = useState<string>('');
  const [isSavingTx, setIsSavingTx] = useState<boolean>(false);

  // 현재 운용 중인 ISA 날짜 계산
  const isaMaturityInfo = useMemo(() => {
    const today = new Date();
    const todayMidnight = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate()
    );

    const openStr = formatTxDate(activeIsaCycle.open_date);
    const matStr = formatTxDate(activeIsaCycle.maturity_date);
    const mandatoryEndStr = addYearsToDateStr(openStr, 3);
    const transferDeadlineStr = addDaysToDateStr(matStr, 60);

    const [my, mm, md] = matStr.split('-').map(Number);
    const maturityDate = new Date(my, (mm || 1) - 1, md || 1);
    const diffDays = Math.ceil(
      (maturityDate.getTime() - todayMidnight.getTime()) / (1000 * 60 * 60 * 24)
    );
    const monthsLeft = Math.max(
      0,
      (my - today.getFullYear()) * 12 + (mm - (today.getMonth() + 1))
    );

    const [oy, om, od] = openStr.split('-').map(Number);
    const openDateObj = new Date(oy, (om || 1) - 1, od || 1);
    const elapsedDays = Math.max(
      0,
      Math.floor(
        (todayMidnight.getTime() - openDateObj.getTime()) / (1000 * 60 * 60 * 24)
      )
    );
    const totalTermDays = Math.max(
      1,
      Math.ceil(
        (maturityDate.getTime() - openDateObj.getTime()) / (1000 * 60 * 60 * 24)
      )
    );
    const termProgressPct = Math.min(
      100,
      Math.max(0, (elapsedDays / totalTermDays) * 100)
    );

    const [m3y, m3m, m3d] = mandatoryEndStr.split('-').map(Number);
    const mandatoryEndObj = new Date(m3y, (m3m || 1) - 1, m3d || 1);
    const isMandatoryMet =
      todayMidnight.getTime() >= mandatoryEndObj.getTime();

    return {
      openStr,
      matStr,
      matYear: my,
      matMonth: mm,
      matYmLabel: `${my}년 ${mm}월`,
      mandatoryEndStr,
      transferDeadlineStr,
      diffDays,
      monthsLeft,
      isMatured: diffDays <= 0,
      isMandatoryMet,
      termProgressPct,
    };
  }, [activeIsaCycle]);

  // 1) 원장 집계 (연금저축2 ISA 만기전환 추가 세액공제분 자동 차감)
  const ledgerStats = useMemo(() => {
    let isaNetPrincipal = 0;
    let ps2NetPrincipal = 0;
    let isaCumulativeDeposited = 0;
    let isaCurrentYearDeposited = 0;
    let totalDividend = 0;
    let totalInterest = 0;
    let totalWithdrawn = 0;
    const ps2IsaTransferByYear: Record<number, number> = {};

    const activeOpenStr = isaMaturityInfo.openStr;
    const hasMultipleCycles = isaCycles.length > 1;

    for (const tx of emergencyTransactions) {
      const rawAmt = Number(tx.amount_krw) || 0;
      const absAmt = Math.abs(rawAmt);
      const txDateStr = formatTxDate(tx.tx_date);
      const txYear = Number(txDateStr.slice(0, 4));

      if (isDividendTx(tx.tx_type)) {
        totalDividend += absAmt;
      } else if (isInterestTx(tx.tx_type)) {
        totalInterest += absAmt;
      } else if (isWithdrawalTx(tx.tx_type)) {
        totalWithdrawn += absAmt;
        if (tx.account_code === 'ISA_MIRAE') {
          isaNetPrincipal -= absAmt;
        } else if (tx.account_code === 'PENSION_SAVINGS_2') {
          ps2NetPrincipal -= absAmt;
        }
      } else {
        if (tx.account_code === 'ISA_MIRAE') {
          isaNetPrincipal += absAmt;
          if (!hasMultipleCycles || txDateStr >= activeOpenStr) {
            isaCumulativeDeposited += absAmt;
          }
          if (
            txYear === currentYear &&
            (!hasMultipleCycles || txDateStr >= activeOpenStr)
          ) {
            isaCurrentYearDeposited += absAmt;
          }
        } else if (tx.account_code === 'PENSION_SAVINGS_2') {
          ps2NetPrincipal += absAmt;
          if (tx.tx_type === '입금(ISA만기전환)') {
            ps2IsaTransferByYear[txYear] =
              (ps2IsaTransferByYear[txYear] || 0) + absAmt;
          }
        }
      }
    }

    const ps2TaxCreditedLocked = Object.values(ps2IsaTransferByYear).reduce(
      (sum, yrAmt) => sum + Math.min(3000000, Math.round(yrAmt * 0.1)),
      0
    );
    const hasCurrentYearPs2IsaTransfer =
      (ps2IsaTransferByYear[currentYear] || 0) > 0;

    const safeIsaPrincipal = Math.max(0, isaNetPrincipal);
    const safePs2Principal = Math.max(0, ps2NetPrincipal);
    const ps2TaxFreePrincipal = Math.max(
      0,
      safePs2Principal - ps2TaxCreditedLocked
    );

    return {
      isaNetPrincipal: safeIsaPrincipal,
      ps2NetPrincipal: safePs2Principal,
      ps2TaxCreditedLocked,
      ps2TaxFreePrincipal,
      hasCurrentYearPs2IsaTransfer,
      totalNetPrincipal: safeIsaPrincipal + safePs2Principal,
      isaCumulativeDeposited,
      isaCurrentYearDeposited,
      isaRemainingAnnual: Math.max(0, isaAnnualLimit - isaCurrentYearDeposited),
      isaRemainingTotal: Math.max(0, isaTotalLimit - isaCumulativeDeposited),
      isaAnnualProgressPct:
        isaAnnualLimit > 0
          ? Math.min(100, (isaCurrentYearDeposited / isaAnnualLimit) * 100)
          : 0,
      isaTotalProgressPct:
        isaTotalLimit > 0
          ? Math.min(100, (isaCumulativeDeposited / isaTotalLimit) * 100)
          : 0,
      totalDividend,
      totalInterest,
      totalWithdrawn,
    };
  }, [
    emergencyTransactions,
    currentYear,
    isaAnnualLimit,
    isaTotalLimit,
    isaMaturityInfo.openStr,
    isaCycles.length,
  ]);

  // 2) 상단 요약용 평가액 합계
  const evalSummary = useMemo(() => {
    const isaEval = sumHoldingsEval(emergencyHoldings, 'ISA_MIRAE');
    const ps2Eval = sumHoldingsEval(emergencyHoldings, 'PENSION_SAVINGS_2');
    const totalEvalAll = isaEval + ps2Eval;
    const profitAllKrw = totalEvalAll - ledgerStats.totalNetPrincipal;
    const returnAllPct =
      ledgerStats.totalNetPrincipal > 0
        ? (profitAllKrw / ledgerStats.totalNetPrincipal) * 100
        : 0;

    const actualPenaltyFreeIsa = Math.min(
      ledgerStats.isaNetPrincipal,
      isaEval > 0 ? isaEval : ledgerStats.isaNetPrincipal
    );
    const actualPenaltyFreePs2 = Math.min(
      ledgerStats.ps2TaxFreePrincipal,
      ps2Eval > 0 ? ps2Eval : ledgerStats.ps2TaxFreePrincipal
    );

    return {
      isaEval,
      ps2Eval,
      totalEvalAll,
      profitAllKrw,
      returnAllPct,
      actualPenaltyFreeTotal: actualPenaltyFreeIsa + actualPenaltyFreePs2,
      actualPenaltyFreePs2,
    };
  }, [emergencyHoldings, ledgerStats]);

  const principalByAccount = useMemo(
    () => ({
      ISA_MIRAE: ledgerStats.isaNetPrincipal,
      PENSION_SAVINGS_2: ledgerStats.ps2NetPrincipal,
    }),
    [ledgerStats.isaNetPrincipal, ledgerStats.ps2NetPrincipal]
  );

  // 3) ISA 만기 정산 + 자녀 학자금 인출 시뮬레이션
  const planSim = useMemo(() => {
    const isaStart =
      evalSummary.isaEval > 0
        ? evalSummary.isaEval
        : ledgerStats.isaNetPrincipal;
    const ps2Start =
      evalSummary.ps2Eval > 0
        ? evalSummary.ps2Eval
        : ledgerStats.ps2NetPrincipal;

    const isaMonthlyAdd = Math.max(
      0,
      Math.round(parseNumericInput(isaMonthlyAddInput))
    );
    const ps2MonthlyAdd = Math.max(
      0,
      Math.round(parseNumericInput(ps2MonthlyAddInput))
    );
    const isaTransferTarget = Math.max(
      0,
      Math.round(parseNumericInput(isaTransferToPensionInput))
    );
    const tuition1 = Math.max(
      0,
      Math.round(parseNumericInput(tuitionChild1Input))
    );
    const tuition2 = Math.max(
      0,
      Math.round(parseNumericInput(tuitionChild2Input))
    );

    const monthlyRate = expectedReturnPct / 100 / 12;
    const monthsToIsaMaturity = isaMaturityInfo.monthsLeft;

    const isaProjectedAtMaturity = Math.round(
      isaStart * Math.pow(1 + monthlyRate, monthsToIsaMaturity) +
        (monthlyRate > 0
          ? isaMonthlyAdd *
            ((Math.pow(1 + monthlyRate, monthsToIsaMaturity) - 1) / monthlyRate)
          : isaMonthlyAdd * monthsToIsaMaturity)
    );
    const isaPrincipalAtMaturity =
      ledgerStats.isaNetPrincipal + isaMonthlyAdd * monthsToIsaMaturity;
    const isaProfitAtMaturity = Math.max(
      0,
      isaProjectedAtMaturity - isaPrincipalAtMaturity
    );

    const activeTaxFreeLimit =
      activeIsaTypeKey === 'lowIncome' ? isaTaxFreeLowIncome : isaTaxFreeGeneral;
    const isaTaxableProfit = Math.max(
      0,
      isaProfitAtMaturity - activeTaxFreeLimit
    );
    const isaTax = Math.round(isaTaxableProfit * 0.099);
    const normalAccountTax = Math.round(isaProfitAtMaturity * 0.154);
    const isaTaxSaved = Math.max(0, normalAccountTax - isaTax);
    const isaNetAtMaturity = isaProjectedAtMaturity - isaTax;

    const actualTransferAmount = Math.min(isaTransferTarget, isaNetAtMaturity);
    const extraTaxCreditBase = Math.min(
      3000000,
      Math.round(actualTransferAmount * 0.1)
    );
    const extraRefund132 = Math.round(extraTaxCreditBase * 0.132);
    const isaRemainingForTuition = Math.max(
      0,
      isaNetAtMaturity - actualTransferAmount
    );

    const now = new Date();
    const monthsTo2030 = Math.max(
      0,
      (2030 - now.getFullYear()) * 12 + (2 - (now.getMonth() + 1))
    );
    const ps2At2030 = Math.round(
      ps2Start * Math.pow(1 + monthlyRate, monthsTo2030) +
        (monthlyRate > 0
          ? ps2MonthlyAdd *
            ((Math.pow(1 + monthlyRate, monthsTo2030) - 1) / monthlyRate)
          : ps2MonthlyAdd * monthsTo2030)
    );
    const ps2PrincipalAt2030 =
      ledgerStats.ps2TaxFreePrincipal + ps2MonthlyAdd * monthsTo2030;

    const monthsMaturityTo2030 = Math.max(
      0,
      (2030 - isaMaturityInfo.matYear) * 12 + (2 - isaMaturityInfo.matMonth)
    );
    const isaCashAt2030 = Math.round(
      isaRemainingForTuition * Math.pow(1 + 0.03 / 12, monthsMaturityTo2030)
    );
    const totalAvailableAt2030 = ps2At2030 + isaCashAt2030;

    const drawPs2ForChild1 = Math.min(tuition1, ps2PrincipalAt2030);
    const drawIsaForChild1 = Math.min(
      Math.max(0, tuition1 - drawPs2ForChild1),
      isaCashAt2030
    );
    const ps2AfterChild1 = Math.max(0, ps2At2030 - drawPs2ForChild1);
    const ps2PrincipalAfterChild1 = Math.max(
      0,
      ps2PrincipalAt2030 - drawPs2ForChild1
    );
    const isaAfterChild1 = Math.max(0, isaCashAt2030 - drawIsaForChild1);

    const ps2At2033 = Math.round(
      ps2AfterChild1 * Math.pow(1 + monthlyRate, 36) +
        (monthlyRate > 0
          ? ps2MonthlyAdd * ((Math.pow(1 + monthlyRate, 36) - 1) / monthlyRate)
          : ps2MonthlyAdd * 36)
    );
    const ps2PrincipalAt2033 = ps2PrincipalAfterChild1 + ps2MonthlyAdd * 36;
    const isaCashAt2033 = Math.round(
      isaAfterChild1 * Math.pow(1 + 0.03 / 12, 36)
    );

    const drawPs2ForChild2 = Math.min(tuition2, ps2PrincipalAt2033);
    const drawIsaForChild2 = Math.min(
      Math.max(0, tuition2 - drawPs2ForChild2),
      isaCashAt2033
    );
    const remainingPs2After2033 = Math.max(0, ps2At2033 - drawPs2ForChild2);

    const months2033To2044 = (2044 - 2033) * 12 + 6;
    const ps2ProjectedAt2044 = Math.round(
      remainingPs2After2033 * Math.pow(1 + monthlyRate, months2033To2044)
    );

    const totalTuitionNeed = tuition1 + tuition2;
    const totalCoveredByTaxFree =
      drawPs2ForChild1 +
      drawIsaForChild1 +
      drawPs2ForChild2 +
      drawIsaForChild2;

    return {
      activeTaxFreeLimit,
      isaProfitAtMaturity,
      isaTax,
      isaTaxSaved,
      isaNetAtMaturity,
      actualTransferAmount,
      extraTaxCreditBase,
      extraRefund132,
      isaRemainingForTuition,
      totalAvailableAt2030,
      drawPs2ForChild1,
      drawIsaForChild1,
      ps2At2033,
      isaCashAt2033,
      drawPs2ForChild2,
      drawIsaForChild2,
      ps2ProjectedAt2044,
      shortfall: Math.max(0, totalTuitionNeed - totalCoveredByTaxFree),
    };
  }, [
    evalSummary.isaEval,
    evalSummary.ps2Eval,
    ledgerStats.isaNetPrincipal,
    ledgerStats.ps2NetPrincipal,
    ledgerStats.ps2TaxFreePrincipal,
    isaMonthlyAddInput,
    ps2MonthlyAddInput,
    expectedReturnPct,
    isaTransferToPensionInput,
    tuitionChild1Input,
    tuitionChild2Input,
    isaMaturityInfo.monthsLeft,
    isaMaturityInfo.matYear,
    isaMaturityInfo.matMonth,
    activeIsaTypeKey,
    isaTaxFreeGeneral,
    isaTaxFreeLowIncome,
  ]);

  // 계좌 필터 + 공용 연도 필터 훅
  const accountFilteredTransactions = useMemo(() => {
    if (accountFilter === 'ALL') return emergencyTransactions;
    return emergencyTransactions.filter(
      (tx) => tx.account_code === accountFilter
    );
  }, [emergencyTransactions, accountFilter]);

  const {
    availableYears: availableTxYears,
    effectiveYear: effectiveTxYear,
    yearFilteredItems: filteredTransactions,
    displayedItems: displayedTransactions,
    showRecentOnly: showRecentTxOnly,
    setShowRecentOnly: setShowRecentTxOnly,
    handleYearChange: handleTxYearChange,
  } = useLedgerFilter(accountFilteredTransactions, getTxYear);

  const filteredLedgerSummary = useMemo(() => {
    let deposited = 0;
    let withdrawn = 0;
    let dividend = 0;
    let interest = 0;
    for (const tx of filteredTransactions) {
      const absAmt = Math.abs(Number(tx.amount_krw) || 0);
      if (isDividendTx(tx.tx_type)) dividend += absAmt;
      else if (isInterestTx(tx.tx_type)) interest += absAmt;
      else if (isWithdrawalTx(tx.tx_type)) withdrawn += absAmt;
      else deposited += absAmt;
    }
    const netPrincipal = Math.max(0, deposited - withdrawn);
    return {
      netPrincipal,
      withdrawn,
      dividend,
      interest,
      netTotal: deposited - withdrawn + dividend + interest,
    };
  }, [filteredTransactions]);

  // 핸들러: ISA 생애주기 관리
  const openEditCyclePanel = (cycle: IsaCycleRow) => {
    setIsaPanelMode('EDIT');
    setEditingCycleId(cycle.id > 0 ? cycle.id : null);
    setIsaNameInput(cycle.account_name);
    setIsaTypeInput(cycle.isa_type === '서민형' ? '서민형' : '일반형');
    setIsaOpenDateInput(formatTxDate(cycle.open_date));
    setIsaMaturityDateInput(formatTxDate(cycle.maturity_date));
    setIsaMemoInput(cycle.memo || '');
    isaSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  };

  const openExtendPanel = () => {
    setIsaPanelMode('EXTEND');
    setExtendMaturityDateInput(addYearsToDateStr(isaMaturityInfo.matStr, 1));
    setExtendMemoInput('');
  };

  const openRenewNewPanel = () => {
    const nextNo = (activeIsaCycle.cycle_no || 1) + 1;
    const defaultClose = isaMaturityInfo.isMatured
      ? getTodayDateStr()
      : isaMaturityInfo.matStr;
    const defaultNewOpen = addDaysToDateStr(defaultClose, 1);
    setIsaPanelMode('RENEW');
    setCloseDateInput(defaultClose);
    setCloseTransferInput(
      String(Math.min(30000000, evalSummary.isaEval || 30000000))
    );
    setCloseTargetPension('PENSION_SAVINGS_1');
    setAutoRecordTransferLedger(true);
    setCloseMemoInput('');
    setNewCycleNameInput(`미래에셋 중개형 ISA (${nextNo}기)`);
    setNewCycleTypeInput(
      activeIsaCycle.isa_type === '서민형' ? '서민형' : '일반형'
    );
    setNewCycleOpenDateInput(defaultNewOpen);
    setNewCycleMaturityDateInput(addYearsToDateStr(defaultNewOpen, 3));
    setNewCycleMemoInput('');
  };

  const closeIsaPanel = () => {
    setIsaPanelMode('NONE');
    setEditingCycleId(null);
  };

  const handleSaveIsaCycle = async () => {
    if (isSavingIsaCycle) return;
    setIsSavingIsaCycle(true);
    try {
      const targetRow = isaCycles.find((c) => c.id === editingCycleId);
      const res = await saveIsaCycleAction({
        id: editingCycleId ?? undefined,
        accountName: isaNameInput,
        isaType: isaTypeInput,
        openDate: isaOpenDateInput,
        maturityDate: isaMaturityDateInput,
        closedDate: targetRow?.closed_date ?? null,
        transferToPensionKrw: Number(targetRow?.transfer_to_pension_krw || 0),
        memo: isaMemoInput,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) {
        setIsaTypeOverride(null);
        closeIsaPanel();
      }
    } catch {
      showToast('ISA 정보 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingIsaCycle(false);
    }
  };

  const handleExtendIsa = async () => {
    if (isSavingIsaCycle || activeIsaCycle.id <= 0) return;
    setIsSavingIsaCycle(true);
    try {
      const res = await extendIsaCycleAction({
        id: activeIsaCycle.id,
        newMaturityDate: extendMaturityDateInput,
        memo: extendMemoInput,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) closeIsaPanel();
    } catch {
      showToast('만기 연장 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingIsaCycle(false);
    }
  };

  const handleRenewNewIsa = async () => {
    if (isSavingIsaCycle || activeIsaCycle.id <= 0) return;
    setIsSavingIsaCycle(true);
    try {
      const res = await renewNewIsaCycleAction({
        prevCycleId: activeIsaCycle.id,
        closedDate: closeDateInput,
        transferToPensionKrw: parseNumericInput(closeTransferInput),
        targetPensionAccount: closeTargetPension,
        autoRecordLedger: autoRecordTransferLedger,
        closeMemo: closeMemoInput,
        newAccountName: newCycleNameInput,
        newIsaType: newCycleTypeInput,
        newOpenDate: newCycleOpenDateInput,
        newMaturityDate: newCycleMaturityDateInput,
        newMemo: newCycleMemoInput,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) {
        setIsaTypeOverride(null);
        closeIsaPanel();
      }
    } catch {
      showToast('만기 후 신규 개설 처리 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingIsaCycle(false);
    }
  };

  const handleDeleteIsaCycle = async (cycle: IsaCycleRow) => {
    if (isSavingIsaCycle) return;
    const confirmed = await confirmDelete({
      title: 'ISA 회차 이력을 삭제할까요?',
      description: `${cycle.cycle_no}기 (${cycle.account_name} · ${formatTxDate(
        cycle.open_date
      )} ~ ${formatTxDate(cycle.maturity_date)}) 이력을 DB에서 영구 삭제합니다.`,
      confirmLabel: '이력 삭제',
    });
    if (!confirmed) return;

    setIsSavingIsaCycle(true);
    try {
      const res = await deleteIsaCycleAction(cycle.id);
      showToast(res.message, res.success ? 'success' : 'error');
      if (editingCycleId === cycle.id) closeIsaPanel();
    } catch {
      showToast('ISA 회차 이력 삭제 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingIsaCycle(false);
    }
  };

  const handleSelectFilter = (next: string) => {
    const typed = next as AccountFilter;
    setAccountFilter(typed);
    if (typed !== 'ALL' && editingTxId === null) {
      setTxAccountCode(typed);
      setTxType(typed === 'ISA_MIRAE' ? '입금(ISA납입)' : '입금(비공제원금)');
    }
  };

  // 핸들러: 원장 거래
  const resetTxForm = () => {
    const nextAcct: EmergencyAccountCode =
      accountFilter === 'ALL' ? 'ISA_MIRAE' : accountFilter;
    setEditingTxId(null);
    setTxAccountCode(nextAcct);
    setTxDate(getTodayDateStr());
    setTxType(nextAcct === 'ISA_MIRAE' ? '입금(ISA납입)' : '입금(비공제원금)');
    setTxAmount('');
    setTxMemo('');
  };

  const handleEditTx = (tx: TransactionRow) => {
    const acctCode: EmergencyAccountCode =
      tx.account_code === 'PENSION_SAVINGS_2'
        ? 'PENSION_SAVINGS_2'
        : 'ISA_MIRAE';
    setEditingTxId(tx.id);
    setTxAccountCode(acctCode);
    setTxDate(formatTxDate(tx.tx_date));
    const matched = EMERGENCY_TX_TYPE_OPTIONS.find(
      (opt) => opt.value === tx.tx_type
    );
    setTxType(
      matched
        ? matched.value
        : acctCode === 'ISA_MIRAE'
        ? '입금(ISA납입)'
        : '입금(비공제원금)'
    );
    setTxAmount(String(Math.abs(Number(tx.amount_krw) || 0)));
    setTxMemo(tx.memo || '');
    txFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSaveTx = async () => {
    const amt = Math.round(Math.abs(parseNumericInput(txAmount)));
    if (amt <= 0 || isSavingTx) return;
    setIsSavingTx(true);
    try {
      const res = await saveEmergencyTxAction({
        id: editingTxId ?? undefined,
        accountCode: txAccountCode,
        txDate,
        txType,
        amountKrw: amt,
        memo: txMemo,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) resetTxForm();
    } catch {
      showToast('원장 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingTx(false);
    }
  };

  const handleDeleteTx = async (tx: TransactionRow) => {
    if (isSavingTx) return;
    const acctCode: EmergencyAccountCode =
      tx.account_code === 'PENSION_SAVINGS_2'
        ? 'PENSION_SAVINGS_2'
        : 'ISA_MIRAE';
    const absAmt = Math.abs(Number(tx.amount_krw) || 0).toLocaleString();

    const confirmed = await confirmDelete({
      title: '비상금·학자금 원장 내역을 삭제할까요?',
      description: `${formatTxDate(tx.tx_date)} · ${ACCOUNT_META[acctCode].short} · ${tx.tx_type} (${absAmt}원) 내역을 DB에서 영구 삭제합니다.`,
      confirmLabel: '원장 삭제',
    });
    if (!confirmed) return;

    setIsSavingTx(true);
    try {
      const res = await deleteEmergencyTxAction(tx.id);
      showToast(res.message, res.success ? 'success' : 'error');
      if (editingTxId === tx.id) resetTxForm();
    } catch {
      showToast('원장 삭제 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingTx(false);
    }
  };

  const isSelectedWithdraw = isWithdrawalTx(txType);
  const isSelectedDividend = isDividendTx(txType);
  const isSelectedInterest = isInterestTx(txType);
  const selectedTxMeta = EMERGENCY_TX_TYPE_OPTIONS.find(
    (opt) => opt.value === txType
  );

  // ISA 만기전환 원장 자동 기입 미리보기 및 한글 금액 프리뷰
  const closeTransferAmt = Math.round(parseNumericInput(closeTransferInput));
  const closeTransferCreditBase = Math.min(
    3000000,
    Math.round(closeTransferAmt * 0.1)
  );
  const closeTransferTargetLabel =
    closeTargetPension === 'IRP_PERSONAL'
      ? '4번 개인형 IRP'
      : closeTargetPension === 'PENSION_SAVINGS_2'
      ? '5번 연금저축2'
      : '4번 연금저축1';

  const closeTransferKoreanWon = formatKoreanWon(closeTransferInput);
  const isaMonthlyKoreanWon = formatKoreanWon(isaMonthlyAddInput);
  const ps2MonthlyKoreanWon = formatKoreanWon(ps2MonthlyAddInput);
  const simIsaTransferKoreanWon = formatKoreanWon(isaTransferToPensionInput);
  const tuition1KoreanWon = formatKoreanWon(tuitionChild1Input);
  const tuition2KoreanWon = formatKoreanWon(tuitionChild2Input);
  const txAmountKoreanWon = formatKoreanWon(txAmount);

  return (
    <div className="space-y-6">
      {/* 상단 비상금 · 학자금 요약 + ISA 납입한도 트래커 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-amber-700 text-xs font-bold">
              <ShieldAlert className="w-4 h-4" />
              <span>5. 비상금 · 자녀 학자금 관리 (미래에셋 중개형 ISA · 연금저축2)</span>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
              {activeIsaCycle.cycle_no}기 ISA 만기({isaMaturityInfo.matStr}):{' '}
              {isaMaturityInfo.isMatured
                ? '만기 도래'
                : `D-${isaMaturityInfo.diffDays}일`}
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-900">
            중개형 ISA 만기·갱신 관리 · 연금저축2 비공제 원금 학자금 인출
          </h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            중개형 ISA의 개설일·만기일·갱신(연장)·만기 후 신규개설 회차와 연금저축2 비공제 원금을 통합 관리해 자녀 대학 학자금과 비상금을 세금 없이 조달합니다.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              ① 통합 순수 잔여 원금
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
              {ledgerStats.totalNetPrincipal.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              ISA {ledgerStats.isaNetPrincipal.toLocaleString()} + 연금2{' '}
              {ledgerStats.ps2NetPrincipal.toLocaleString()}
            </div>
          </div>

          <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-blue-700">
              ② 현재 총 평가금액 (실시간)
            </div>
            <div className="text-lg font-bold text-blue-900 mt-1 tabular-nums">
              {evalSummary.totalEvalAll.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              ISA {evalSummary.isaEval.toLocaleString()} + 연금2{' '}
              {evalSummary.ps2Eval.toLocaleString()}
            </div>
          </div>

          <div
            className={`border rounded-xl p-4 ${
              evalSummary.totalEvalAll === 0
                ? 'bg-slate-50 border-slate-200/80'
                : evalSummary.profitAllKrw >= 0
                ? 'bg-emerald-50/70 border-emerald-200/80'
                : 'bg-rose-50/70 border-rose-200/80'
            }`}
          >
            <div className="flex items-center gap-1 text-xs font-medium text-slate-600">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>③ 잔여원금 대비 수익률 (손익)</span>
            </div>
            {evalSummary.totalEvalAll > 0 &&
            ledgerStats.totalNetPrincipal > 0 ? (
              <>
                <div
                  className={`text-lg font-bold mt-1 tabular-nums ${
                    evalSummary.profitAllKrw >= 0
                      ? 'text-emerald-800'
                      : 'text-rose-700'
                  }`}
                >
                  {evalSummary.returnAllPct >= 0 ? '+' : ''}
                  {evalSummary.returnAllPct.toFixed(2)}%
                </div>
                <div
                  className={`text-xs font-semibold mt-1 tabular-nums ${
                    evalSummary.profitAllKrw >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                  }`}
                >
                  {evalSummary.profitAllKrw >= 0 ? '+' : ''}
                  {evalSummary.profitAllKrw.toLocaleString()}원
                </div>
              </>
            ) : (
              <>
                <div className="text-lg font-bold text-slate-500 mt-1">-</div>
                <div className="text-xs text-slate-500 mt-1">
                  원장·보유 종목 등록 시 산출
                </div>
              </>
            )}
          </div>

          <div className="bg-teal-50/70 border border-teal-200/80 rounded-xl p-4">
            <div className="flex items-center gap-1 text-xs font-medium text-teal-800">
              <Wallet className="w-3.5 h-3.5 text-teal-600" />
              <span>④ 즉시 비과세 인출 가능 한도</span>
            </div>
            <div className="text-lg font-bold text-teal-900 mt-1 tabular-nums">
              {evalSummary.actualPenaltyFreeTotal.toLocaleString()}원
            </div>
            <div className="text-[11px] text-teal-800/80 font-semibold mt-1 tabular-nums">
              세금·페널티 0원 원금 범위 (연금2{' '}
              {evalSummary.actualPenaltyFreePs2.toLocaleString()}원
              {ledgerStats.ps2TaxCreditedLocked > 0
                ? ` · ISA공제분 ${ledgerStats.ps2TaxCreditedLocked.toLocaleString()}원 제외`
                : ''}
              )
            </div>
            {ledgerStats.hasCurrentYearPs2IsaTransfer && (
              <div className="text-[10px] text-amber-800 font-semibold mt-1">
                ※ 올해 연금2 ISA 전환분은 내년 7월 이후 인출 권장
              </div>
            )}
          </div>
        </div>

        {/* 중개형 ISA 연간/누적 납입한도 트래커 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <CalendarClock className="w-4 h-4 text-amber-600" />
              <span>
                중개형 ISA({activeIsaCycle.cycle_no}기) {currentYear}년 납입 한도 (
                {ledgerStats.isaCurrentYearDeposited.toLocaleString()}원 /{' '}
                {isaAnnualLimit.toLocaleString()}원 ·{' '}
                {ledgerStats.isaAnnualProgressPct.toFixed(1)}%)
              </span>
            </div>

            <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200 text-[11px]">
              <button
                type="button"
                onClick={() => setIsaTypeOverride('general')}
                className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                  activeIsaTypeKey === 'general'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                일반형 (비과세 {(isaTaxFreeGeneral / 10000).toLocaleString()}만)
              </button>
              <button
                type="button"
                onClick={() => setIsaTypeOverride('lowIncome')}
                className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                  activeIsaTypeKey === 'lowIncome'
                    ? 'bg-amber-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                서민형 (비과세 {(isaTaxFreeLowIncome / 10000).toLocaleString()}만)
              </button>
            </div>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{ width: `${ledgerStats.isaAnnualProgressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
            <span>
              {activeIsaCycle.cycle_no}기 누적 납입:{' '}
              <strong>
                {ledgerStats.isaCumulativeDeposited.toLocaleString()}원
              </strong>{' '}
              / {(isaTotalLimit / 100000000).toFixed(0)}억 원 (
              {ledgerStats.isaTotalProgressPct.toFixed(1)}%) · 올해 잔여:{' '}
              <strong>
                {ledgerStats.isaRemainingAnnual.toLocaleString()}원
              </strong>
            </span>
            <span className="font-semibold text-amber-800">
              개설 {isaMaturityInfo.openStr} → 만기 {isaMaturityInfo.matStr} (약{' '}
              {isaMaturityInfo.monthsLeft}개월 남음)
            </span>
          </div>
        </div>
      </div>

      {/* 섹션 0: 중개형 ISA 계좌 생애주기 관리 */}
      <div
        ref={isaSectionRef}
        className="bg-white border-2 border-amber-300 rounded-2xl p-5 md:p-6 shadow-xs space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-amber-700">
              <CalendarClock className="w-4 h-4" />
              <span>
                중개형 ISA 계좌 생애주기 관리 (개설일 · 만기일 · 연장/갱신 · 3년 만기 신규개설)
              </span>
              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                현재 {activeIsaCycle.cycle_no}기 운용 중
              </span>
              {activeIsaCycle.extended_count > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[11px] font-bold">
                  만기 연장 {activeIsaCycle.extended_count}회
                </span>
              )}
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              {activeIsaCycle.account_name} ({activeIsaCycle.isa_type})
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEditCyclePanel(activeIsaCycle)}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                isaPanelMode === 'EDIT'
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white hover:bg-amber-50 text-slate-800 border-slate-300'
              }`}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>개설·만기 수정</span>
            </button>

            <button
              type="button"
              onClick={openExtendPanel}
              disabled={activeIsaCycle.id <= 0}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${
                isaPanelMode === 'EXTEND'
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-200'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>만기 연장(갱신)</span>
            </button>

            <button
              type="button"
              onClick={openRenewNewPanel}
              disabled={activeIsaCycle.id <= 0}
              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer disabled:opacity-50 ${
                isaPanelMode === 'RENEW'
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
              }`}
            >
              <CalendarPlus className="w-3.5 h-3.5" />
              <span>만기 후 신규 개설</span>
            </button>
          </div>
        </div>

        {/* 현재 ISA 기수 핵심 일정 카드 4개 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">계좌 개설일</div>
            <div className="text-base font-bold font-mono text-slate-900 mt-1">
              {isaMaturityInfo.openStr}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              유형: {activeIsaCycle.isa_type}
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-semibold text-slate-500">
              3년 의무가입 충족일
            </div>
            <div className="text-base font-bold font-mono text-slate-900 mt-1">
              {isaMaturityInfo.mandatoryEndStr}
            </div>
            <div
              className={`text-[11px] font-bold mt-0.5 ${
                isaMaturityInfo.isMandatoryMet
                  ? 'text-emerald-700'
                  : 'text-amber-700'
              }`}
            >
              {isaMaturityInfo.isMandatoryMet
                ? '비과세 3년 요건 충족 완료'
                : '3년 경과 후 비과세 혜택 확정'}
            </div>
          </div>

          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3.5">
            <div className="text-[11px] font-semibold text-amber-800">
              설정된 만기일
            </div>
            <div className="text-base font-bold font-mono text-amber-900 mt-1">
              {isaMaturityInfo.matStr}
            </div>
            <div className="text-[11px] font-bold text-amber-700 mt-0.5 tabular-nums">
              {isaMaturityInfo.isMatured
                ? '만기 경과 (연장 또는 해지·신규개설 필요)'
                : `만기까지 D-${isaMaturityInfo.diffDays}일 (약 ${isaMaturityInfo.monthsLeft}개월)`}
            </div>
          </div>

          <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5">
            <div className="text-[11px] font-semibold text-indigo-700">
              만기 후 연금전환 기한 (60일)
            </div>
            <div className="text-base font-bold font-mono text-indigo-900 mt-1">
              ~ {isaMaturityInfo.transferDeadlineStr}
            </div>
            <div className="text-[11px] text-indigo-700/90 mt-0.5">
              기한 내 전환 시 추가 세액공제 10% (최대 300만)
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] font-semibold text-slate-600 tabular-nums">
            <span>개설일 {isaMaturityInfo.openStr}</span>
            <span className="text-amber-800">
              가입 기간 진행률 {isaMaturityInfo.termProgressPct.toFixed(1)}%
            </span>
            <span>만기일 {isaMaturityInfo.matStr}</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-amber-500 transition-all duration-300"
              style={{ width: `${isaMaturityInfo.termProgressPct}%` }}
            />
          </div>
        </div>

        {/* [패널 A] 개설일 · 만기일 수정 */}
        {isaPanelMode === 'EDIT' && (
          <div className="bg-amber-50/60 border-2 border-amber-400 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-900">
                중개형 ISA 개설일 · 만기일 · 유형 정보 수정
              </span>
              <button
                type="button"
                onClick={() =>
                  setIsaMaturityDateInput(
                    addYearsToDateStr(isaOpenDateInput, 3)
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 cursor-pointer"
              >
                개설일 기준 +3년 만기 자동 입력
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  계좌 명칭
                </label>
                <input
                  type="text"
                  value={isaNameInput}
                  onChange={(e) => setIsaNameInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-900"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  가입 유형
                </label>
                <select
                  value={isaTypeInput}
                  onChange={(e) =>
                    setIsaTypeInput(e.target.value as '일반형' | '서민형')
                  }
                  className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800"
                >
                  <option value="일반형">일반형 (200만 비과세)</option>
                  <option value="서민형">서민형 (400만 비과세)</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  개설일
                </label>
                <input
                  type="date"
                  value={isaOpenDateInput}
                  onChange={(e) => setIsaOpenDateInput(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  만기일
                </label>
                <input
                  type="date"
                  value={isaMaturityDateInput}
                  onChange={(e) => setIsaMaturityDateInput(e.target.value)}
                  className="w-full h-10 px-2.5 rounded-xl bg-white border-2 border-amber-400 text-xs font-mono font-bold text-amber-900"
                />
              </div>

              <div className="md:col-span-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveIsaCycle}
                  disabled={isSavingIsaCycle}
                  className="flex-1 h-10 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingIsaCycle ? '저장 중...' : '정보 저장'}</span>
                </button>
                <button
                  type="button"
                  onClick={closeIsaPanel}
                  disabled={isSavingIsaCycle}
                  className="h-10 px-3 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>취소</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                메모 (선택)
              </label>
              <input
                type="text"
                value={isaMemoInput}
                onChange={(e) => setIsaMemoInput(e.target.value)}
                placeholder="예: 미래에셋 중개형 ISA 최초 개설"
                className="w-full h-9 px-3 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
              />
            </div>
          </div>
        )}

        {/* [패널 B] 만기 연장(갱신) */}
        {isaPanelMode === 'EXTEND' && (
          <div className="bg-blue-50/60 border-2 border-blue-400 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-blue-900">
                  현재 {activeIsaCycle.cycle_no}기 ISA 만기 연장(갱신) — 기존 계좌 유지 · 만기일만 연장
                </span>
                <p className="text-[11px] text-blue-800/80 mt-0.5">
                  기존 만기일({isaMaturityInfo.matStr})을 뒤로 미뤄 과세이연과 비과세 운용을 계속 이어갑니다.
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {[1, 3, 5].map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() =>
                      setExtendMaturityDateInput(
                        addYearsToDateStr(isaMaturityInfo.matStr, yr)
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-white hover:bg-blue-100 border border-blue-300 text-[11px] font-bold text-blue-800 cursor-pointer"
                  >
                    +{yr}년 연장
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  연장 후 새 만기일
                </label>
                <input
                  type="date"
                  value={extendMaturityDateInput}
                  onChange={(e) => setExtendMaturityDateInput(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl bg-white border-2 border-blue-400 text-xs font-mono font-bold text-blue-900"
                />
              </div>

              <div className="md:col-span-5">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  연장 사유 / 메모 (선택)
                </label>
                <input
                  type="text"
                  value={extendMemoInput}
                  onChange={(e) => setExtendMemoInput(e.target.value)}
                  placeholder="예: 시장 상황 고려해 1년 만기 연장 신청"
                  className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
                />
              </div>

              <div className="md:col-span-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleExtendIsa}
                  disabled={isSavingIsaCycle}
                  className="flex-1 h-10 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingIsaCycle ? '처리 중...' : '만기 연장 저장'}</span>
                </button>
                <button
                  type="button"
                  onClick={closeIsaPanel}
                  disabled={isSavingIsaCycle}
                  className="h-10 px-3 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>취소</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* [패널 C] 만기 해지 후 신규 개설 */}
        {isaPanelMode === 'RENEW' && (
          <div className="bg-emerald-50/60 border-2 border-emerald-400 rounded-xl p-4 space-y-4">
            <div>
              <span className="text-xs font-bold text-emerald-900">
                {activeIsaCycle.cycle_no}기 만기 해지 마감 →{' '}
                {(activeIsaCycle.cycle_no || 1) + 1}기 ISA 신규 개설 (3년 비과세 한도 초기화)
              </span>
              <p className="text-[11px] text-emerald-800/80 mt-0.5">
                기존 {activeIsaCycle.cycle_no}기는 이력으로 보관하고, 새 개설일 기준으로 누적 납입한도(1억 원)와 비과세 한도가 초기화된 다음 기수를 시작합니다.
              </p>
            </div>

            <div className="bg-white/90 border border-emerald-200 rounded-xl p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-bold text-slate-700">
                  ① 기존 {activeIsaCycle.cycle_no}기 만기 해지 정산 & 원장 자동 연동
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-800 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoRecordTransferLedger}
                    onChange={(e) =>
                      setAutoRecordTransferLedger(e.target.checked)
                    }
                    className="w-3.5 h-3.5 accent-indigo-600 rounded cursor-pointer"
                  />
                  <span>전환 연금계좌(입금) · 5번 ISA(출금) 원장 자동 기입</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    실제 해지일
                  </label>
                  <input
                    type="date"
                    value={closeDateInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCloseDateInput(val);
                      const nextOpen = addDaysToDateStr(val, 1);
                      setNewCycleOpenDateInput(nextOpen);
                      setNewCycleMaturityDateInput(
                        addYearsToDateStr(nextOpen, 3)
                      );
                    }}
                    className="w-full h-9 px-2 rounded-lg bg-slate-50 border border-slate-300 text-xs font-mono font-bold text-slate-900"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    전환 받을 연금계좌
                  </label>
                  <select
                    value={closeTargetPension}
                    onChange={(e) =>
                      setCloseTargetPension(
                        e.target.value as
                          | 'PENSION_SAVINGS_1'
                          | 'IRP_PERSONAL'
                          | 'PENSION_SAVINGS_2'
                      )
                    }
                    className="w-full h-9 px-2 rounded-lg bg-white border border-indigo-300 text-xs font-bold text-indigo-900"
                  >
                    <option value="PENSION_SAVINGS_1">
                      미래에셋 연금저축1 (4번)
                    </option>
                    <option value="IRP_PERSONAL">
                      미래에셋 개인형 IRP (4번)
                    </option>
                    <option value="PENSION_SAVINGS_2">
                      미래에셋 연금저축2 (5번 학자금·비상금)
                    </option>
                  </select>
                </div>

                <div className="md:col-span-3">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block text-[11px] font-bold text-slate-600">
                      만기 연금전환액 (원)
                    </label>
                    {closeTransferKoreanWon && (
                      <span className="text-[10px] font-bold text-indigo-700 tabular-nums">
                        {closeTransferKoreanWon}
                      </span>
                    )}
                  </div>
                  <input
                    type="number"
                    step={100000}
                    min={0}
                    value={closeTransferInput}
                    onChange={(e) => setCloseTransferInput(e.target.value)}
                    placeholder="예: 30000000"
                    className="w-full h-9 px-2.5 rounded-lg bg-white border-2 border-indigo-300 text-xs font-bold text-indigo-800 tabular-nums"
                  />
                </div>

                <div className="md:col-span-4">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    해지 정산 메모 (선택)
                  </label>
                  <input
                    type="text"
                    value={closeMemoInput}
                    onChange={(e) => setCloseMemoInput(e.target.value)}
                    placeholder="예: 만기 60일 내 특례 전환 완료"
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-xs text-slate-800"
                  />
                </div>
              </div>

              {autoRecordTransferLedger && closeTransferAmt > 0 && (
                <div className="bg-indigo-50/70 border border-indigo-200 rounded-lg px-3 py-2 text-[11px] text-indigo-950 space-y-1 tabular-nums">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      저장 시 자동 기록 ({closeDateInput}):{' '}
                      <strong className="text-rose-700">
                        5번 ISA 출금(ISA만기전환) -
                        {closeTransferAmt.toLocaleString()}원
                      </strong>{' '}
                      →{' '}
                      <strong className="text-indigo-700">
                        {closeTransferTargetLabel} 입금(ISA만기전환) +
                        {closeTransferAmt.toLocaleString()}원
                      </strong>
                    </span>
                    <span className="font-semibold text-emerald-700">
                      추가 세액공제 대상:{' '}
                      {closeTransferCreditBase.toLocaleString()}원
                    </span>
                  </div>

                  {closeTargetPension === 'PENSION_SAVINGS_2' && (
                    <div className="text-[11px] text-teal-800 font-medium">
                      ※ 연금저축2 전환 시 추가 공제분(
                      {closeTransferCreditBase.toLocaleString()}원)을 제외한{' '}
                      <strong>
                        {(
                          closeTransferAmt - closeTransferCreditBase
                        ).toLocaleString()}
                        원
                      </strong>
                      만 추후 비과세 인출 가능하며, 전환 당해 연도에는 인출하지 말아야 공제가 유지됩니다.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="bg-white/90 border border-emerald-200 rounded-xl p-3 space-y-2.5">
              <div className="text-[11px] font-bold text-emerald-800">
                ② 신규 {(activeIsaCycle.cycle_no || 1) + 1}기 ISA 개설 정보
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    신규 계좌 명칭
                  </label>
                  <input
                    type="text"
                    value={newCycleNameInput}
                    onChange={(e) => setNewCycleNameInput(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-900"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    유형
                  </label>
                  <select
                    value={newCycleTypeInput}
                    onChange={(e) =>
                      setNewCycleTypeInput(
                        e.target.value as '일반형' | '서민형'
                      )
                    }
                    className="w-full h-9 px-2 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-800"
                  >
                    <option value="일반형">일반형</option>
                    <option value="서민형">서민형</option>
                  </select>
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    신규 개설일
                  </label>
                  <input
                    type="date"
                    value={newCycleOpenDateInput}
                    onChange={(e) => {
                      setNewCycleOpenDateInput(e.target.value);
                      setNewCycleMaturityDateInput(
                        addYearsToDateStr(e.target.value, 3)
                      );
                    }}
                    className="w-full h-9 px-2 rounded-lg bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    신규 만기일 (+3년)
                  </label>
                  <input
                    type="date"
                    value={newCycleMaturityDateInput}
                    onChange={(e) =>
                      setNewCycleMaturityDateInput(e.target.value)
                    }
                    className="w-full h-9 px-2 rounded-lg bg-white border-2 border-emerald-400 text-xs font-mono font-bold text-emerald-900"
                  />
                </div>
                <div className="md:col-span-3">
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">
                    신규 메모 (선택)
                  </label>
                  <input
                    type="text"
                    value={newCycleMemoInput}
                    onChange={(e) => setNewCycleMemoInput(e.target.value)}
                    placeholder="예: 2기 3년 풍차돌리기 시작"
                    className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-xs text-slate-800"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleRenewNewIsa}
                disabled={isSavingIsaCycle}
                className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>
                  {isSavingIsaCycle
                    ? '처리 중...'
                    : `${activeIsaCycle.cycle_no}기 해지 & ${
                        (activeIsaCycle.cycle_no || 1) + 1
                      }기 신규 개설 저장`}
                </span>
              </button>
              <button
                type="button"
                onClick={closeIsaPanel}
                disabled={isSavingIsaCycle}
                className="h-10 px-3.5 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>취소</span>
              </button>
            </div>
          </div>
        )}

        {/* ISA 회차별 이력 테이블 */}
        {isaCycles.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-500" />
                <span>
                  중개형 ISA 회차별 개설 · 만기연장 · 해지 이력 ({isaCycles.length}건)
                </span>
              </div>
              <span className="md:hidden text-[11px] text-slate-400">
                ← 좌우 스크롤 가능
              </span>
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                  <tr>
                    <th className="py-2.5 px-3 whitespace-nowrap">회차 / 상태</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">계좌명 (유형)</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">개설일</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">만기일 (연장)</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">만기 연금전환액</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">비고 / 이력</th>
                    <th className="py-2.5 px-3 text-center whitespace-nowrap sticky right-0 bg-slate-50 border-l border-slate-200/80">
                      관리
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 bg-white">
                  {isaCycles.map((c) => {
                    const isActiveRow = c.status === 'ACTIVE';
                    return (
                      <tr
                        key={c.id}
                        className={
                          isActiveRow ? 'bg-amber-50/40' : 'hover:bg-slate-50'
                        }
                      >
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className="font-bold text-slate-900 mr-1.5">
                            {c.cycle_no}기
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                              isActiveRow
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {isActiveRow ? '운용중' : `해지(${c.closed_date || '-'})`}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-800 whitespace-nowrap">
                          {c.account_name}{' '}
                          <span className="text-[11px] font-normal text-slate-500">
                            ({c.isa_type})
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                          {formatTxDate(c.open_date)}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-semibold text-amber-900 whitespace-nowrap">
                          {formatTxDate(c.maturity_date)}
                          {c.extended_count > 0 && (
                            <span className="ml-1 font-sans text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">
                              +{c.extended_count}회연장
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right font-bold text-indigo-700 tabular-nums whitespace-nowrap">
                          {Number(c.transfer_to_pension_krw) > 0
                            ? `${Number(
                                c.transfer_to_pension_krw
                              ).toLocaleString()}원`
                            : '-'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 min-w-[160px]">
                          {c.memo || '-'}
                        </td>
                        <td
                          className={`py-2.5 px-3 sticky right-0 border-l border-slate-200/80 ${
                            isActiveRow ? 'bg-amber-50' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditCyclePanel(c)}
                              className="p-1 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 transition cursor-pointer"
                              title="수정"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {isaCycles.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteIsaCycle(c)}
                                className="p-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                                title="삭제"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 공용 실제 투자 포트폴리오 관리 */}
      <PortfolioSection
        title="중개형 ISA · 연금저축2 보유 ETF/주식 · 현금성 대기자산"
        theme="amber"
        accounts={EMERGENCY_ACCOUNTS}
        holdings={emergencyHoldings}
        principalByAccount={principalByAccount}
        principalLabel="잔여원금 대비"
        accountFilter={accountFilter}
        onAccountFilterChange={handleSelectFilter}
        allFilterLabel="전체 통합 (ISA + 연금2)"
        totalRowLabelAll="비상금·학자금 전체 투자 자산 총 합계"
        infoPill="두 계좌 모두 법정 위험자산 비율 제한 없음 (국내상장 ETF·개별주 자유 투자)"
        infoPillTone="teal"
        tickerPlaceholder="133690"
        productPlaceholder="예: TIGER 미국나스닥100"
        qtyPlaceholder="50"
      />

      {/* 섹션 2: ISA 만기 절세 & 자녀 학자금 인출 시뮬레이터 */}
      <div className="bg-white border-2 border-teal-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-teal-700">
              <SlidersHorizontal className="w-4 h-4" />
              <span>
                ISA 만기({isaMaturityInfo.matYmLabel}) 전환 절세 & 자녀 대학 학자금(2030·2033) 인출 시뮬레이터
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              실제 평가액 기반 만기 정산 · 학자금 비과세 인출 · 잔여금 정년 복리 예측
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-[11px] font-bold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-teal-600" />
              <span>
                {planSim.shortfall === 0
                  ? '목표 학자금 전액 비과세 조달 가능'
                  : `학자금 부족 예상 ${planSim.shortfall.toLocaleString()}원`}
              </span>
            </span>
            <button
              type="button"
              onClick={handleResetPlanSim}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
              title="시뮬레이터 입력값을 기본값으로 복원"
            >
              <RotateCcw className="w-3 h-3" />
              <span>기본값</span>
            </button>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3.5">
          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                ISA 월 납입
              </label>
              {isaMonthlyKoreanWon && (
                <span className="text-[10px] font-bold text-amber-700 tabular-nums">
                  {isaMonthlyKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={50000}
              value={isaMonthlyAddInput}
              onChange={(e) => setIsaMonthlyAddInput(e.target.value)}
              className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                연금2 월 납입
              </label>
              {ps2MonthlyKoreanWon && (
                <span className="text-[10px] font-bold text-teal-700 tabular-nums">
                  {ps2MonthlyKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={50000}
              value={ps2MonthlyAddInput}
              onChange={(e) => setPs2MonthlyAddInput(e.target.value)}
              className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              예상 연 수익률:{' '}
              <span className="text-teal-700">
                {expectedReturnPct.toFixed(1)}%
              </span>
            </label>
            <input
              type="range"
              min={2}
              max={12}
              step={0.5}
              value={expectedReturnPct}
              onChange={(e) => setExpectedReturnPct(Number(e.target.value))}
              className="w-full accent-teal-600 mt-2 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                ISA 연금전환
              </label>
              {simIsaTransferKoreanWon && (
                <span className="text-[10px] font-bold text-indigo-700 tabular-nums">
                  {simIsaTransferKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={1000000}
              value={isaTransferToPensionInput}
              onChange={(e) => setIsaTransferToPensionInput(e.target.value)}
              className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-indigo-800 tabular-nums"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                2030 첫째
              </label>
              {tuition1KoreanWon && (
                <span className="text-[10px] font-bold text-slate-600 tabular-nums">
                  {tuition1KoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={1000000}
              value={tuitionChild1Input}
              onChange={(e) => setTuitionChild1Input(e.target.value)}
              className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                2033 둘째
              </label>
              {tuition2KoreanWon && (
                <span className="text-[10px] font-bold text-slate-600 tabular-nums">
                  {tuition2KoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={1000000}
              value={tuitionChild2Input}
              onChange={(e) => setTuitionChild2Input(e.target.value)}
              className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
          <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4">
            <div className="text-xs font-medium text-amber-800">
              {isaMaturityInfo.matYmLabel} ISA 만기 세후 예상액
            </div>
            <div className="text-lg font-bold text-amber-900 mt-1 tabular-nums">
              {planSim.isaNetAtMaturity.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              예상수익 {planSim.isaProfitAtMaturity.toLocaleString()}원 · 세금{' '}
              {planSim.isaTax.toLocaleString()}원
            </div>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
            <div className="text-xs font-medium text-emerald-700">
              ISA 비과세·분리과세 절세액
            </div>
            <div className="text-lg font-bold text-emerald-800 mt-1 tabular-nums">
              +{planSim.isaTaxSaved.toLocaleString()}원 절세
            </div>
            <div className="text-[11px] text-emerald-800/80 mt-1 tabular-nums">
              일반계좌(15.4%) 대비 · 비과세{' '}
              {(planSim.activeTaxFreeLimit / 10000).toLocaleString()}만 적용
            </div>
          </div>

          <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4">
            <div className="text-xs font-medium text-indigo-700">
              만기 연금전환 추가 환급액
            </div>
            <div className="text-lg font-bold text-indigo-900 mt-1 tabular-nums">
              +{planSim.extraRefund132.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              전환 {planSim.actualTransferAmount.toLocaleString()}원 → 추가공제{' '}
              {(planSim.extraTaxCreditBase / 10000).toLocaleString()}만 (13.2%)
            </div>
          </div>

          <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-4">
            <div className="text-xs font-medium text-teal-700">
              학자금 후 연금2 정년(2044) 잔존
            </div>
            <div className="text-lg font-bold text-teal-900 mt-1 tabular-nums">
              {planSim.ps2ProjectedAt2044.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              인출 후 남은 수익이 정년까지 과세이연 복리 성장
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4 text-teal-600" />
            <span>시기별 ISA 만기 전환 · 자녀 학자금 무세금 인출 타임라인</span>
          </h4>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">시점</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">주요 이벤트</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">가용 자금 규모</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">실행 / 인출 금액</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">세무 처리 (핵심 포인트)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                <tr className="hover:bg-slate-50 transition">
                  <td className="py-3 px-3.5 font-mono font-bold text-amber-800 whitespace-nowrap">
                    {isaMaturityInfo.matYmLabel}
                  </td>
                  <td className="py-3 px-3.5 font-semibold text-slate-900 whitespace-nowrap">
                    중개형 ISA {activeIsaCycle.cycle_no}기 만기 정산 & 연금전환
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                    {planSim.isaNetAtMaturity.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-indigo-700 tabular-nums whitespace-nowrap">
                    전환 {planSim.actualTransferAmount.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-xs text-slate-600">
                    만기 60일({isaMaturityInfo.transferDeadlineStr}) 내 전환 시 추가 세액공제(최대 300만) · 잔여{' '}
                    {planSim.isaRemainingForTuition.toLocaleString()}원 예치
                  </td>
                </tr>

                <tr className="hover:bg-slate-50 transition">
                  <td className="py-3 px-3.5 font-mono font-bold text-teal-800 whitespace-nowrap">
                    2030년 2월
                  </td>
                  <td className="py-3 px-3.5 font-semibold text-slate-900 whitespace-nowrap">
                    첫째 대학 입학 학자금 인출
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                    {planSim.totalAvailableAt2030.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-rose-700 tabular-nums whitespace-nowrap">
                    -
                    {(
                      planSim.drawPs2ForChild1 + planSim.drawIsaForChild1
                    ).toLocaleString()}
                    원
                  </td>
                  <td className="py-3 px-3.5 text-xs text-slate-600">
                    연금저축2 비공제 원금{' '}
                    {planSim.drawPs2ForChild1.toLocaleString()}원 우선 인출(세금 0원)
                    {planSim.drawIsaForChild1 > 0
                      ? ` + ISA 잔여금 ${planSim.drawIsaForChild1.toLocaleString()}원`
                      : ''}
                  </td>
                </tr>

                <tr className="hover:bg-slate-50 transition">
                  <td className="py-3 px-3.5 font-mono font-bold text-teal-800 whitespace-nowrap">
                    2033년 2월
                  </td>
                  <td className="py-3 px-3.5 font-semibold text-slate-900 whitespace-nowrap">
                    둘째 대학 입학 학자금 인출
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                    {(
                      planSim.ps2At2033 + planSim.isaCashAt2033
                    ).toLocaleString()}
                    원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-rose-700 tabular-nums whitespace-nowrap">
                    -
                    {(
                      planSim.drawPs2ForChild2 + planSim.drawIsaForChild2
                    ).toLocaleString()}
                    원
                  </td>
                  <td className="py-3 px-3.5 text-xs text-slate-600">
                    연금저축2 비공제 원금{' '}
                    {planSim.drawPs2ForChild2.toLocaleString()}원 인출(세금 0원)
                    {planSim.drawIsaForChild2 > 0
                      ? ` + ISA 잔여금 ${planSim.drawIsaForChild2.toLocaleString()}원`
                      : ''}
                  </td>
                </tr>

                <tr className="bg-emerald-50/50 hover:bg-emerald-50 transition">
                  <td className="py-3 px-3.5 font-mono font-bold text-emerald-800 whitespace-nowrap">
                    2044년 9월
                  </td>
                  <td className="py-3 px-3.5 font-bold text-emerald-900 whitespace-nowrap">
                    학자금 인출 후 연금저축2 잔여 수익 연금 개시
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-emerald-800 tabular-nums whitespace-nowrap">
                    {planSim.ps2ProjectedAt2044.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                    연금 수령 전환
                  </td>
                  <td className="py-3 px-3.5 text-xs text-emerald-800">
                    운용수익은 인출하지 않고 남겨 만 65세 이후 3.3~5.5% 저율 연금소득세 적용
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 섹션 3: 미래에셋 ISA · 연금저축2 실제 입출금·배당·이자 원장 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-amber-600" />
            <span>
              미래에셋 중개형 ISA · 연금저축2 실제 입출금 · 배당 · 이자 원장 (DB 연동)
            </span>
          </h3>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {effectiveTxYear !== 'ALL' ? `${effectiveTxYear}년 ` : ''}
            {accountFilter === 'ALL' ? '전체' : ACCOUNT_META[accountFilter].short}{' '}
            {filteredTransactions.length}건 · 순합계{' '}
            {filteredLedgerSummary.netTotal.toLocaleString()}원
          </span>
        </div>

        {/* 원장 등록 / 수정 폼 */}
        <div
          ref={txFormRef}
          className={`rounded-xl p-4 space-y-3 transition ${
            editingTxId !== null
              ? 'bg-amber-50/50 border-2 border-amber-400'
              : 'bg-slate-50 border border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-800">
              {editingTxId !== null
                ? '선택한 비상금·학자금 원장 내역 수정 모드'
                : '중개형 ISA · 연금저축2 입금 · 출금 · 배당 · 이자 신규 등록'}
            </span>
            {editingTxId !== null && (
              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                수정 중
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                계좌 선택
              </label>
              <select
                value={txAccountCode}
                onChange={(e) => {
                  const next = e.target.value as EmergencyAccountCode;
                  setTxAccountCode(next);
                  if (editingTxId === null) {
                    setTxType(
                      next === 'ISA_MIRAE' ? '입금(ISA납입)' : '입금(비공제원금)'
                    );
                  }
                }}
                className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800"
              >
                <option value="ISA_MIRAE">중개형 ISA</option>
                <option value="PENSION_SAVINGS_2">연금저축2</option>
              </select>
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                거래일자
              </label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-mono font-semibold text-slate-900"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                구분
              </label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value)}
                className="w-full h-10 px-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800"
              >
                {EMERGENCY_TX_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-[11px] font-bold text-slate-700">
                  {isSelectedWithdraw ? '출금액 (자동 -)' : '금액 (원)'}
                </label>
                {txAmountKoreanWon && (
                  <span
                    className={`text-[10px] font-bold tabular-nums truncate ${
                      isSelectedWithdraw ? 'text-rose-600' : 'text-teal-700'
                    }`}
                  >
                    {txAmountKoreanWon}
                  </span>
                )}
              </div>
              <input
                type="number"
                step={1}
                min={1}
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="예: 500000"
                className={`w-full h-10 px-3 rounded-xl bg-white border-2 text-sm font-bold tabular-nums focus:outline-none ${
                  isSelectedWithdraw
                    ? 'border-rose-400 text-rose-700'
                    : isSelectedDividend
                    ? 'border-violet-400 text-violet-800'
                    : isSelectedInterest
                    ? 'border-sky-400 text-sky-800'
                    : 'border-teal-400 text-teal-800'
                }`}
              />
            </div>

            <div
              className={editingTxId !== null ? 'md:col-span-1' : 'md:col-span-2'}
            >
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                비고
              </label>
              <input
                type="text"
                value={txMemo}
                onChange={(e) => setTxMemo(e.target.value)}
                placeholder={selectedTxMeta?.placeholder || '비고 (선택)'}
                className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
              />
            </div>

            <div
              className={`flex items-center gap-2 ${
                editingTxId !== null ? 'md:col-span-3' : 'md:col-span-2'
              }`}
            >
              <button
                type="button"
                onClick={handleSaveTx}
                disabled={isSavingTx || !txAmount}
                className={`flex-1 h-10 px-3 rounded-xl disabled:bg-slate-300 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap ${
                  editingTxId !== null
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : isSelectedWithdraw
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : isSelectedDividend
                    ? 'bg-violet-600 hover:bg-violet-700'
                    : isSelectedInterest
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-teal-600 hover:bg-teal-700'
                }`}
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isSavingTx
                    ? '저장 중...'
                    : editingTxId !== null
                    ? '수정 저장'
                    : isSelectedWithdraw
                    ? '출금 등록'
                    : '원장 등록'}
                </span>
              </button>

              {editingTxId !== null && (
                <button
                  type="button"
                  onClick={resetTxForm}
                  disabled={isSavingTx}
                  className="h-10 px-3 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 shrink-0 transition cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>수정 취소</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 연도 필터 & 최근 12건 보기 */}
        <LedgerFilterBar
          years={availableTxYears}
          selectedYear={effectiveTxYear}
          onYearChange={handleTxYearChange}
          showRecentOnly={showRecentTxOnly}
          onToggleRecentOnly={setShowRecentTxOnly}
          totalCount={filteredTransactions.length}
          visibleCount={displayedTransactions.length}
          accent="amber"
        />

        {/* 모바일 스크롤 안내 */}
        {displayedTransactions.length > 0 && (
          <div className="md:hidden text-[11px] text-slate-400 text-right -mb-2">
            ← 표를 좌우로 스크롤할 수 있습니다 (우측 관리 버튼 고정)
          </div>
        )}

        {/* 원장 테이블 */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-3.5 whitespace-nowrap">거래일자</th>
                <th className="py-3 px-3.5 whitespace-nowrap">계좌</th>
                <th className="py-3 px-3.5 whitespace-nowrap">구분</th>
                <th className="py-3 px-3.5 whitespace-nowrap">과세코드</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">금액</th>
                <th className="py-3 px-3.5 whitespace-nowrap">비고</th>
                <th className="py-3 px-3.5 text-center whitespace-nowrap sticky right-0 bg-slate-50 border-l border-slate-200/80">
                  관리
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {displayedTransactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-8 text-center text-xs text-slate-500"
                  >
                    등록된 비상금·학자금 원장 내역이 없습니다. 위 입력칸에서 중개형 ISA 또는 연금저축2 입출금 내역을 등록해 보세요.
                  </td>
                </tr>
              ) : (
                displayedTransactions.map((tx) => {
                  const isEditing = editingTxId === tx.id;
                  const acctCode: EmergencyAccountCode =
                    tx.account_code === 'PENSION_SAVINGS_2'
                      ? 'PENSION_SAVINGS_2'
                      : 'ISA_MIRAE';
                  const withdrawRow = isWithdrawalTx(tx.tx_type);
                  const dividendRow = isDividendTx(tx.tx_type);
                  const interestRow = isInterestTx(tx.tx_type);
                  const absAmt = Math.abs(Number(tx.amount_krw) || 0);

                  return (
                    <tr
                      key={tx.id}
                      className={`transition ${
                        isEditing ? 'bg-amber-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-3.5 font-mono font-medium text-slate-700 whitespace-nowrap">
                        {formatTxDate(tx.tx_date)}
                        {isEditing && (
                          <span className="ml-1.5 text-[10px] font-sans px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                            수정중
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5">
                        <span
                          className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-md border whitespace-nowrap ${ACCOUNT_META[acctCode].badgeClass}`}
                        >
                          {ACCOUNT_META[acctCode].short}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 font-medium text-slate-800 whitespace-nowrap">
                        {tx.tx_type}
                      </td>
                      <td className="py-3 px-3.5">
                        <span
                          className={`px-2 py-0.5 rounded-md border font-semibold text-xs whitespace-nowrap ${
                            withdrawRow
                              ? 'bg-rose-50 border-rose-200 text-rose-700'
                              : dividendRow
                              ? 'bg-violet-50 border-violet-200 text-violet-700'
                              : interestRow
                              ? 'bg-sky-50 border-sky-200 text-sky-700'
                              : 'bg-teal-50 border-teal-200 text-teal-700'
                          }`}
                        >
                          {tx.tax_tag}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-3.5 text-right font-bold tabular-nums whitespace-nowrap ${
                          withdrawRow
                            ? 'text-rose-600'
                            : dividendRow
                            ? 'text-violet-700'
                            : interestRow
                            ? 'text-sky-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {withdrawRow
                          ? `-${absAmt.toLocaleString()}원`
                          : dividendRow || interestRow
                          ? `+${absAmt.toLocaleString()}원`
                          : `${absAmt.toLocaleString()}원`}
                      </td>
                      <td className="py-3 px-3.5 text-slate-600 text-xs min-w-[160px]">
                        {tx.memo}
                      </td>
                      <td
                        className={`py-3 px-3.5 sticky right-0 border-l border-slate-200/80 ${
                          isEditing ? 'bg-amber-50' : 'bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleEditTx(tx)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 transition cursor-pointer"
                            title="수정"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTx(tx)}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                            title="삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
              <tr>
                <td
                  colSpan={4}
                  className="py-3.5 px-3.5 text-xs md:text-sm whitespace-nowrap"
                >
                  {effectiveTxYear !== 'ALL' ? `${effectiveTxYear}년 ` : ''}
                  {accountFilter === 'ALL'
                    ? '비상금·학자금 원장 순합계'
                    : `${ACCOUNT_META[accountFilter].short} 원장 순합계`}{' '}
                  (총 {filteredTransactions.length}건)
                </td>
                <td className="py-3.5 px-3.5 text-right text-sm md:text-base text-teal-800 tabular-nums whitespace-nowrap">
                  {filteredLedgerSummary.netTotal.toLocaleString()}원
                </td>
                <td className="py-3.5 px-3.5 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                  잔여원금 {filteredLedgerSummary.netPrincipal.toLocaleString()}원
                  {filteredLedgerSummary.withdrawn > 0 && (
                    <span className="text-rose-600">
                      {' '}
                      · 출금 -{filteredLedgerSummary.withdrawn.toLocaleString()}원
                    </span>
                  )}
                  {filteredLedgerSummary.dividend > 0 && (
                    <span className="text-violet-700">
                      {' '}
                      · 배당 +{filteredLedgerSummary.dividend.toLocaleString()}원
                    </span>
                  )}
                  {filteredLedgerSummary.interest > 0 && (
                    <span className="text-sky-700">
                      {' '}
                      · 이자 +{filteredLedgerSummary.interest.toLocaleString()}원
                    </span>
                  )}
                </td>
                <td className="py-3.5 px-3.5 sticky right-0 bg-slate-100 border-l border-slate-200/80" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
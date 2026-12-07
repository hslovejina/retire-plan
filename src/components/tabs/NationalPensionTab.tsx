'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  Landmark,
  Calculator,
  Save,
  Pencil,
  Trash2,
  X,
  Building2,
  UserCheck,
  TrendingUp,
  CalendarCheck,
  PlusCircle,
  Clock,
  ReceiptText,
} from 'lucide-react';
import { TransactionRow, PolicyRuleRow } from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';
import { formatTxDate, getTodayDateStr } from '@/lib/dateUtils';
import { parseNumericInput, formatKoreanWon } from '@/lib/txUtils';
import {
  BASE_NPS_FIXED_PRINCIPAL,
  NOMINAL_FACTOR_2044,
  ANNUAL_INFLATION_RATE,
  DEFERRAL_ANNUAL_BONUS,
  parseChunapMonths,
  calculateNpsSimulation,
} from '@/lib/npsUtils';
import { useLedgerFilter } from '@/lib/useLedgerFilter';
import {
  saveNpsMonthlyPaymentAction,
  saveNpsChunapPaymentAction,
  deleteNpsMonthlyPaymentAction,
} from '@/app/actions/nationalPension';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';
import LedgerFilterBar from '@/components/common/LedgerFilterBar';

interface NationalPensionTabProps {
  npsTransactions: TransactionRow[];
  policyRules: PolicyRuleRow[];
}

type DeferralScenarioKey = 'base221' | 'plan240A' | 'plan240B' | 'actualChunap';

const getTxYear = (tx: TransactionRow) => formatTxDate(tx.tx_date).slice(0, 4);

function getNextNpsYm(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const nextDt = new Date(y, m, 1);
  const next = `${nextDt.getFullYear()}-${String(
    nextDt.getMonth() + 1
  ).padStart(2, '0')}`;
  return next > '2039-08' ? '2039-08' : next;
}

function getDefaultTargetYearMonth(
  monthlyTransactions: TransactionRow[]
): string {
  const now = new Date();
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevYm = `${prevMonthDate.getFullYear()}-${String(
    prevMonthDate.getMonth() + 1
  ).padStart(2, '0')}`;

  if (monthlyTransactions.length === 0) {
    return prevYm < '2026-10' ? '2026-10' : prevYm;
  }

  const sortedYms = monthlyTransactions
    .map((tx) => formatTxDate(tx.tx_date).slice(0, 7))
    .sort();
  const latestYm = sortedYms[sortedYms.length - 1];

  if (latestYm >= prevYm) {
    const [y, m] = latestYm.split('-').map(Number);
    const nextDate = new Date(y, m, 1);
    return `${nextDate.getFullYear()}-${String(nextDate.getMonth() + 1).padStart(
      2,
      '0'
    )}`;
  }

  return prevYm;
}

export default function NationalPensionTab({
  npsTransactions,
  policyRules,
}: NationalPensionTabProps) {
  const { showToast, confirmDelete } = useUiFeedback();
  const monthlyFormRef = useRef<HTMLDivElement>(null);
  const chunapFormRef = useRef<HTMLDivElement>(null);

  const monthlyTransactions = useMemo(
    () => npsTransactions.filter((tx) => tx.tx_type !== '추납'),
    [npsTransactions]
  );

  const chunapTransactions = useMemo(
    () => npsTransactions.filter((tx) => tx.tx_type === '추납'),
    [npsTransactions]
  );

  const initialEmployeePaid =
    monthlyTransactions.length > 0
      ? Math.round(Number(monthlyTransactions[0].amount_krw) / 2)
      : 258780;

  // 월별 납입 입력·수정 상태
  const [editingMonthlyId, setEditingMonthlyId] = useState<number | null>(null);
  const [targetYearMonth, setTargetYearMonth] = useState<string>(() =>
    getDefaultTargetYearMonth(monthlyTransactions)
  );
  const [inputMode, setInputMode] = useState<'employee50' | 'total100'>(
    'employee50'
  );
  const [employeePaidInput, setEmployeePaidInput] = useState<string>(
    String(initialEmployeePaid)
  );
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // 추납 입력·수정 상태
  const [editingChunapId, setEditingChunapId] = useState<number | null>(null);
  const [chunapPayDate, setChunapPayDate] = useState<string>(() =>
    getTodayDateStr()
  );
  const [chunapMonthsInput, setChunapMonthsInput] = useState<string>('7');
  const [chunapTotalInput, setChunapTotalInput] = useState<string>('3622920');
  const [chunapMemoInput, setChunapMemoInput] = useState<string>('');
  const [isSavingChunap, setIsSavingChunap] = useState<boolean>(false);

  const [deferralScenario, setDeferralScenario] = useState<DeferralScenarioKey>(
    () => (chunapTransactions.length > 0 ? 'actualChunap' : 'plan240A')
  );

  // 공용 원장 연도 필터 & 최근 12건 보기 훅
  const {
    availableYears: monthlyAvailableYears,
    effectiveYear: effectiveMonthlyYear,
    yearFilteredItems: yearFilteredMonthlyTxs,
    displayedItems: displayedMonthlyTxs,
    showRecentOnly: showRecentMonthlyOnly,
    setShowRecentOnly: setShowRecentMonthlyOnly,
    handleYearChange: handleMonthlyYearChange,
  } = useLedgerFilter(monthlyTransactions, getTxYear);

  // 선택 연도 월별 납입 원장 합계 (<tfoot>용)
  const filteredMonthlyTotals = useMemo(() => {
    let total100 = 0;
    let employee50 = 0;
    let employer50 = 0;
    for (const tx of yearFilteredMonthlyTxs) {
      const amt = Number(tx.amount_krw) || 0;
      const half = Math.round(amt / 2);
      total100 += amt;
      employee50 += half;
      employer50 += half;
    }
    const avgMonthly100 =
      yearFilteredMonthlyTxs.length > 0
        ? Math.round(total100 / yearFilteredMonthlyTxs.length)
        : 0;
    return { total100, employee50, employer50, avgMonthly100 };
  }, [yearFilteredMonthlyTxs]);

  const selectedYear = Number(targetYearMonth.slice(0, 4)) || 2026;
  const activeRatePct = getPolicyValue(
    policyRules,
    'NPS_CONTRIBUTION_RATE',
    selectedYear,
    9.5
  );
  const activeRate = activeRatePct / 100;
  const activeAValue = getPolicyValue(
    policyRules,
    'NPS_A_VALUE',
    selectedYear,
    3193511
  );
  const activeFormulaFactor = getPolicyValue(
    policyRules,
    'NPS_FORMULA_FACTOR',
    selectedYear,
    0.1071437
  );

  const employeeShare50 = useMemo(() => {
    const raw = parseNumericInput(employeePaidInput);
    return inputMode === 'employee50' ? raw : Math.round(raw / 2);
  }, [employeePaidInput, inputMode]);

  const employerShare50 = employeeShare50;
  const monthlyTotalContribution100 = employeeShare50 + employerShare50;

  const employeeInputKoreanWon = formatKoreanWon(employeePaidInput);
  const chunapInputKoreanWon = formatKoreanWon(chunapTotalInput);

  const estimatedStandardMonthlyIncome = useMemo(() => {
    if (monthlyTotalContribution100 <= 0 || activeRate <= 0) return 0;
    return Math.round(monthlyTotalContribution100 / activeRate);
  }, [monthlyTotalContribution100, activeRate]);

  const chunapInputPreview = useMemo(() => {
    const months = Math.max(0, Math.floor(Number(chunapMonthsInput) || 0));
    const total = Math.max(0, Math.round(parseNumericInput(chunapTotalInput)));
    const payYear = Number(chunapPayDate.slice(0, 4)) || selectedYear;
    const payRatePct = getPolicyValue(
      policyRules,
      'NPS_CONTRIBUTION_RATE',
      payYear,
      9.5
    );
    const perMonth = months > 0 ? Math.round(total / months) : 0;
    const impliedIncome =
      perMonth > 0 && payRatePct > 0
        ? Math.round(perMonth / (payRatePct / 100))
        : 0;
    return { months, total, payYear, payRatePct, perMonth, impliedIncome };
  }, [
    chunapMonthsInput,
    chunapTotalInput,
    chunapPayDate,
    selectedYear,
    policyRules,
  ]);

  const editingChunapPrevMonths = useMemo(() => {
    if (editingChunapId === null) return 0;
    const target = chunapTransactions.find((tx) => tx.id === editingChunapId);
    return target ? parseChunapMonths(target) : 0;
  }, [editingChunapId, chunapTransactions]);

  // 공통 모듈(npsUtils.ts)로 연금 시뮬레이션 산출
  const simulation = useMemo(
    () =>
      calculateNpsSimulation({
        monthlyTransactions,
        chunapTransactions,
        policyRules,
        monthlyTotalContribution100,
        estimatedStandardMonthlyIncome,
        activeAValue,
        activeFormulaFactor,
      }),
    [
      monthlyTransactions,
      chunapTransactions,
      policyRules,
      monthlyTotalContribution100,
      estimatedStandardMonthlyIncome,
      activeAValue,
      activeFormulaFactor,
    ]
  );

  // 연기연금(최대 3년 지연) 비교
  const deferralRows = useMemo(() => {
    const scenarioMeta: Record<DeferralScenarioKey, number> = {
      base221: simulation.monthly221RealExact,
      plan240A: simulation.monthly240RealA,
      plan240B: simulation.monthly240RealB,
      actualChunap: simulation.monthlyActualReal,
    };
    const baseReal = scenarioMeta[deferralScenario];

    return [0, 1, 2, 3].map((delayYears) => {
      const startAge = 65 + delayYears;
      const startYear = 2044 + delayYears;
      const bonusRatePct = Number(
        (delayYears * DEFERRAL_ANNUAL_BONUS * 100).toFixed(1)
      );
      const multiplier = 1 + delayYears * DEFERRAL_ANNUAL_BONUS;
      const monthlyReal = Math.round(baseReal * multiplier);
      const diffReal = monthlyReal - baseReal;
      const nominalFactor =
        NOMINAL_FACTOR_2044 * Math.pow(1 + ANNUAL_INFLATION_RATE, delayYears);
      const monthlyNominal = Math.round(monthlyReal * nominalFactor);

      const foregoneAmount = baseReal * 12 * delayYears;
      const breakEvenYears =
        delayYears > 0 && diffReal > 0 ? foregoneAmount / (diffReal * 12) : 0;
      const breakEvenAge =
        delayYears > 0 ? (startAge + breakEvenYears).toFixed(1) : null;

      return {
        delayYears,
        startAge,
        startYm: `${startYear}년 9월`,
        bonusRatePct,
        monthlyReal,
        diffReal,
        monthlyNominal,
        breakEvenAge,
      };
    });
  }, [deferralScenario, simulation]);

  // 월별 납입 핸들러
  const handleEditMonthly = (tx: TransactionRow) => {
    const ym = formatTxDate(tx.tx_date).slice(0, 7);
    const totalAmt = Number(tx.amount_krw);
    const halfAmt = Math.round(totalAmt / 2);

    setEditingMonthlyId(tx.id);
    setTargetYearMonth(ym);
    setEmployeePaidInput(
      inputMode === 'employee50' ? String(halfAmt) : String(totalAmt)
    );
    monthlyFormRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  };

  const handleCancelEditMonthly = () => {
    setEditingMonthlyId(null);
    setTargetYearMonth(getDefaultTargetYearMonth(monthlyTransactions));
  };

  const handleSavePayment = async () => {
    if (employeeShare50 <= 0 || isSaving) return;
    const isNewEntry = editingMonthlyId === null;
    const savedYm = targetYearMonth;
    setIsSaving(true);
    try {
      const res = await saveNpsMonthlyPaymentAction({
        id: editingMonthlyId ?? undefined,
        yearMonth: savedYm,
        employeePaidKrw: employeeShare50,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) {
        if (isNewEntry) {
          setTargetYearMonth(getNextNpsYm(savedYm));
        } else {
          setEditingMonthlyId(null);
          setTargetYearMonth(getDefaultTargetYearMonth(monthlyTransactions));
        }
      }
    } catch {
      showToast('저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // 추납 납입 핸들러
  const handleEditChunap = (tx: TransactionRow) => {
    const dateStr = formatTxDate(tx.tx_date);
    const months = parseChunapMonths(tx);
    const totalAmt = Number(tx.amount_krw);

    setEditingChunapId(tx.id);
    setChunapPayDate(dateStr);
    setChunapMonthsInput(String(months || 1));
    setChunapTotalInput(String(totalAmt));
    setChunapMemoInput(tx.memo || '');
    chunapFormRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  };

  const handleCancelEditChunap = () => {
    setEditingChunapId(null);
    setChunapPayDate(getTodayDateStr());
    setChunapMonthsInput('7');
    setChunapTotalInput('3622920');
    setChunapMemoInput('');
  };

  const handleSaveChunap = async () => {
    const months = Math.floor(Number(chunapMonthsInput) || 0);
    const totalAmt = Math.round(parseNumericInput(chunapTotalInput));
    if (months <= 0 || totalAmt <= 0 || isSavingChunap) return;

    setIsSavingChunap(true);
    try {
      const res = await saveNpsChunapPaymentAction({
        id: editingChunapId ?? undefined,
        payDate: chunapPayDate,
        chunapMonths: months,
        totalAmountKrw: totalAmt,
        memo: chunapMemoInput,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) {
        setEditingChunapId(null);
        setChunapMemoInput('');
        setDeferralScenario('actualChunap');
      }
    } catch {
      showToast('추납 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingChunap(false);
    }
  };

  const handleDeletePayment = async (tx: TransactionRow, isChunap: boolean) => {
    if (isSaving || isSavingChunap) return;

    const totalAmt = Number(tx.amount_krw || 0).toLocaleString();
    const dateStr = formatTxDate(tx.tx_date);
    const months = parseChunapMonths(tx);

    const confirmed = await confirmDelete({
      title: isChunap
        ? '추납 납입 내역을 삭제할까요?'
        : '월별 납입 내역을 삭제할까요?',
      description: isChunap
        ? `${dateStr} · 추납 ${months}개월 (${totalAmt}원) 기록을 DB에서 영구 삭제합니다.`
        : `${dateStr.slice(0, 7)}분 · 공단 총 납입액 ${totalAmt}원 기록을 DB에서 영구 삭제합니다.`,
      confirmLabel: '내역 삭제',
    });
    if (!confirmed) return;

    if (isChunap) setIsSavingChunap(true);
    else setIsSaving(true);

    try {
      const res = await deleteNpsMonthlyPaymentAction(tx.id);
      if (res && 'success' in res && !res.success) {
        showToast(res.message || '삭제 중 오류가 발생했습니다.', 'error');
        return;
      }
      if (isChunap) {
        if (editingChunapId === tx.id) handleCancelEditChunap();
        showToast('선택한 추납 납입 기록이 삭제되었습니다.', 'success');
      } else {
        if (editingMonthlyId === tx.id) setEditingMonthlyId(null);
        showToast('선택한 월의 납입 기록이 삭제되었습니다.', 'success');
      }
    } catch {
      showToast('삭제 중 오류가 발생했습니다.', 'error');
    } finally {
      if (isChunap) setIsSavingChunap(false);
      else setIsSaving(false);
    }
  };

  const projectedChunapTotalMonths =
    simulation.savedChunapMonths -
    editingChunapPrevMonths +
    chunapInputPreview.months;

  return (
    <div className="space-y-6">
      {/* 1. 기저장 확정 데이터 요약 카드 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-blue-700 text-xs font-bold">
            <Landmark className="w-4 h-4" />
            <span>2. 1층 국민연금 정밀 관리 (DB 정책 실시간 연동)</span>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
            적용 정책({selectedYear}년): 보험료율 {activeRatePct}% · A값{' '}
            {activeAValue.toLocaleString()}원
          </span>
        </div>
        <h2 className="text-xl md:text-2xl font-bold text-slate-900">
          직장인 50:50 매칭 · 추납 실적 · 연기연금 실시간 계산기
        </h2>
        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
          2026년 9월까지의 기납부 원금(20,752,500원)은 그대로 보존되며, 월별 납입액과 추납 실적을 입력하면 만 65세~68세 예상 연금액을 자동 재산출합니다.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-5">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              ① 기본 저장 원금 (2026.09까지)
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
              {BASE_NPS_FIXED_PRINCIPAL.toLocaleString()}원
            </div>
            <div className="text-xs text-slate-500 mt-1">
              66개월 납부 확정 (변경 없음)
            </div>
          </div>

          <div className="bg-blue-50/50 border border-blue-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-blue-700">
              ② 2026.10 이후 추가 저장 원금
            </div>
            <div className="text-lg font-bold text-blue-800 mt-1 tabular-nums">
              +{simulation.savedExtraPrincipal.toLocaleString()}원
            </div>
            <div className="text-xs text-slate-600 mt-1 tabular-nums">
              월별 {simulation.savedMonthlyMonths}개월 + 추납{' '}
              {simulation.savedChunapMonths}개월
            </div>
          </div>

          <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-emerald-700">
              ③ 현재 누적 총 원금 ({simulation.currentTotalMonths}개월)
            </div>
            <div className="text-lg font-bold text-emerald-800 mt-1 tabular-nums">
              {simulation.currentTotalPrincipal.toLocaleString()}원
            </div>
            <div className="text-xs text-emerald-700/90 mt-1 tabular-nums">
              추납 누적: {simulation.savedChunapPrincipal.toLocaleString()}원 (
              {simulation.savedChunapMonths}개월)
            </div>
          </div>

          <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-amber-800">
              ④ 2039.08 납부종료 시 예상 총원금
            </div>
            <div className="text-lg font-bold text-amber-900 mt-1 tabular-nums">
              {simulation.finalTotalPrincipalAt60.toLocaleString()}원
            </div>
            <div className="text-xs text-slate-600 mt-1">
              남은 {simulation.futureRemainingMonths}개월간 현재 입력액 유지 가정
            </div>
          </div>
        </div>
      </div>

      {/* 2. 월별 납입금액 입력·수정 패널 */}
      <div
        ref={monthlyFormRef}
        className={`bg-white border-2 rounded-2xl p-5 md:p-6 shadow-xs space-y-5 transition ${
          editingMonthlyId !== null ? 'border-amber-400' : 'border-blue-200'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-blue-700">
              <Calculator className="w-4 h-4" />
              <span>
                {editingMonthlyId !== null
                  ? '선택한 월별 납입 내역 수정 모드'
                  : '현재 날짜 기준 전월 귀속분 입력 & 향후 납입 가정 시뮬레이터'}
              </span>
              {editingMonthlyId !== null && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                  수정 중
                </span>
              )}
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              {editingMonthlyId !== null
                ? `${targetYearMonth}분 국민연금 납입 내역 수정`
                : `전월(${targetYearMonth}) 급여 국민연금 납입액 입력 (향후 ${simulation.futureRemainingMonths}개월 지속 가정)`}
            </h3>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => {
                if (inputMode === 'total100') {
                  setEmployeePaidInput(String(employeeShare50));
                  setInputMode('employee50');
                }
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                inputMode === 'employee50'
                  ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              본인 급여공제액 (50%) 입력
            </button>
            <button
              type="button"
              onClick={() => {
                if (inputMode === 'employee50') {
                  setEmployeePaidInput(String(monthlyTotalContribution100));
                  setInputMode('total100');
                }
              }}
              className={`px-3 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                inputMode === 'total100'
                  ? 'bg-white text-emerald-700 shadow-xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              총 보험료 (100%) 입력
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              납입 대상 귀속연월 (전달 급여분)
            </label>
            <input
              type="month"
              min="2026-10"
              max="2039-08"
              value={targetYearMonth}
              onChange={(e) => setTargetYearMonth(e.target.value)}
              className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-300 text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:bg-white focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-xs font-bold text-slate-700">
                {inputMode === 'employee50'
                  ? '내 급여 공제액 (본인 50%, 원)'
                  : '공단 총 보험료 (100%, 원)'}
              </label>
              {employeeInputKoreanWon && (
                <span className="text-[11px] font-bold text-blue-700 tabular-nums">
                  {employeeInputKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={100}
              value={employeePaidInput}
              onChange={(e) => setEmployeePaidInput(e.target.value)}
              placeholder="예: 258780"
              className="w-full h-11 px-3 rounded-xl bg-white border-2 border-blue-400 text-base font-bold text-blue-800 tabular-nums focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          <div className="md:pt-[22px] flex items-center gap-2">
            <button
              type="button"
              onClick={handleSavePayment}
              disabled={isSaving || employeeShare50 <= 0}
              className={`flex-1 h-11 px-3 rounded-xl disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap ${
                editingMonthlyId !== null
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>
                {isSaving
                  ? 'DB 저장 중...'
                  : editingMonthlyId !== null
                  ? '수정 내용 저장'
                  : `${targetYearMonth}분 납입내역 DB 저장`}
              </span>
            </button>

            {editingMonthlyId !== null && (
              <button
                type="button"
                onClick={handleCancelEditMonthly}
                disabled={isSaving}
                className="h-11 px-4 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 font-bold text-sm flex items-center justify-center gap-1 shrink-0 transition cursor-pointer whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                <span>수정 취소</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <UserCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>근로자 본인 부담 (50%)</span>
            </div>
            <div className="text-base font-bold text-slate-900 mt-1 tabular-nums">
              월 {employeeShare50.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              급여명세서 국민연금 공제액
            </div>
          </div>

          <div className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <Building2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>회사(경원여객) 부담 (50%)</span>
            </div>
            <div className="text-base font-bold text-emerald-800 mt-1 tabular-nums">
              + 월 {employerShare50.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              국민연금법 제88조 사용자 의무부담
            </div>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5">
            <div className="text-xs text-blue-700 font-bold">
              공단 실제 적립 총액 (100%)
            </div>
            <div className="text-base font-bold text-blue-900 mt-1 tabular-nums">
              = 월 {monthlyTotalContribution100.toLocaleString()}원
            </div>
            <div className="text-[11px] text-blue-700/80 mt-0.5">
              내 연금 원금으로 매월 적립되는 총액
            </div>
          </div>

          <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3.5">
            <div className="text-xs font-medium text-amber-800">
              역산 기준소득월액 ({selectedYear}년 {activeRatePct}% 기준)
            </div>
            <div className="text-base font-bold text-amber-900 mt-1 tabular-nums">
              약 {estimatedStandardMonthlyIncome.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
              2039.08 예상 평균 B값:{' '}
              {simulation.projectedBValue228.toLocaleString()}원
            </div>
          </div>
        </div>
      </div>

      {/* 2-2. 국민연금 추납 입력·수정 패널 */}
      <div
        ref={chunapFormRef}
        className={`bg-white border-2 rounded-2xl p-5 md:p-6 shadow-xs space-y-4 transition ${
          editingChunapId !== null ? 'border-amber-400' : 'border-indigo-200'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-200 pb-3.5">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-indigo-700">
              <PlusCircle className="w-4 h-4" />
              <span>
                {editingChunapId !== null
                  ? '선택한 추납 납입 내역 수정 모드'
                  : '국민연금 추납(추후납부) 실적 입력'}
              </span>
              {editingChunapId !== null && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                  수정 중
                </span>
              )}
            </div>
            <h3 className="text-base font-bold text-slate-900 mt-1">
              {editingChunapId !== null
                ? `${chunapPayDate} 추납 납입 내역 수정`
                : '실제 추납한 개월수와 추납 총액수 등록 (전액 본인 부담 · 아래 ④번 시나리오에 즉시 반영)'}
            </h3>
          </div>
          <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-full tabular-nums">
            현재 추납 누적: {simulation.savedChunapMonths}개월 /{' '}
            {simulation.savedChunapPrincipal.toLocaleString()}원
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              추납 납부일자
            </label>
            <input
              type="date"
              value={chunapPayDate}
              onChange={(e) => setChunapPayDate(e.target.value)}
              className="w-full h-11 px-2.5 rounded-xl bg-slate-50 border border-slate-300 text-sm font-mono font-semibold text-slate-900 focus:outline-none focus:bg-white focus:border-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              추납 개월수 (개월)
            </label>
            <input
              type="number"
              min={1}
              max={119}
              value={chunapMonthsInput}
              onChange={(e) => setChunapMonthsInput(e.target.value)}
              placeholder="예: 7"
              className="w-full h-11 px-3 rounded-xl bg-white border-2 border-indigo-400 text-base font-bold text-indigo-800 tabular-nums focus:outline-none focus:border-indigo-600"
            />
          </div>

          <div className="md:col-span-2">
            <div className="flex items-center justify-between gap-1 mb-1.5">
              <label className="block text-xs font-bold text-slate-700">
                추납 총액 (원)
              </label>
              {chunapInputKoreanWon && (
                <span className="text-[10px] font-bold text-indigo-700 tabular-nums truncate">
                  {chunapInputKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={1000}
              value={chunapTotalInput}
              onChange={(e) => setChunapTotalInput(e.target.value)}
              placeholder="예: 3622920"
              className="w-full h-11 px-3 rounded-xl bg-white border-2 border-indigo-400 text-base font-bold text-indigo-800 tabular-nums focus:outline-none focus:border-indigo-600"
            />
          </div>

          <div
            className={editingChunapId !== null ? 'md:col-span-2' : 'md:col-span-3'}
          >
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              비고 (선택)
            </label>
            <input
              type="text"
              value={chunapMemoInput}
              onChange={(e) => setChunapMemoInput(e.target.value)}
              placeholder="예: 2027 상반기 1차 추납"
              className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-800 focus:outline-none focus:bg-white focus:border-indigo-500"
            />
          </div>

          <div
            className={`flex items-center gap-2 ${
              editingChunapId !== null ? 'md:col-span-4' : 'md:col-span-3'
            }`}
          >
            <button
              type="button"
              onClick={handleSaveChunap}
              disabled={
                isSavingChunap ||
                chunapInputPreview.months <= 0 ||
                chunapInputPreview.total <= 0
              }
              className={`flex-1 h-11 px-3 rounded-xl disabled:bg-slate-300 text-white font-bold text-sm flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap ${
                editingChunapId !== null
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : 'bg-indigo-600 hover:bg-indigo-700'
              }`}
            >
              <Save className="w-4 h-4 shrink-0" />
              <span>
                {isSavingChunap
                  ? '저장 중...'
                  : editingChunapId !== null
                  ? '수정 내용 저장'
                  : '추납 내역 DB 저장'}
              </span>
            </button>

            {editingChunapId !== null && (
              <button
                type="button"
                onClick={handleCancelEditChunap}
                disabled={isSavingChunap}
                className="h-11 px-4 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 font-bold text-sm flex items-center justify-center gap-1 shrink-0 transition cursor-pointer whitespace-nowrap"
              >
                <X className="w-4 h-4" />
                <span>수정 취소</span>
              </button>
            )}
          </div>
        </div>

        <div className="bg-indigo-50/60 border border-indigo-200/80 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-indigo-900 tabular-nums">
          <span>
            입력 환산 ({chunapInputPreview.payYear}년 요율{' '}
            {chunapInputPreview.payRatePct}% 기준):{' '}
            <strong>
              월 평균 {chunapInputPreview.perMonth.toLocaleString()}원
            </strong>{' '}
            · 역산 기준소득월액{' '}
            <strong>
              약 {chunapInputPreview.impliedIncome.toLocaleString()}원
            </strong>
          </span>
          <span className="text-indigo-700 font-semibold">
            {editingChunapId !== null
              ? `수정 반영 시 추납 총 ${projectedChunapTotalMonths}개월 인정`
              : `저장 시 추납 총 ${projectedChunapTotalMonths}개월 인정`}
          </span>
        </div>
      </div>

      {/* 3. 예상 연금액 비교표 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            <span className="tabular-nums">
              입력 금액(본인 {employeeShare50.toLocaleString()}원 / 총{' '}
              {monthlyTotalContribution100.toLocaleString()}원) 지속 납입 시 만 65세 예상 연금액
            </span>
          </h3>
          <span className="text-xs font-medium text-slate-500">
            지급 개시: 2044년 9월 (만 65세) – 종신 지급
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">산출 시나리오 구분</th>
                <th className="py-3 px-4 whitespace-nowrap">총 인정 가입기간 (지급률)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">예상 평균 B값</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">현재날짜 기준 월 수령액</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">2044년(지급시기) 명목 월액</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              <tr className="hover:bg-slate-50 transition">
                <td className="py-3.5 px-4">
                  <div className="font-semibold text-slate-800">
                    ① 기본 납부만 유지 (추납·출산크레딧 미반영)
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    기납부 66개월 + 2026.10 이후 155개월 연속 납부
                  </div>
                </td>
                <td className="py-3.5 px-4 text-slate-700 font-medium tabular-nums whitespace-nowrap">
                  221개월 (92.083%)
                </td>
                <td className="py-3.5 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                  {simulation.projectedBValue221.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                  월 {simulation.monthly221RealExact.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-blue-700 tabular-nums whitespace-nowrap">
                  월 {simulation.monthly221Nominal2044.toLocaleString()}원
                </td>
              </tr>

              <tr className="bg-emerald-50/70 hover:bg-emerald-50 transition">
                <td className="py-3.5 px-4">
                  <div className="font-bold text-emerald-900">
                    ② 240개월 완성 A (입력 금액 고정 유지 기준)
                  </div>
                  <div className="text-xs text-emerald-800/80 mt-0.5">
                    기본 221개월 + 둘째 출산크레딧 12개월 + 2027 상반기 추납 7개월
                  </div>
                </td>
                <td className="py-3.5 px-4 text-emerald-700 font-bold tabular-nums whitespace-nowrap">
                  240개월 (100.0%)
                </td>
                <td className="py-3.5 px-4 text-right text-slate-800 font-medium tabular-nums whitespace-nowrap">
                  {simulation.projectedBValue228.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-blue-800 text-base tabular-nums whitespace-nowrap">
                  월 {simulation.monthly240RealA.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-emerald-800 text-base tabular-nums whitespace-nowrap">
                  월 {simulation.monthly240NominalA.toLocaleString()}원
                </td>
              </tr>

              <tr className="hover:bg-slate-50 transition">
                <td className="py-3.5 px-4">
                  <div className="font-semibold text-amber-900">
                    ③ 240개월 완성 B (향후 급여 연 2% 상승 반영)
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    현재 입력 금액에서 매년 급여·기준소득이 2%씩 인상될 경우
                  </div>
                </td>
                <td className="py-3.5 px-4 text-amber-800 font-bold tabular-nums whitespace-nowrap">
                  240개월 (100.0%)
                </td>
                <td className="py-3.5 px-4 text-right text-slate-600 whitespace-nowrap">
                  연 2% 상승 반영
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-amber-800 text-base tabular-nums whitespace-nowrap">
                  월 {simulation.monthly240RealB.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-emerald-700 text-base tabular-nums whitespace-nowrap">
                  월 {simulation.monthly240NominalB.toLocaleString()}원
                </td>
              </tr>

              <tr className="bg-indigo-50/70 hover:bg-indigo-50 transition">
                <td className="py-3.5 px-4">
                  <div className="font-bold text-indigo-900">
                    ④ 실제 추납 실적 반영 ({simulation.savedChunapMonths}개월 ·{' '}
                    {simulation.savedChunapPrincipal.toLocaleString()}원 납부)
                  </div>
                  <div className="text-xs text-indigo-800/80 mt-0.5">
                    {simulation.savedChunapMonths > 0
                      ? `기본 221개월 + 출산크레딧 12개월 + 실제 저장 추납 ${simulation.savedChunapMonths}개월 반영`
                      : '아직 저장된 추납 내역 없음 (기본 221개월 + 출산크레딧 12개월 기준 · 추납 저장 시 자동 갱신)'}
                  </div>
                </td>
                <td className="py-3.5 px-4 text-indigo-700 font-bold tabular-nums whitespace-nowrap">
                  {simulation.actualRecognizedMonths}개월 (
                  {simulation.actualPayRatioPct}%)
                </td>
                <td className="py-3.5 px-4 text-right text-slate-800 font-medium tabular-nums whitespace-nowrap">
                  {simulation.projectedBValueActual.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-indigo-800 text-base tabular-nums whitespace-nowrap">
                  월 {simulation.monthlyActualReal.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-emerald-800 text-base tabular-nums whitespace-nowrap">
                  월 {simulation.monthlyActualNominal.toLocaleString()}원
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 3-2. 지급개시 지연(연기연금) 시뮬레이션 표 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600" />
              <span>
                지급개시 지연(연기연금) 시 예상 연금액 비교 (최대 3년 · 연 +7.2% 가산)
              </span>
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              국민연금법 제62조에 따라 수령을 1년 늦출 때마다 월 0.6%(연 7.2%)가 평생 가산됩니다.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
            {(
              [
                { key: 'base221', label: '① 기본(221개월)' },
                { key: 'plan240A', label: '② 240개월 A' },
                { key: 'plan240B', label: '③ 240개월 B' },
                { key: 'actualChunap', label: '④ 실제 추납' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setDeferralScenario(opt.key)}
                className={`px-2.5 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                  deferralScenario === opt.key
                    ? 'bg-white text-blue-700 shadow-xs border border-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">수령 시기 구분</th>
                <th className="py-3 px-4 whitespace-nowrap">지급 개시년월 (연령)</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">연기 가산율</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">
                  현재가치 월 수령액 (만 65세 대비)
                </th>
                <th className="py-3 px-4 text-right whitespace-nowrap">개시 시점 명목 월액</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">누적 손익분기</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {deferralRows.map((row) => (
                <tr
                  key={row.delayYears}
                  className={
                    row.delayYears === 0
                      ? 'bg-slate-50/70 font-medium'
                      : 'hover:bg-amber-50/40 transition'
                  }
                >
                  <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                    {row.delayYears === 0
                      ? '정상 수령 (지연 없음)'
                      : `${row.delayYears}년 지연 수령`}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                    {row.startYm} (만 {row.startAge}세)
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                    <span
                      className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${
                        row.delayYears === 0
                          ? 'bg-slate-100 text-slate-600'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {row.delayYears === 0
                        ? '기준 (0%)'
                        : `+${row.bonusRatePct}%`}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                    <span className="font-bold text-blue-800 text-sm md:text-base">
                      월 {row.monthlyReal.toLocaleString()}원
                    </span>
                    {row.delayYears > 0 && (
                      <span className="block text-[11px] font-semibold text-emerald-700">
                        (+월 {row.diffReal.toLocaleString()}원)
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-emerald-800 text-sm md:text-base tabular-nums whitespace-nowrap">
                    월 {row.monthlyNominal.toLocaleString()}원
                  </td>
                  <td className="py-3 px-4 text-right text-xs text-slate-600 tabular-nums whitespace-nowrap">
                    {row.breakEvenAge
                      ? `만 ${row.breakEvenAge}세 이후 유리`
                      : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. 추납 납입 저장 내역 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-indigo-600" />
            <span>국민연금 추납 납입 저장 내역</span>
          </h3>
          <span className="text-xs font-semibold text-indigo-700 tabular-nums">
            총 {chunapTransactions.length}건 · {simulation.savedChunapMonths}개월 ·{' '}
            {simulation.savedChunapPrincipal.toLocaleString()}원
          </span>
        </div>

        {chunapTransactions.length === 0 ? (
          <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs md:text-sm text-slate-600">
            아직 저장된 추납 납입 내역이 없습니다. 위{' '}
            <span className="text-indigo-700 font-bold">
              [국민연금 추납 실적 입력]
            </span>
            에서 개월수와 총액수를 입력해 저장해 보세요.
          </div>
        ) : (
          <>
            <div className="md:hidden text-[11px] text-slate-400 text-right -mb-2">
              ← 표를 좌우로 스크롤할 수 있습니다 (우측 관리 버튼 고정)
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs md:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">납부일자</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">추납 개월수</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">추납 총액</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">월 환산 보험료</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">역산 기준소득월액</th>
                    <th className="py-3 px-4 whitespace-nowrap">비고</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap sticky right-0 bg-slate-50 border-l border-slate-200/80">
                      관리
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 bg-white">
                  {chunapTransactions.map((tx) => {
                    const totalAmt = Number(tx.amount_krw);
                    const months = parseChunapMonths(tx);
                    const perMonth = months > 0 ? Math.round(totalAmt / months) : 0;
                    const dateStr = formatTxDate(tx.tx_date);
                    const txYear = Number(dateStr.slice(0, 4)) || 2026;
                    const txRate =
                      getPolicyValue(
                        policyRules,
                        'NPS_CONTRIBUTION_RATE',
                        txYear,
                        9.5
                      ) / 100;
                    const impliedIncome =
                      perMonth > 0 && txRate > 0
                        ? Math.round(perMonth / txRate)
                        : 0;
                    const isEditing = editingChunapId === tx.id;

                    return (
                      <tr
                        key={tx.id}
                        className={`transition ${
                          isEditing ? 'bg-amber-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono font-bold text-indigo-700 whitespace-nowrap">
                          {dateStr}
                          {isEditing && (
                            <span className="ml-1.5 text-[10px] font-sans px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                              수정중
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {months}개월
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-indigo-800 tabular-nums whitespace-nowrap">
                          {totalAmt.toLocaleString()}원
                        </td>
                        <td className="py-3 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                          월 {perMonth.toLocaleString()}원
                        </td>
                        <td className="py-3 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                          약 {impliedIncome.toLocaleString()}원
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 min-w-[140px]">
                          {tx.memo}
                        </td>
                        <td
                          className={`py-3 px-4 sticky right-0 border-l border-slate-200/80 ${
                            isEditing ? 'bg-amber-50' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditChunap(tx)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 transition cursor-pointer"
                              title="수정"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(tx, true)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                              title="삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* 5. 월별 실제 납입 원장 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-blue-600" />
            <span>
              2026년 10월분 이후 월별 납입 저장 내역 (기준: 2026.09까지 20,752,500원 고정)
            </span>
          </h3>
          <span className="text-xs font-semibold text-slate-500">
            총 {monthlyTransactions.length}개월 추가 기록됨
          </span>
        </div>

        {monthlyTransactions.length === 0 ? (
          <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs md:text-sm text-slate-600">
            아직 2026년 10월 이후 추가로 저장된 월별 납입 내역이 없습니다. 위 입력칸에서{' '}
            <span className="text-blue-700 font-bold">{targetYearMonth}분</span> 금액을 확인하고{' '}
            <span className="text-blue-700 font-bold">[DB 저장]</span> 버튼을 눌러 기록을 시작해 보세요.
          </div>
        ) : (
          <>
            <LedgerFilterBar
              years={monthlyAvailableYears}
              selectedYear={effectiveMonthlyYear}
              onYearChange={handleMonthlyYearChange}
              showRecentOnly={showRecentMonthlyOnly}
              onToggleRecentOnly={setShowRecentMonthlyOnly}
              totalCount={yearFilteredMonthlyTxs.length}
              visibleCount={displayedMonthlyTxs.length}
              accent="blue"
            />
            <div className="md:hidden text-[11px] text-slate-400 text-right -mb-2">
              ← 표를 좌우로 스크롤할 수 있습니다 (우측 관리 버튼 고정)
            </div>
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs md:text-sm">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">귀속연월</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">본인 부담금 (50%)</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">회사 부담금 (50%)</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">공단 총 납입액 (100%)</th>
                    <th className="py-3 px-4 whitespace-nowrap">비고</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap sticky right-0 bg-slate-50 border-l border-slate-200/80">
                      관리
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 bg-white">
                  {displayedMonthlyTxs.map((tx) => {
                    const totalAmt = Number(tx.amount_krw);
                    const halfAmt = Math.round(totalAmt / 2);
                    const ym = formatTxDate(tx.tx_date).slice(0, 7);
                    const isEditing = editingMonthlyId === tx.id;

                    return (
                      <tr
                        key={tx.id}
                        className={`transition ${
                          isEditing ? 'bg-amber-50' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono font-bold text-blue-700 whitespace-nowrap">
                          {ym}분
                          {isEditing && (
                            <span className="ml-1.5 text-[10px] font-sans px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                              수정중
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                          {halfAmt.toLocaleString()}원
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                          +{halfAmt.toLocaleString()}원
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                          {totalAmt.toLocaleString()}원
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 min-w-[160px]">
                          {tx.memo}
                        </td>
                        <td
                          className={`py-3 px-4 sticky right-0 border-l border-slate-200/80 ${
                            isEditing ? 'bg-amber-50' : 'bg-white'
                          }`}
                        >
                          <div className="flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleEditMonthly(tx)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 transition cursor-pointer"
                              title="수정"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeletePayment(tx, false)}
                              className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                              title="삭제"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>

                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <tr>
                    <td className="py-3.5 px-4 text-xs md:text-sm whitespace-nowrap">
                      {effectiveMonthlyYear === 'ALL'
                        ? '월별 납입 원장 합계'
                        : `${effectiveMonthlyYear}년 월별 납입 합계`}{' '}
                      ({yearFilteredMonthlyTxs.length}개월)
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-800 tabular-nums whitespace-nowrap">
                      {filteredMonthlyTotals.employee50.toLocaleString()}원
                    </td>
                    <td className="py-3.5 px-4 text-right text-emerald-700 tabular-nums whitespace-nowrap">
                      +{filteredMonthlyTotals.employer50.toLocaleString()}원
                    </td>
                    <td className="py-3.5 px-4 text-right text-sm md:text-base text-blue-900 tabular-nums whitespace-nowrap">
                      {filteredMonthlyTotals.total100.toLocaleString()}원
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                      월 평균 {filteredMonthlyTotals.avgMonthly100.toLocaleString()}원
                      (본인+회사)
                    </td>
                    <td className="py-3.5 px-4 sticky right-0 bg-slate-100 border-l border-slate-200/80" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  HeartHandshake,
  CalendarClock,
  TrendingUp,
  SlidersHorizontal,
  Save,
  Pencil,
  Trash2,
  X,
  RotateCcw,
  ShieldCheck,
  AlertTriangle,
  ReceiptText,
  ArrowUpRight,
  Clock,
  Download,
  Percent,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { SpouseUnitChangeRow, PolicyRuleRow } from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';
import {
  SPOUSE_SCENARIOS,
  SpouseScenarioKey,
  ReinvestMode,
  PrivatePensionTaxMode,
  KTC_BASE_UNITS,
  KTC_MAX_UNITS,
  KTC_UNIT_PRICE_KRW,
  KTC_BASE_BALANCE_OCT2026,
  KTC_BASE_PRINCIPAL_OCT2026,
  KTC_DEFAULT_INSTALLMENT_RATE_PCT,
  formatYmDot,
  simulateSpouseScenario,
} from '@/lib/spousePensionUtils';
import {
  saveSpouseUnitChangeAction,
  deleteSpouseUnitChangeAction,
} from '@/app/actions/spousePension';
import { usePersistentState } from '@/lib/usePersistentState';
import { useLedgerFilter } from '@/lib/useLedgerFilter';
import { formatKoreanWon, formatEokMan } from '@/lib/txUtils';
import { exportSpouseUnitChangesCsv } from '@/lib/csvExport';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';
import LedgerFilterBar from '@/components/common/LedgerFilterBar';

interface SpousePensionTabProps {
  spouseUnitChanges: SpouseUnitChangeRow[];
  policyRules?: PolicyRuleRow[];
}

const KEY_SCHEDULE_YEARS = new Set([1, 5, 10, 15, 20, 25, 30]);
const KTC_RATE_PRESETS = [4.0, 4.5, 5.0, 5.5] as const;

const getSpouseRowYear = (row: SpouseUnitChangeRow) =>
  row.effective_ym.slice(0, 4);

function getNextYm(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const nextDt = new Date(y, m, 1);
  const next = `${nextDt.getFullYear()}-${String(
    nextDt.getMonth() + 1
  ).padStart(2, '0')}`;
  return next > '2036-10' ? '2036-10' : next;
}

function getDefaultNextYm(changes: SpouseUnitChangeRow[]): string {
  const now = new Date();
  const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0'
  )}`;

  if (changes.length === 0) {
    return currentYm < '2026-12' ? '2026-12' : currentYm;
  }

  const sortedYms = changes.map((c) => c.effective_ym).sort();
  const latestYm = sortedYms[sortedYms.length - 1];
  return getNextYm(latestYm);
}

export default function SpousePensionTab({
  spouseUnitChanges,
  policyRules = [],
}: SpousePensionTabProps) {
  const { showToast, confirmDelete } = useUiFeedback();
  const unitFormRef = useRef<HTMLDivElement>(null);
  const currentYear = new Date().getFullYear();
  const policyTargetYear = Math.max(currentYear, 2044);

  // DB 정책(KTC_SAVINGS_RATE)에서 교직원공제회 최신 연복리 급여율 자동 조회 (미래 시행 확정분 포함)
  const dbKtcRatePct = getPolicyValue(
    policyRules,
    'KTC_SAVINGS_RATE',
    policyTargetYear,
    KTC_DEFAULT_INSTALLMENT_RATE_PCT
  );

  // 시뮬레이터 설정 (1번 총연금 탭과 동일 키 공유 · 영구 저장)
  const [selectedScenarioKey, setSelectedScenarioKey] =
    usePersistentState<SpouseScenarioKey>(
      'retire_sim_spouse_scenario',
      'mid2033'
    );
  const [reinvestMode, setReinvestMode] = usePersistentState<ReinvestMode>(
    'retire_sim_spouse_reinvest_mode',
    'modeB2'
  );
  const [reinvestReturnPct, setReinvestReturnPct] = usePersistentState<number>(
    'retire_sim_spouse_reinvest_return',
    6.0
  );
  const [tpsTaxMode, setTpsTaxMode] = usePersistentState<PrivatePensionTaxMode>(
    'retire_sim_spouse_tps_tax',
    'progressive'
  );
  // null이면 DB 최신 금리(dbKtcRatePct) 자동 추종, 숫자면 스트레스 테스트용 수동 오버라이드
  const [ktcRateOverride, setKtcRateOverride] = usePersistentState<
    number | null
  >('retire_sim_spouse_ktc_rate_override', null);
  const [showFullSchedule, setShowFullSchedule] = useState<boolean>(false);

  const ktcInstallmentRatePct =
    ktcRateOverride !== null ? ktcRateOverride : dbKtcRatePct;
  const isCustomKtcRate =
    ktcRateOverride !== null && Math.abs(ktcRateOverride - dbKtcRatePct) >= 0.01;

  const handleChangeKtcRate = (nextRate: number) => {
    if (Math.abs(nextRate - dbKtcRatePct) < 0.01) {
      setKtcRateOverride(null);
    } else {
      setKtcRateOverride(nextRate);
    }
  };

  const sortedChronological = useMemo(
    () =>
      [...spouseUnitChanges].sort((a, b) =>
        a.effective_ym.localeCompare(b.effective_ym)
      ),
    [spouseUnitChanges]
  );

  const currentAppliedUnits = useMemo(() => {
    if (sortedChronological.length === 0) return KTC_BASE_UNITS;
    return sortedChronological[sortedChronological.length - 1].total_units;
  }, [sortedChronological]);

  const currentMonthlyKrw = currentAppliedUnits * KTC_UNIT_PRICE_KRW;
  const totalAddedUnits = currentAppliedUnits - KTC_BASE_UNITS;
  const remainingUnitsToMax = Math.max(0, KTC_MAX_UNITS - currentAppliedUnits);
  const unitProgressPct = Math.min(
    100,
    Math.max(
      0,
      ((currentAppliedUnits - KTC_BASE_UNITS) /
        (KTC_MAX_UNITS - KTC_BASE_UNITS)) *
        100
    )
  );

  // 구좌 증설 입력·수정 폼 상태
  const [editingId, setEditingId] = useState<number | null>(null);
  const [inputMode, setInputMode] = useState<'add' | 'total'>('add');
  const [effectiveYm, setEffectiveYm] = useState<string>(() =>
    getDefaultNextYm(spouseUnitChanges)
  );
  const [unitsInput, setUnitsInput] = useState<string>('50');
  const [memoInput, setMemoInput] = useState<string>('');
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // 공용 원장 연도 필터 훅
  const {
    availableYears,
    effectiveYear,
    yearFilteredItems: yearFilteredRows,
    displayedItems: displayedRows,
    showRecentOnly,
    setShowRecentOnly,
    handleYearChange,
  } = useLedgerFilter(spouseUnitChanges, getSpouseRowYear);

  // 3대 은퇴 시나리오 실시간 계산 (적립기=DB 최신 금리, 수령기=DB 최신 금리 또는 스트레스 테스트 금리)
  const scenarioResults = useMemo(
    () =>
      SPOUSE_SCENARIOS.map((meta) =>
        simulateSpouseScenario({
          meta,
          unitChanges: spouseUnitChanges,
          reinvestMode,
          reinvestReturnPct,
          tpsTaxMode,
          ktcAccumRatePct: dbKtcRatePct,
          ktcInstallmentRatePct,
        })
      ),
    [
      spouseUnitChanges,
      reinvestMode,
      reinvestReturnPct,
      tpsTaxMode,
      dbKtcRatePct,
      ktcInstallmentRatePct,
    ]
  );

  const activeSim = useMemo(
    () =>
      scenarioResults.find((s) => s.meta.key === selectedScenarioKey) ||
      scenarioResults[1],
    [scenarioResults, selectedScenarioKey]
  );

  // 1–30년 차 원금·이자·잔여원금 스케줄 요약 및 펼침 처리
  const displayedSchedule = useMemo(() => {
    const all = activeSim.ktcActualSchedule.yearlySchedule;
    return showFullSchedule
      ? all
      : all.filter((row) => KEY_SCHEDULE_YEARS.has(row.yearIndex));
  }, [activeSim.ktcActualSchedule.yearlySchedule, showFullSchedule]);

  const scheduleTotals = useMemo(() => {
    const all = activeSim.ktcActualSchedule.yearlySchedule;
    return all.reduce(
      (acc, r) => ({
        gross: acc.gross + r.annualGrossKrw,
        principal: acc.principal + r.annualPrincipalKrw,
        interest: acc.interest + r.annualInterestKrw,
        tax: acc.tax + r.annualTaxKrw,
        net: acc.net + r.annualNetKrw,
      }),
      { gross: 0, principal: 0, interest: 0, tax: 0, net: 0 }
    );
  }, [activeSim.ktcActualSchedule.yearlySchedule]);

  const year10RemainKrw =
    activeSim.ktcActualSchedule.yearlySchedule[9]?.endBalanceKrw || 0;
  const year15RemainKrw =
    activeSim.ktcActualSchedule.yearlySchedule[14]?.endBalanceKrw || 0;

  // 입력 폼 실시간 환산
  const formBaseUnits = useMemo(() => {
    if (editingId === null) return currentAppliedUnits;
    const prevRecords = sortedChronological.filter(
      (r) => r.id !== editingId && r.effective_ym < effectiveYm
    );
    if (prevRecords.length === 0) return KTC_BASE_UNITS;
    return prevRecords[prevRecords.length - 1].total_units;
  }, [editingId, currentAppliedUnits, sortedChronological, effectiveYm]);

  const parsedInputNum = Math.round(Number(unitsInput) || 0);
  const previewTotalUnits =
    inputMode === 'add'
      ? Math.min(KTC_MAX_UNITS, Math.max(0, formBaseUnits + parsedInputNum))
      : Math.min(KTC_MAX_UNITS, Math.max(0, parsedInputNum));
  const previewAddedUnits = previewTotalUnits - formBaseUnits;
  const previewMonthlyKrw = previewTotalUnits * KTC_UNIT_PRICE_KRW;
  const previewMonthlyKoreanWon = formatKoreanWon(previewMonthlyKrw);

  const handleResetSim = () => {
    setSelectedScenarioKey('mid2033');
    setReinvestMode('modeB2');
    setReinvestReturnPct(6.0);
    setTpsTaxMode('progressive');
    setKtcRateOverride(null);
    showToast(
      `배우자 시뮬레이터를 DB 최신 기준(공제회 연 ${dbKtcRatePct.toFixed(2)}%)으로 복원했습니다.`,
      'info'
    );
  };

  const resetUnitForm = (overrideNextYm?: string, savedTotalUnits?: number) => {
    setEditingId(null);
    setInputMode('add');
    setEffectiveYm(overrideNextYm ?? getDefaultNextYm(spouseUnitChanges));
    const remainAfter =
      savedTotalUnits !== undefined
        ? Math.max(0, KTC_MAX_UNITS - savedTotalUnits)
        : remainingUnitsToMax;
    setUnitsInput(remainAfter > 0 ? String(Math.min(50, remainAfter)) : '0');
    setMemoInput('');
  };

  const handleEditRow = (row: SpouseUnitChangeRow) => {
    setEditingId(row.id);
    setInputMode('total');
    setEffectiveYm(row.effective_ym);
    setUnitsInput(String(row.total_units));
    setMemoInput(row.memo || '');
    unitFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSaveUnitChange = async () => {
    if (isSaving || previewTotalUnits < 1 || previewTotalUnits > KTC_MAX_UNITS) {
      return;
    }
    const isNewEntry = editingId === null;
    const savedYm = effectiveYm;
    const savedUnits = previewTotalUnits;

    setIsSaving(true);
    try {
      const res = await saveSpouseUnitChangeAction({
        id: editingId ?? undefined,
        effectiveYm: savedYm,
        totalUnits: savedUnits,
        memo: memoInput,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) {
        if (isNewEntry) {
          resetUnitForm(getNextYm(savedYm), savedUnits);
        } else {
          resetUnitForm();
        }
      }
    } catch {
      showToast('구좌 증설 내역 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteRow = async (row: SpouseUnitChangeRow) => {
    if (isSaving) return;
    const confirmed = await confirmDelete({
      title: '구좌 증설 내역을 삭제할까요?',
      description: `${row.effective_ym} · ${row.total_units.toLocaleString()}구좌 (월 ${Number(
        row.monthly_amount_krw
      ).toLocaleString()}원) 기록을 DB에서 영구 삭제합니다.`,
      confirmLabel: '이력 삭제',
    });
    if (!confirmed) return;

    setIsSaving(true);
    try {
      const res = await deleteSpouseUnitChangeAction(row.id);
      showToast(res.message, res.success ? 'success' : 'error');
      if (editingId === row.id) resetUnitForm();
    } catch {
      showToast('구좌 증설 내역 삭제 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCsv = () => {
    if (spouseUnitChanges.length === 0) {
      showToast('백업할 구좌 증설 내역이 없습니다.', 'info');
      return;
    }
    exportSpouseUnitChangesCsv(spouseUnitChanges);
    showToast(
      `배우자 구좌 증설 이력 ${spouseUnitChanges.length}건을 CSV 파일로 내려받았습니다.`,
      'success'
    );
  };

  const selectedReinvestDraw =
    reinvestMode === 'modeB2'
      ? activeSim.reinvestMonthlyDrawB2Krw
      : reinvestMode === 'modeB1'
      ? activeSim.reinvestMonthlyDrawB1Krw
      : 0;

  const selectedReinvestCorpus =
    reinvestMode === 'modeB2'
      ? activeSim.reinvestCorpusB2Krw
      : reinvestMode === 'modeB1'
      ? activeSim.reinvestCorpusB1Krw
      : 0;

  return (
    <div className="space-y-6">
      {/* 1. 상단 배우자 요약 & 2,100 → 2,500구좌 증설 진행률 카드 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-rose-700 text-xs font-bold">
              <HeartHandshake className="w-4 h-4" />
              <span>
                7. 배우자 연금 통합 관리 (1979.08.25생 · 사학연금 · 교직원공제회 장기저축급여)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 tabular-nums">
                DB 정책 연동: 공제회 연 {dbKtcRatePct.toFixed(2)}%
              </span>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 tabular-nums">
                만 50세(분할자격): 2029.08.25 · 사학연금 개시: 2041.08
              </span>
            </div>
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-900">
            사학연금(만 62세 종신) · 교직원공제회 30년 분할급여 · 구좌 증설 시뮬레이터
          </h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            2026년 10월 확정 적립금({KTC_BASE_BALANCE_OCT2026.toLocaleString()}원 · 원금{' '}
            {KTC_BASE_PRINCIPAL_OCT2026.toLocaleString()}원)과 정책 DB의 교직원공제회 급여율(연{' '}
            {dbKtcRatePct.toFixed(2)}%)을 연동해, 월별 구좌 증설 실적 및 변동금리에 따른 월 연금과 30년 상환 스케줄을 자동 산출합니다.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              ① 현재 장기저축 적용 구좌
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
              {currentAppliedUnits.toLocaleString()}구좌{' '}
              <span className="text-xs font-semibold text-slate-500">
                / 2,500
              </span>
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              월 {currentMonthlyKrw.toLocaleString()}원 납입 (기준 대비{' '}
              {totalAddedUnits >= 0 ? `+${totalAddedUnits}` : totalAddedUnits}구좌)
            </div>
          </div>

          <div className="bg-blue-50/70 border border-blue-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-blue-700">
              ② {activeSim.meta.badge} 분할급여 월 실수령 (연 {ktcInstallmentRatePct.toFixed(2)}%)
            </div>
            <div className="text-lg font-bold text-blue-900 mt-1 tabular-nums">
              월 {activeSim.ktcActualSchedule.installmentMonthlyNetKrw.toLocaleString()}원
            </div>
            <div className="text-[11px] text-blue-800/80 font-semibold mt-1 tabular-nums">
              1년차 {activeSim.ktcActualSchedule.firstYearMonthlyNetKrw.toLocaleString()} → 30년차{' '}
              {activeSim.ktcActualSchedule.lastYearMonthlyNetKrw.toLocaleString()}원
            </div>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-emerald-700">
              ③ 만 62세– 황금기 월 합산 연금
            </div>
            <div className="text-lg font-bold text-emerald-900 mt-1 tabular-nums">
              월 {activeSim.phase2MonthlyNetKrw.toLocaleString()}원
            </div>
            <div className="text-[11px] text-emerald-800/80 font-semibold mt-1 tabular-nums">
              사학 {activeSim.tpsMonthlyNetKrw.toLocaleString()} + 분할{' '}
              {activeSim.ktcActualSchedule.installmentMonthlyNetKrw.toLocaleString()}
              {selectedReinvestDraw > 0
                ? ` + 재투자 ${selectedReinvestDraw.toLocaleString()}`
                : ''}
            </div>
          </div>

          <div className="bg-rose-50/70 border border-rose-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-rose-700">
              ④ 분할 종료 후– 종신 월 연금
            </div>
            <div className="text-lg font-bold text-rose-900 mt-1 tabular-nums">
              월 {activeSim.phase3MonthlyNetKrw.toLocaleString()}원
            </div>
            <div className="text-[11px] text-rose-800/80 font-semibold mt-1 tabular-nums">
              {activeSim.meta.installmentEndAgeLabel} 이후 평생 (사학 종신
              {selectedReinvestDraw > 0 ? ' + 재투자 원금보존' : ''})
            </div>
          </div>
        </div>

        {/* 2,100 → 2,500구좌 증설 진행률 바 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800">
              장기저축 구좌 증설 진행률 (2,100구좌 출발 → 목표 2,500구좌 · +400구좌)
            </span>
            <span className="font-bold text-rose-700 tabular-nums">
              {totalAddedUnits >= 0 ? `+${totalAddedUnits}` : totalAddedUnits} /
              +400구좌 ({unitProgressPct.toFixed(1)}%)
            </span>
          </div>
          <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-rose-600 transition-all duration-300"
              style={{ width: `${unitProgressPct}%` }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
            <span>
              현재 적용:{' '}
              <strong>
                {currentAppliedUnits.toLocaleString()}구좌 (월{' '}
                {currentMonthlyKrw.toLocaleString()}원)
              </strong>{' '}
              · 최대 한도까지 잔여:{' '}
              <strong className="text-rose-700">
                {remainingUnitsToMax.toLocaleString()}구좌 (월 +
                {(remainingUnitsToMax * KTC_UNIT_PRICE_KRW).toLocaleString()}원
                여력)
              </strong>
            </span>
            <span className="font-semibold text-emerald-700">
              {totalAddedUnits > 0
                ? `${activeSim.meta.badge} 기준 기존 대비 분할급여 +월 ${activeSim.deltaMonthlyNetFrom2100.toLocaleString()}원 상승 중`
                : '아래에서 매월 증설 구좌를 입력하면 연금 변화가 실시간 반영됩니다'}
            </span>
          </div>
        </div>
      </div>

      {/* 2. 은퇴시점별(3대 시나리오) 월 연금 · 수령종료 나이 통합 비교 */}
      <div className="bg-white border-2 border-blue-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-blue-700">
              <SlidersHorizontal className="w-4 h-4" />
              <span>
                은퇴시점별 월 연금 · 수령종료 나이 통합 비교 (1번 총연금 탭 · 정책 DB 실시간 동기화)
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              3대 은퇴 시나리오 비교 ({currentAppliedUnits.toLocaleString()}구좌 · 적립{' '}
              {dbKtcRatePct.toFixed(2)}% / 분할 {ktcInstallmentRatePct.toFixed(2)}%)
            </h3>
          </div>

          <button
            type="button"
            onClick={handleResetSim}
            className="self-start md:self-auto px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>시뮬레이터 기본값</span>
          </button>
        </div>

        {/* 시뮬레이터 컨트롤 바 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                상세 분석 은퇴 시점
              </label>
              <select
                value={selectedScenarioKey}
                onChange={(e) =>
                  setSelectedScenarioKey(e.target.value as SpouseScenarioKey)
                }
                className="w-full h-9 px-2.5 rounded-lg bg-white border-2 border-blue-300 text-xs font-bold text-blue-900"
              >
                {SPOUSE_SCENARIOS.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.badge} · {s.label} ({s.retireAgeLabel})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                공백기 운용 방식 (만 62세 전)
              </label>
              <select
                value={reinvestMode}
                onChange={(e) => setReinvestMode(e.target.value as ReinvestMode)}
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-800"
              >
                <option value="modeA">모드 A · 분할급여 즉시 생활비 소비</option>
                <option value="modeB1">모드 B-1 · 분할급여 단독 절세 재투자</option>
                <option value="modeB2">
                  모드 B-2 · 분할+퇴직수당 통합 재투자 (권장)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                공백기 재투자 수익률:{' '}
                <span className="text-emerald-700">
                  연 {reinvestReturnPct.toFixed(1)}%
                </span>
              </label>
              <div className="flex items-center gap-1.5 mt-1">
                {[5.0, 6.0, 7.5].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setReinvestReturnPct(rate)}
                    className={`flex-1 h-8 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                      reinvestReturnPct === rate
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
                사학연금 원천징수 세율 기준
              </label>
              <select
                value={tpsTaxMode}
                onChange={(e) =>
                  setTpsTaxMode(e.target.value as PrivatePensionTaxMode)
                }
                className="w-full h-9 px-2.5 rounded-lg bg-white border border-slate-300 text-xs font-bold text-slate-800"
              >
                <option value="progressive">누진 간이세액표 (6.23–7.98% · 보수적)</option>
                <option value="flat524">현행 단일세율 유지 (5.24%)</option>
              </select>
            </div>
          </div>

          {/* 공제회 분할급여 변동금리 슬라이더 & 프리셋 */}
          <div className="pt-3.5 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-3 items-center">
            <div className="lg:col-span-4">
              <div className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-blue-800">
                <Percent className="w-3.5 h-3.5 text-blue-600" />
                <span>공제회 분할급여 변동금리 스트레스 테스트</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                적립기(정책 DB 연 {dbKtcRatePct.toFixed(2)}%)는 승인 시 자동 반영되며, 아래에서 수령기 30년 분할급여율을 시뮬레이션합니다.
              </p>
            </div>

            <div className="lg:col-span-5">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
                <span>적용 분할급여율 (연 3.50% – 6.00%)</span>
                <span className="text-blue-700 tabular-nums">
                  연 {ktcInstallmentRatePct.toFixed(2)}%
                  {!isCustomKtcRate ? ' (DB 최신 연동)' : ' (수동 테스트)'}
                </span>
              </div>
              <input
                type="range"
                min={3.5}
                max={6.0}
                step={0.1}
                value={ktcInstallmentRatePct}
                onChange={(e) => handleChangeKtcRate(Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>

            <div className="lg:col-span-3 flex flex-wrap items-center gap-1.5">
              {KTC_RATE_PRESETS.map((rate) => {
                const active = Math.abs(ktcInstallmentRatePct - rate) < 0.01;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => handleChangeKtcRate(rate)}
                    className={`flex-1 h-8 rounded-lg text-[11px] font-bold border transition cursor-pointer tabular-nums ${
                      active
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white text-slate-600 border-slate-300 hover:bg-blue-50'
                    }`}
                  >
                    {rate.toFixed(1)}%
                  </button>
                );
              })}
              {isCustomKtcRate && (
                <button
                  type="button"
                  onClick={() => setKtcRateOverride(null)}
                  className="w-full h-7 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold transition cursor-pointer"
                >
                  DB 최신 기준({dbKtcRatePct.toFixed(2)}%) 복원
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 3대 은퇴 시나리오 통합 비교 테이블 */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-3.5 whitespace-nowrap">은퇴 시점 (만 나이)</th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">
                  공제회 30년 분할급여
                  <span className="block text-[10px] font-normal text-slate-400">
                    연 {ktcInstallmentRatePct.toFixed(2)}% · 수령종료 나이
                  </span>
                </th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">
                  사학연금 (2041.08–)
                  <span className="block text-[10px] font-normal text-slate-400">
                    만 62세 개시 · 종신
                  </span>
                </th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">
                  제2구간 (황금기)
                  <span className="block text-[10px] font-normal text-slate-400">
                    만 62세 – 분할종료
                  </span>
                </th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">
                  제3구간 (초고령기)
                  <span className="block text-[10px] font-normal text-slate-400">
                    분할종료 후 – 종신
                  </span>
                </th>
                <th className="py-3 px-3.5 text-right whitespace-nowrap">
                  100세 / 110세 총 자산가치
                  <span className="block text-[10px] font-normal text-slate-400">
                    선택 모드 불변가치
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {scenarioResults.map((sim) => {
                const isSelected = sim.meta.key === selectedScenarioKey;
                return (
                  <tr
                    key={sim.meta.key}
                    onClick={() => setSelectedScenarioKey(sim.meta.key)}
                    className={`cursor-pointer transition ${
                      isSelected
                        ? 'bg-blue-50/75 font-semibold'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-3.5 px-3.5 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-slate-900">
                          {sim.meta.badge} {formatYmDot(sim.meta.retireYm)}
                        </span>
                        {isSelected && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-600 text-white font-bold">
                            선택됨
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {sim.meta.retireAgeLabel} 퇴직 · 사학{' '}
                        {sim.meta.tpsTotalMonths}개월
                      </div>
                    </td>

                    <td className="py-3.5 px-3.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-blue-800">
                        월{' '}
                        {sim.ktcActualSchedule.installmentMonthlyNetKrw.toLocaleString()}
                        원
                      </div>
                      <div className="text-[11px] font-semibold text-amber-800">
                        {sim.meta.installmentEndAgeLabel} 종료 (
                        {formatYmDot(sim.meta.installmentEndYm)})
                      </div>
                    </td>

                    <td className="py-3.5 px-3.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-slate-900">
                        월 {sim.tpsMonthlyNetKrw.toLocaleString()}원
                      </div>
                      <div className="text-[11px] text-emerald-700 font-semibold">
                        종신 지급 · 수당 {formatEokMan(sim.meta.tpsRetireAllowanceKrw)}
                      </div>
                    </td>

                    <td className="py-3.5 px-3.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-emerald-800 text-sm md:text-base">
                        월 {sim.phase2MonthlyNetKrw.toLocaleString()}원
                      </div>
                      <div className="text-[11px] text-slate-500">
                        만 62세 – {sim.meta.installmentEndAgeLabel} (
                        {sim.meta.phase2Months}개월)
                      </div>
                    </td>

                    <td className="py-3.5 px-3.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-rose-800 text-sm md:text-base">
                        월 {sim.phase3MonthlyNetKrw.toLocaleString()}원
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {sim.meta.installmentEndAgeLabel} – 종신
                      </div>
                    </td>

                    <td className="py-3.5 px-3.5 text-right tabular-nums whitespace-nowrap">
                      <div className="font-bold text-slate-900">
                        100세 {formatEokMan(sim.lifetime100SelectedModeKrw)}
                      </div>
                      <div className="text-[11px] text-indigo-700 font-semibold">
                        110세 {formatEokMan(sim.lifetime110SelectedModeKrw)}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. 선택 시나리오 수령시점(생애 3대 구간)별 월 연금 & 수령종료 나이 상세표 */}
      <div className="bg-white border-2 border-emerald-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
              <CalendarClock className="w-4 h-4" />
              <span>
                {activeSim.meta.badge} ({activeSim.meta.label}) · 수령시점별 월 연금 및 수령종료 나이 타임라인
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              은퇴 직후 → 만 62세 동시수령 황금기 → 분할종료 후 초고령 종신기
            </h3>
          </div>
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 tabular-nums">
            퇴직 당월 일시불(퇴직수당+끝수):{' '}
            {activeSim.retireDayLumpSumKrw.toLocaleString()}원 (세금 0원)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-4 space-y-1">
            <div className="text-xs font-bold text-blue-800 flex items-center justify-between">
              <span>① 교직원공제회 30년 분할급여</span>
              <span className="px-2 py-0.5 rounded-full bg-white text-blue-700 border border-blue-200 text-[10px]">
                연 {ktcInstallmentRatePct.toFixed(2)}% · 360회
              </span>
            </div>
            <div className="text-base font-bold text-blue-950 tabular-nums">
              월 {activeSim.ktcActualSchedule.installmentMonthlyNetKrw.toLocaleString()}원
              <span className="text-xs font-medium text-blue-700 ml-1.5">
                (실효세율 {activeSim.ktcActualSchedule.effectiveTaxRatePct.toFixed(2)}%)
              </span>
            </div>
            <div className="text-xs text-slate-700 font-medium">
              개시: {formatYmDot(activeSim.meta.installmentStartYm)} (
              {activeSim.meta.retireAgeLabel}) →{' '}
              <strong className="text-rose-700">
                종료: {formatYmDot(activeSim.meta.installmentEndYm)} (
                {activeSim.meta.installmentEndAgeLabel})
              </strong>
            </div>
          </div>

          <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-4 space-y-1">
            <div className="text-xs font-bold text-emerald-800 flex items-center justify-between">
              <span>② 사학연금 퇴직연금</span>
              <span className="px-2 py-0.5 rounded-full bg-white text-emerald-700 border border-emerald-200 text-[10px]">
                물가연동 종신
              </span>
            </div>
            <div className="text-base font-bold text-emerald-950 tabular-nums">
              월 {activeSim.tpsMonthlyNetKrw.toLocaleString()}원
              <span className="text-xs font-medium text-emerald-700 ml-1.5">
                (2026 불변가치)
              </span>
            </div>
            <div className="text-xs text-slate-700 font-medium">
              개시: 2041.08 (만 62세 0개월) →{' '}
              <strong className="text-emerald-800">
                종료: 종신 (사망 시까지 · 유족 60% 승계)
              </strong>
            </div>
          </div>

          <div className="bg-indigo-50/60 border border-indigo-200 rounded-xl p-4 space-y-1">
            <div className="text-xs font-bold text-indigo-800 flex items-center justify-between">
              <span>③ 공백기 절세 재투자 인출 (연 5%)</span>
              <span className="px-2 py-0.5 rounded-full bg-white text-indigo-700 border border-indigo-200 text-[10px]">
                {reinvestMode === 'modeA' ? '미실행(즉시소비)' : '원금보존 종신'}
              </span>
            </div>
            <div className="text-base font-bold text-indigo-950 tabular-nums">
              {selectedReinvestDraw > 0
                ? `월 +${selectedReinvestDraw.toLocaleString()}원`
                : '월 0원 (모드 A 선택됨)'}
            </div>
            <div className="text-xs text-slate-700 font-medium tabular-nums">
              {selectedReinvestCorpus > 0 ? (
                <>
                  만 62세 완성목돈{' '}
                  <strong>{formatEokMan(selectedReinvestCorpus)}</strong> →{' '}
                  <strong className="text-indigo-800">종신 인출 (원금 보존)</strong>
                </>
              ) : (
                '모드 B-1 또는 B-2 선택 시 제3의 연금 자동 산출'
              )}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">수령 구간</th>
                <th className="py-3 px-4 whitespace-nowrap">수령 기간 (개시 – 종료)</th>
                <th className="py-3 px-4 whitespace-nowrap">수령 연령 (종료 나이)</th>
                <th className="py-3 px-4 whitespace-nowrap">연금 구성 내역</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">월 세후 실수령액</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              <tr className="hover:bg-slate-50 transition">
                <td className="py-3.5 px-4 font-bold text-slate-900 whitespace-nowrap">
                  제1구간 · 소득공백기
                  <span className="block text-[11px] font-normal text-slate-500">
                    사학연금 개시 전 ({activeSim.meta.gapMonths}개월)
                  </span>
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                  {formatYmDot(activeSim.meta.installmentStartYm)} – 2041.07
                </td>
                <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                  {activeSim.meta.retireAgeLabel} –{' '}
                  <strong className="text-blue-700">만 61세 11개월</strong>
                </td>
                <td className="py-3.5 px-4 text-xs text-slate-600">
                  {reinvestMode === 'modeA' ? (
                    <span>
                      공제회 분할급여 월{' '}
                      {activeSim.ktcActualSchedule.installmentMonthlyNetKrw.toLocaleString()}
                      원 생활비 소비
                    </span>
                  ) : (
                    <span>
                      공제회 분할급여 전액 절세계좌 재투자 → 만 62세 목돈{' '}
                      <strong className="text-indigo-700">
                        {formatEokMan(selectedReinvestCorpus)}
                      </strong>{' '}
                      완성
                    </span>
                  )}
                </td>
                <td className="py-3.5 px-4 text-right font-bold tabular-nums whitespace-nowrap">
                  {reinvestMode === 'modeA' ? (
                    <span className="text-blue-800">
                      월 {activeSim.phase1MonthlyNetKrw.toLocaleString()}원
                    </span>
                  ) : (
                    <span className="text-indigo-700">전액 재투자 (적립)</span>
                  )}
                </td>
              </tr>

              <tr className="bg-emerald-50/65 hover:bg-emerald-50 transition">
                <td className="py-3.5 px-4 font-bold text-emerald-950 whitespace-nowrap">
                  제2구간 · 동시수령 황금기
                  <span className="block text-[11px] font-normal text-emerald-800/80">
                    3중 연금 동시 수령 ({activeSim.meta.phase2Months}개월)
                  </span>
                </td>
                <td className="py-3.5 px-4 font-mono text-xs font-bold text-emerald-900 whitespace-nowrap">
                  2041.08 – {formatYmDot(activeSim.meta.installmentEndYm)}
                </td>
                <td className="py-3.5 px-4 font-semibold text-emerald-900 whitespace-nowrap">
                  만 62세 –{' '}
                  <strong className="text-rose-700">
                    {activeSim.meta.installmentEndAgeLabel} (분할종료)
                  </strong>
                </td>
                <td className="py-3.5 px-4 text-xs text-emerald-900 tabular-nums">
                  사학 {activeSim.tpsMonthlyNetKrw.toLocaleString()}원 + 분할{' '}
                  {activeSim.ktcActualSchedule.installmentMonthlyNetKrw.toLocaleString()}
                  원
                  {selectedReinvestDraw > 0
                    ? ` + 재투자 인출 ${selectedReinvestDraw.toLocaleString()}원`
                    : ''}
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-emerald-900 text-base tabular-nums whitespace-nowrap">
                  월 {activeSim.phase2MonthlyNetKrw.toLocaleString()}원
                </td>
              </tr>

              <tr className="hover:bg-slate-50 transition">
                <td className="py-3.5 px-4 font-bold text-rose-900 whitespace-nowrap">
                  제3구간 · 초고령 종신기
                  <span className="block text-[11px] font-normal text-slate-500">
                    분할급여 30년 만기 이후 평생
                  </span>
                </td>
                <td className="py-3.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                  분할만기 익월 – 종신 (2079·2089+)
                </td>
                <td className="py-3.5 px-4 font-semibold text-slate-800 whitespace-nowrap">
                  {activeSim.meta.installmentEndAgeLabel} –{' '}
                  <strong className="text-emerald-700">종신 (100·110세+)</strong>
                </td>
                <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums">
                  사학연금(물가연동 종신) {activeSim.tpsMonthlyNetKrw.toLocaleString()}원
                  {selectedReinvestDraw > 0
                    ? ` + 재투자 원금보존 인출 ${selectedReinvestDraw.toLocaleString()}원`
                    : ' 단독 수령'}
                </td>
                <td className="py-3.5 px-4 text-right font-bold text-rose-800 text-base tabular-nums whitespace-nowrap">
                  월 {activeSim.phase3MonthlyNetKrw.toLocaleString()}원
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                <span>만 100세(2079.08) 생존 시 생애 누적 총액</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                기본형 {formatEokMan(activeSim.lifetime100BasicKrw)} · 연 2%
                물가연동 명목 {formatEokMan(activeSim.lifetime100NominalKrw)}
              </div>
            </div>
            <div className="text-right tabular-nums shrink-0">
              <div className="text-[10px] font-bold text-blue-700">선택 모드 총가치</div>
              <div className="text-base font-bold text-blue-900">
                {formatEokMan(activeSim.lifetime100SelectedModeKrw)}
              </div>
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-indigo-600" />
                <span>만 110세(2089.08) 생존 시 생애 누적 총액</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                기본형 {formatEokMan(activeSim.lifetime110BasicKrw)} · 연 2%
                물가연동 명목 {formatEokMan(activeSim.lifetime110NominalKrw)}
              </div>
            </div>
            <div className="text-right tabular-nums shrink-0">
              <div className="text-[10px] font-bold text-indigo-700">선택 모드 총가치</div>
              <div className="text-base font-bold text-indigo-900">
                {formatEokMan(activeSim.lifetime110SelectedModeKrw)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 3-2. 교직원공제회 분할급여 1–30년 차 연도별 원금 · 이자 · 세금 · 잔여원금 스케줄표 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-indigo-700">
              <Percent className="w-4 h-4" />
              <span>
                교직원공제회 30년 분할급여 연도별 원금 · 이자 · 세금 · 잔여원금 스케줄 (1–360회차 정밀 상환)
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              {activeSim.meta.badge} · 전환원금{' '}
              {activeSim.ktcActualSchedule.convertedPrincipalKrw.toLocaleString()}원 · 연{' '}
              {ktcInstallmentRatePct.toFixed(2)}% 원리금균등 상환표
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              초반에는 이자·세금 비중이 높아 실수령액이 소폭 낮고 후반으로 갈수록 올라가며, 연말 잔여원금은 중도해약 시 돌려받는 원금 기준액입니다.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowFullSchedule((prev) => !prev)}
            className="self-start md:self-auto px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            {showFullSchedule ? (
              <>
                <ChevronUp className="w-4 h-4" />
                <span>핵심 7개 구간만 보기</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4" />
                <span>전체 30년(1–30년 차) 펼치기</span>
              </>
            )}
          </button>
        </div>

        {/* 상환 스케줄 핵심 요약 4칸 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5">
            <div className="text-[11px] font-bold text-blue-800">
              실제 세후 월 수령액 변화
            </div>
            <div className="text-sm font-bold text-blue-950 mt-1 tabular-nums">
              1년차 {activeSim.ktcActualSchedule.firstYearMonthlyNetKrw.toLocaleString()}원 → 30년차{' '}
              {activeSim.ktcActualSchedule.lastYearMonthlyNetKrw.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
              30년 월평균{' '}
              {activeSim.ktcActualSchedule.installmentMonthlyNetKrw.toLocaleString()}원
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-bold text-slate-600">
              10년 차 말 잔여 원금 (중도해지 기준)
            </div>
            <div className="text-base font-bold text-slate-900 mt-1 tabular-nums">
              {year10RemainKrw.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              전환원금 대비{' '}
              {activeSim.ktcActualSchedule.convertedPrincipalKrw > 0
                ? (
                    (year10RemainKrw /
                      activeSim.ktcActualSchedule.convertedPrincipalKrw) *
                    100
                  ).toFixed(1)
                : '0.0'}
              % 잔존
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="text-[11px] font-bold text-slate-600">
              15년 차 말 잔여 원금 (절반 시점)
            </div>
            <div className="text-base font-bold text-slate-900 mt-1 tabular-nums">
              {year15RemainKrw.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
              전환원금 대비{' '}
              {activeSim.ktcActualSchedule.convertedPrincipalKrw > 0
                ? (
                    (year15RemainKrw /
                      activeSim.ktcActualSchedule.convertedPrincipalKrw) *
                    100
                  ).toFixed(1)
                : '0.0'}
              % 잔존
            </div>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
            <div className="text-[11px] font-bold text-emerald-800">
              30년 누적 추가 이자 · 총 세금
            </div>
            <div className="text-base font-bold text-emerald-950 mt-1 tabular-nums">
              +{formatEokMan(scheduleTotals.interest)}
            </div>
            <div className="text-[11px] text-rose-700 font-semibold mt-0.5 tabular-nums">
              30년 총 세금 {scheduleTotals.tax.toLocaleString()}원 (실효{' '}
              {activeSim.ktcActualSchedule.effectiveTaxRatePct.toFixed(2)}%)
            </div>
          </div>
        </div>

        {/* 연도별 원금·이자·잔여원금 스케줄 테이블 */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-2.5 px-3 whitespace-nowrap">연차 (기간)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  연초 잔여원금
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  연간 원금상환 (비과세)
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  연간 이자 (과세)
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  연간 세금
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  실제 월 실수령액
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  연말 잔여원금
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {displayedSchedule.map((row) => (
                <tr
                  key={row.yearIndex}
                  className={
                    row.yearIndex === 10 || row.yearIndex === 15
                      ? 'bg-indigo-50/40 hover:bg-indigo-50/70'
                      : 'hover:bg-slate-50'
                  }
                >
                  <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                    {row.yearIndex}년 차
                    <span className="block text-[10px] font-mono font-normal text-slate-500">
                      {row.periodLabel}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                    {row.startBalanceKrw.toLocaleString()}원
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-slate-800 tabular-nums whitespace-nowrap">
                    {row.annualPrincipalKrw.toLocaleString()}원
                  </td>
                  <td className="py-2.5 px-3 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                    +{row.annualInterestKrw.toLocaleString()}원
                  </td>
                  <td className="py-2.5 px-3 text-right font-medium text-rose-700 tabular-nums whitespace-nowrap">
                    -{row.annualTaxKrw.toLocaleString()}원
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-blue-800 tabular-nums whitespace-nowrap">
                    월 {row.avgMonthlyNetKrw.toLocaleString()}원
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-indigo-900 tabular-nums whitespace-nowrap">
                    {row.endBalanceKrw.toLocaleString()}원
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
              <tr>
                <td colSpan={2} className="py-3 px-3 whitespace-nowrap">
                  30년(360개월) 전체 합계
                </td>
                <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                  {scheduleTotals.principal.toLocaleString()}원
                </td>
                <td className="py-3 px-3 text-right text-emerald-800 tabular-nums whitespace-nowrap">
                  +{scheduleTotals.interest.toLocaleString()}원
                </td>
                <td className="py-3 px-3 text-right text-rose-700 tabular-nums whitespace-nowrap">
                  -{scheduleTotals.tax.toLocaleString()}원
                </td>
                <td className="py-3 px-3 text-right text-blue-900 tabular-nums whitespace-nowrap">
                  총 {formatEokMan(scheduleTotals.net)}
                </td>
                <td className="py-3 px-3 text-right text-slate-500 tabular-nums whitespace-nowrap">
                  0원 (만기)
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 4. 구좌 증설에 따른 연금 변화 정밀 비교 + 구좌 증설 원장(DB 연동) */}
      <div className="bg-white border-2 border-rose-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-rose-700">
              <TrendingUp className="w-4 h-4" />
              <span>
                교직원공제회 장기저축 구좌 증설 입력 & 증설에 따른 연금 변화 (DB 연동)
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              2,100구좌 → 2,500구좌 월별 증설 기록 · 실시간 연금 상승폭 분석
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-rose-50 text-rose-800 border border-rose-200 tabular-nums">
              현재 {currentAppliedUnits.toLocaleString()}구좌 (증설 기록{' '}
              {spouseUnitChanges.length}건)
            </span>
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-200 text-slate-700 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
              title="구좌 증설 이력을 엑셀 호환 CSV로 백업"
            >
              <Download className="w-3.5 h-3.5 text-rose-600" />
              <span>CSV 백업</span>
            </button>
          </div>
        </div>

        {/* 증설에 따른 연금 변화 비교표 */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
            <ArrowUpRight className="w-4 h-4 text-rose-600" />
            <span>
              {activeSim.meta.badge} ({formatYmDot(activeSim.meta.retireYm)} 퇴직 · 적립{' '}
              {dbKtcRatePct.toFixed(2)}% / 분할 {ktcInstallmentRatePct.toFixed(2)}%) 기준 장기저축 · 30년 분할급여 변화
            </span>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">구좌 비교 기준</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">총 납입 원금</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">퇴직 시 세후 적립금</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">30년 분할 월 실수령액</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">30년 누적 실수령 총액</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">2,100구좌 대비 월 변화</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                <tr className="hover:bg-slate-50">
                  <td className="py-3 px-3.5 font-semibold text-slate-700 whitespace-nowrap">
                    ① 기존 2,100구좌 고정 (월 126만)
                  </td>
                  <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                    {activeSim.ktcKeep2100.totalPrincipalKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                    {activeSim.ktcKeep2100.netLumpSumKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                    월 {activeSim.ktcKeep2100.installmentMonthlyNetKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                    {activeSim.ktcKeep2100.installment30yrTotalNetKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right text-slate-400 whitespace-nowrap">
                    기준 (0원)
                  </td>
                </tr>

                <tr className="bg-rose-50/60 hover:bg-rose-50">
                  <td className="py-3 px-3.5 font-bold text-rose-900 whitespace-nowrap">
                    ② 현재 DB 증좌 반영 (최종{' '}
                    {activeSim.ktcActualSchedule.finalUnitsAtRetire.toLocaleString()}
                    구좌)
                  </td>
                  <td className="py-3 px-3.5 text-right font-semibold tabular-nums whitespace-nowrap">
                    {activeSim.ktcActualSchedule.totalPrincipalKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-rose-900 tabular-nums whitespace-nowrap">
                    {activeSim.ktcActualSchedule.netLumpSumKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-rose-800 text-sm md:text-base tabular-nums whitespace-nowrap">
                    월{' '}
                    {activeSim.ktcActualSchedule.installmentMonthlyNetKrw.toLocaleString()}
                    원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {activeSim.ktcActualSchedule.installment30yrTotalNetKrw.toLocaleString()}
                    원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                    {activeSim.deltaMonthlyNetFrom2100 >= 0 ? '+' : ''}월{' '}
                    {activeSim.deltaMonthlyNetFrom2100.toLocaleString()}원
                    <span className="block text-[10px] font-medium text-emerald-700/90">
                      (30년 {activeSim.delta30yrTotalFrom2100 >= 0 ? '+' : ''}
                      {formatEokMan(activeSim.delta30yrTotalFrom2100)})
                    </span>
                  </td>
                </tr>

                <tr className="bg-blue-50/40 hover:bg-blue-50/70">
                  <td className="py-3 px-3.5 font-semibold text-blue-900 whitespace-nowrap">
                    ③ 2,500구좌 즉시 최대 증좌 (월 150만 · 보고서 기준)
                  </td>
                  <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                    {activeSim.ktcFull2500.totalPrincipalKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-semibold text-blue-900 tabular-nums whitespace-nowrap">
                    {activeSim.ktcFull2500.netLumpSumKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-blue-800 tabular-nums whitespace-nowrap">
                    월 {activeSim.ktcFull2500.installmentMonthlyNetKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                    {activeSim.ktcFull2500.installment30yrTotalNetKrw.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3.5 text-right font-bold text-blue-700 tabular-nums whitespace-nowrap">
                    +월{' '}
                    {(
                      activeSim.ktcFull2500.installmentMonthlyNetKrw -
                      activeSim.ktcKeep2100.installmentMonthlyNetKrw
                    ).toLocaleString()}
                    원
                    {activeSim.extraMonthlyPotentialTo2500 > 0 && (
                      <span className="block text-[10px] font-medium text-slate-500">
                        (현재 대비 추가 +
                        {activeSim.extraMonthlyPotentialTo2500.toLocaleString()}원)
                      </span>
                    )}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* 구좌 증설 등록 / 수정 폼 */}
        <div
          ref={unitFormRef}
          className={`rounded-xl p-4 space-y-3 transition ${
            editingId !== null
              ? 'bg-amber-50/50 border-2 border-amber-400'
              : 'bg-slate-50 border border-slate-200'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-800">
                {editingId !== null
                  ? '선택한 구좌 증설 내역 수정 모드'
                  : '월별 장기저축 구좌 증설 신규 등록 (1구좌 = 600원 · 최대 2,500구좌)'}
              </span>
              {editingId !== null && (
                <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                  수정 중
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    if (inputMode !== 'add') {
                      setUnitsInput(String(Math.max(10, previewAddedUnits || 50)));
                      setInputMode('add');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                    inputMode === 'add'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  증설 구좌(+) 입력
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (inputMode !== 'total') {
                      setUnitsInput(String(previewTotalUnits));
                      setInputMode('total');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                    inputMode === 'total'
                      ? 'bg-rose-600 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  변경 후 총 구좌 입력
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setInputMode('add');
                  setUnitsInput('50');
                }}
                className="px-2 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 text-[11px] font-bold text-slate-700 cursor-pointer"
              >
                +50구좌
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode('add');
                  setUnitsInput('100');
                }}
                className="px-2 py-1 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 text-[11px] font-bold text-slate-700 cursor-pointer"
              >
                +100구좌
              </button>
              <button
                type="button"
                onClick={() => {
                  setInputMode('total');
                  setUnitsInput(String(KTC_MAX_UNITS));
                }}
                className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-[11px] font-bold text-rose-800 cursor-pointer"
              >
                2,500 최대
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                증설 적용 연월
              </label>
              <input
                type="month"
                min="2026-11"
                max="2036-10"
                value={effectiveYm}
                onChange={(e) => setEffectiveYm(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900"
              />
            </div>

            <div className="md:col-span-3">
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-[11px] font-bold text-slate-700">
                  {inputMode === 'add'
                    ? `추가 증설 구좌 (기준 ${formBaseUnits.toLocaleString()})`
                    : '변경 후 총 구좌 (최대 2,500)'}
                </label>
                {previewMonthlyKoreanWon && (
                  <span className="text-[10px] font-bold text-rose-700 tabular-nums">
                    월 {previewMonthlyKoreanWon}
                  </span>
                )}
              </div>
              <input
                type="number"
                step={10}
                value={unitsInput}
                onChange={(e) => setUnitsInput(e.target.value)}
                placeholder={inputMode === 'add' ? '예: 50' : '예: 2150'}
                className="w-full h-10 px-3 rounded-xl bg-white border-2 border-rose-400 text-sm font-bold text-rose-900 tabular-nums focus:outline-none focus:border-rose-600"
              />
            </div>

            <div className={editingId !== null ? 'md:col-span-3' : 'md:col-span-4'}>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                비고 (선택)
              </label>
              <input
                type="text"
                value={memoInput}
                onChange={(e) => setMemoInput(e.target.value)}
                placeholder="예: The-K 앱 50구좌 정기 증설 신청"
                className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
              />
            </div>

            <div
              className={`flex items-center gap-2 ${
                editingId !== null ? 'md:col-span-4' : 'md:col-span-3'
              }`}
            >
              <button
                type="button"
                onClick={handleSaveUnitChange}
                disabled={
                  isSaving ||
                  previewTotalUnits < 1 ||
                  previewTotalUnits > KTC_MAX_UNITS
                }
                className={`flex-1 h-10 px-3 rounded-xl disabled:bg-slate-300 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap ${
                  editingId !== null
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isSaving
                    ? '저장 중...'
                    : editingId !== null
                    ? '수정 저장'
                    : `${effectiveYm} 증설 DB 저장`}
                </span>
              </button>

              {editingId !== null && (
                <button
                  type="button"
                  onClick={() => resetUnitForm()}
                  disabled={isSaving}
                  className="h-10 px-3 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 shrink-0 transition cursor-pointer whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>수정 취소</span>
                </button>
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 tabular-nums">
            <span>
              반영 미리보기 ({effectiveYm}부터):{' '}
              <strong className="text-rose-800">
                총 {previewTotalUnits.toLocaleString()}구좌
              </strong>{' '}
              (직전 대비{' '}
              <strong
                className={
                  previewAddedUnits >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }
              >
                {previewAddedUnits >= 0
                  ? `+${previewAddedUnits}`
                  : previewAddedUnits}
                구좌
              </strong>
              ) · 월 납입액{' '}
              <strong className="text-blue-800">
                {previewMonthlyKrw.toLocaleString()}원
              </strong>
            </span>
            <span className="text-[11px] font-semibold text-slate-500">
              최대 한도(2,500구좌)까지 남은 구좌:{' '}
              {Math.max(0, KTC_MAX_UNITS - previewTotalUnits).toLocaleString()}구좌
            </span>
          </div>
        </div>

        {/* 구좌 증설 저장 원장 테이블 */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <ReceiptText className="w-4 h-4 text-rose-600" />
              <span>
                장기저축 구좌 증설 저장 이력 (2026.10 기본 2,100구좌 기준)
              </span>
            </h4>
            <span className="text-xs font-semibold text-slate-500 tabular-nums">
              총 {spouseUnitChanges.length}건 기록됨
            </span>
          </div>

          {spouseUnitChanges.length === 0 ? (
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs md:text-sm text-slate-600">
              아직 등록된 구좌 증설 내역이 없습니다. 위 입력칸에서 매월 증설하는 구좌수(예: 2026-12 +50구좌)를 입력하면 은퇴시점별 월 연금과 30년 수령액 변화가 즉시 반영됩니다.
            </div>
          ) : (
            <>
              <LedgerFilterBar
                years={availableYears}
                selectedYear={effectiveYear}
                onYearChange={handleYearChange}
                showRecentOnly={showRecentOnly}
                onToggleRecentOnly={setShowRecentOnly}
                totalCount={yearFilteredRows.length}
                visibleCount={displayedRows.length}
                accent="amber"
              />
              <div className="md:hidden text-[11px] text-slate-400 text-right -mb-2">
                ← 표를 좌우로 스크롤할 수 있습니다 (우측 관리 버튼 고정)
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs md:text-sm">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                    <tr>
                      <th className="py-3 px-3.5 whitespace-nowrap">적용 연월</th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap">
                        증설(증감) 구좌
                      </th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap">
                        변경 후 총 구좌
                      </th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap">
                        변경 후 월 납입액
                      </th>
                      <th className="py-3 px-3.5 whitespace-nowrap">비고</th>
                      <th className="py-3 px-3.5 text-center whitespace-nowrap sticky right-0 bg-slate-50 border-l border-slate-200/80">
                        관리
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 bg-white">
                    {displayedRows.map((row) => {
                      const isEditing = editingId === row.id;
                      const added = Number(row.added_units || 0);
                      const monthly = Number(
                        row.monthly_amount_krw ||
                          row.total_units * KTC_UNIT_PRICE_KRW
                      );

                      return (
                        <tr
                          key={row.id}
                          className={`transition ${
                            isEditing ? 'bg-amber-50' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="py-3 px-3.5 font-mono font-bold text-rose-800 whitespace-nowrap">
                            {row.effective_ym}
                            {isEditing && (
                              <span className="ml-1.5 text-[10px] font-sans px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                                수정중
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold border ${
                                added > 0
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : added < 0
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              }`}
                            >
                              {added > 0 ? `+${added}` : added}구좌
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                            {Number(row.total_units).toLocaleString()}구좌
                          </td>
                          <td className="py-3 px-3.5 text-right font-bold text-blue-800 tabular-nums whitespace-nowrap">
                            월 {monthly.toLocaleString()}원
                          </td>
                          <td className="py-3 px-3.5 text-xs text-slate-600 min-w-[160px]">
                            {row.memo || '-'}
                          </td>
                          <td
                            className={`py-3 px-3.5 sticky right-0 border-l border-slate-200/80 ${
                              isEditing ? 'bg-amber-50' : 'bg-white'
                            }`}
                          >
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleEditRow(row)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 transition cursor-pointer"
                                title="수정"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(row)}
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer"
                                title="삭제"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
      </div>

      {/* 5. 배우자 은퇴·세무 핵심 필수 체크리스트 */}
      <div className="bg-amber-50/70 border-2 border-amber-300 rounded-2xl p-5 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-700" />
          <span>배우자 퇴직 · 분할급여 · 건강보험료 필수 주의사항</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-700 leading-relaxed">
          <div className="bg-white border border-amber-200 rounded-xl p-3.5 space-y-1">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>1. 만 50세 도달일 & 중도해지 금지</span>
            </div>
            <p>
              자발적 퇴직 시 <strong>만 50세(2029.08.25) 이후</strong> 퇴직해야 분할급여 전환이 가능하며, 재직 중 중도 탈퇴하거나 일시금으로 먼저 찾으면 분할급여 자격이 영구 소멸합니다.
            </p>
          </div>

          <div className="bg-white border border-amber-200 rounded-xl p-3.5 space-y-1">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600" />
              <span>2. 사학연금 전액 연금 + 비과세 퇴직수당</span>
            </div>
            <p>
              사학연금은 <strong>전액 퇴직연금(만 62세 개시)</strong>을 선택해야 일시불 퇴직수당(7,303만–9,201만 원)이 <strong>퇴직소득세 0원</strong>으로 비과세됩니다.
            </p>
          </div>

          <div className="bg-white border border-amber-200 rounded-xl p-3.5 space-y-1">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-600" />
              <span>3. 퇴직 후 90일 내 건보 피부양자 등재</span>
            </div>
            <p>
              공제회 분할급여(1.9–2.85% 분리과세)와 ISA·연금저축 비과세 전환원금 인출액은 건보료 소득에서 제외되므로 공백기 동안 남편 피부양자로 등재해 건보료 0원을 유지합니다.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
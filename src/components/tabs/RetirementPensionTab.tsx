'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  Briefcase,
  CalendarRange,
  ReceiptText,
  Save,
  Pencil,
  Trash2,
  TrendingUp,
  X,
  SlidersHorizontal,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';
import { usePersistentState } from '@/lib/usePersistentState';
import { useLedgerFilter } from '@/lib/useLedgerFilter';
import {
  AccountRow,
  TransactionRow,
  PortfolioHoldingRow,
  PolicyRuleRow,
} from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';
import { simulateDcRetirement, getDcTaxPolicyRates } from '@/lib/dcTaxUtils';
import { DcPayoutMode, simulateDcDividendMode } from '@/lib/dcDividendUtils';
import { formatTxDate, getTodayDateStr } from '@/lib/dateUtils';
import {
  isDividendTx,
  isInterestTx,
  parseNumericInput,
  sumHoldingsEval,
  formatKoreanWon,
} from '@/lib/txUtils';
import {
  saveDcTransactionAction,
  deleteDcTransactionAction,
} from '@/app/actions/dcPension';
import PortfolioSection, {
  PortfolioAccountOption,
} from '@/components/common/PortfolioSection';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';
import LedgerFilterBar from '@/components/common/LedgerFilterBar';
import DcDividendModePanel from '@/components/dc/DcDividendModePanel';

interface RetirementPensionTabProps {
  account?: AccountRow;
  dcTransactions: TransactionRow[];
  dcHoldings: PortfolioHoldingRow[];
  policyRules: PolicyRuleRow[];
}

const getTxYear = (tx: TransactionRow) => formatTxDate(tx.tx_date).slice(0, 4);

const DC_ACCOUNTS: readonly PortfolioAccountOption[] = [
  {
    code: 'DC_SHINHAN',
    shortLabel: '신한 DC',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
] as const;

const DC_TX_TYPE_OPTIONS = [
  {
    value: '입금(이전부담금)',
    label: '입금(이전부담금)',
    placeholder: '예: DB형 → DC형 전환 계약이전 일시금',
  },
  {
    value: '입금(수시부담금)',
    label: '입금(수시부담금)',
    placeholder: '예: 회사 수시부담금 납입',
  },
  {
    value: '입금(정기부담금)',
    label: '입금(정기부담금)',
    placeholder: '예: 회사 정기부담금(정산) 납입',
  },
  {
    value: '배당(주식현금배당)',
    label: '배당(주식현금배당)',
    placeholder: '예: ETF 분배금 / 주식현금배당 입금',
  },
  {
    value: '이자(고유대이자)',
    label: '이자(고유대이자)',
    placeholder: '예: 고유대이자(대기자금 이자) 입금',
  },
] as const;

function normalizeDcTxType(
  txType: string | null | undefined,
  dateStr: string
): string {
  const raw = (txType || '').trim();
  const exact = DC_TX_TYPE_OPTIONS.find((opt) => opt.value === raw);
  if (exact) return exact.value;

  if (raw.startsWith('배당')) return '배당(주식현금배당)';
  if (raw.startsWith('이자')) return '이자(고유대이자)';
  if (raw.includes('이전')) return '입금(이전부담금)';

  const month = dateStr.slice(5, 7);
  if (month === '11') return '입금(수시부담금)';
  return '입금(정기부담금)';
}

export default function RetirementPensionTab({
  account,
  dcTransactions,
  dcHoldings,
  policyRules,
}: RetirementPensionTabProps) {
  const { showToast, confirmDelete } = useUiFeedback();
  const txFormRef = useRef<HTMLDivElement>(null);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  const policyTargetYear = Math.max(currentYear, 2044);
  const riskLimitPct = getPolicyValue(
    policyRules,
    'DC_RISK_ASSET_LIMIT',
    currentYear,
    70
  );

  const taxPolicyRates = useMemo(
    () => getDcTaxPolicyRates(policyRules, policyTargetYear),
    [policyRules, policyTargetYear]
  );

  // 신한은행 DC 원장 입력/수정 상태
  const [editingTxId, setEditingTxId] = useState<number | null>(null);
  const [txDate, setTxDate] = useState<string>(() => getTodayDateStr());
  const [txType, setTxType] = useState<string>('입금(수시부담금)');
  const [txAmount, setTxAmount] = useState<string>('');
  const [txMemo, setTxMemo] = useState<string>('');
  const [isSavingTx, setIsSavingTx] = useState<boolean>(false);

  // 공용 원장 연도 필터 & 최근 12건 보기 훅
  const {
    availableYears: dcAvailableYears,
    effectiveYear: effectiveTxYear,
    yearFilteredItems: yearFilteredDcTxs,
    displayedItems: displayedDcTxs,
    showRecentOnly: showRecentTxOnly,
    setShowRecentOnly: setShowRecentTxOnly,
    handleYearChange: handleDcYearChange,
  } = useLedgerFilter(dcTransactions, getTxYear);

  // 퇴직소득세 감면 & 수령 방식 시뮬레이터 파라미터 (1번 총연금 탭과 동일 키 공유)
  const [baseAnnualDepositInput, setBaseAnnualDepositInput] =
    usePersistentState<string>('retire_sim_dc_annual_deposit', '5800000');
  const [wageGrowthPct, setWageGrowthPct] = usePersistentState<number>(
    'retire_sim_dc_wage_growth',
    2.0
  );
  const [accumReturnPct, setAccumReturnPct] = usePersistentState<number>(
    'retire_sim_dc_accum_return',
    5.0
  );
  const [payoutReturnPct, setPayoutReturnPct] = usePersistentState<number>(
    'retire_sim_dc_payout_return',
    3.0
  );
  const [payoutYears, setPayoutYears] = usePersistentState<number>(
    'retire_sim_dc_payout_years',
    25
  );
  const [serviceYears, setServiceYears] = usePersistentState<number>(
    'retire_sim_dc_service_years',
    22
  );
  const [payoutMode, setPayoutMode] = usePersistentState<DcPayoutMode>(
    'retire_sim_dc_payout_mode',
    'dividend100'
  );
  const [divYieldPct, setDivYieldPct] = usePersistentState<number>(
    'retire_sim_dc_div_yield',
    3.2
  );
  const [divGrowthPct, setDivGrowthPct] = usePersistentState<number>(
    'retire_sim_dc_div_growth',
    4.5
  );

  const handleResetDcSim = () => {
    setBaseAnnualDepositInput('5800000');
    setWageGrowthPct(2.0);
    setAccumReturnPct(5.0);
    setPayoutReturnPct(3.0);
    setPayoutYears(25);
    setServiceYears(22);
    setPayoutMode('dividend100');
    setDivYieldPct(3.2);
    setDivGrowthPct(4.5);
    showToast('DC 시뮬레이터 설정을 기본값으로 복원했습니다.', 'info');
  };

  // 전체 원장 분리 집계 (당해 연도 정기·수시 부담금 누적액 별도 산출)
  const ledgerStats = useMemo(() => {
    let purePrincipal = 0;
    let totalDividend = 0;
    let totalInterest = 0;
    let principalCount = 0;
    let currentYearRegularDeposit = 0;

    for (const tx of dcTransactions) {
      const amt = Math.abs(Number(tx.amount_krw) || 0);
      if (isDividendTx(tx.tx_type)) {
        totalDividend += amt;
      } else if (isInterestTx(tx.tx_type)) {
        totalInterest += amt;
      } else {
        purePrincipal += amt;
        principalCount += 1;
        if (
          Number(formatTxDate(tx.tx_date).slice(0, 4)) === currentYear &&
          !tx.tx_type.includes('이전')
        ) {
          currentYearRegularDeposit += amt;
        }
      }
    }

    return {
      purePrincipal,
      principalCount,
      currentYearRegularDeposit,
      totalDividend,
      totalInterest,
      ledgerTotal: purePrincipal + totalDividend + totalInterest,
    };
  }, [dcTransactions, currentYear]);

  // 선택 연도 원장 합계 (<tfoot>용)
  const filteredDcLedgerStats = useMemo(() => {
    let purePrincipal = 0;
    let totalDividend = 0;
    let totalInterest = 0;
    for (const tx of yearFilteredDcTxs) {
      const amt = Math.abs(Number(tx.amount_krw) || 0);
      if (isDividendTx(tx.tx_type)) totalDividend += amt;
      else if (isInterestTx(tx.tx_type)) totalInterest += amt;
      else purePrincipal += amt;
    }
    return {
      purePrincipal,
      totalDividend,
      totalInterest,
      ledgerTotal: purePrincipal + totalDividend + totalInterest,
    };
  }, [yearFilteredDcTxs]);

  // 상단 요약용 포트폴리오 합계
  const evalSummary = useMemo(() => {
    const investmentCount = dcHoldings.filter((h) => !h.is_cash).length;
    const cashRow = dcHoldings.find((h) => h.is_cash);
    const cashAmount = Math.max(
      0,
      Math.round(Number(cashRow?.cash_amount_krw || 0))
    );
    const totalEvalAmount = sumHoldingsEval(dcHoldings);
    const profitKrw = totalEvalAmount - ledgerStats.purePrincipal;
    const returnRatePct =
      ledgerStats.purePrincipal > 0
        ? (profitKrw / ledgerStats.purePrincipal) * 100
        : 0;

    return {
      investmentCount,
      cashAmount,
      totalEvalAmount,
      profitKrw,
      returnRatePct,
    };
  }, [dcHoldings, ledgerStats.purePrincipal]);

  const displayEvalBalance =
    evalSummary.totalEvalAmount > 0
      ? evalSummary.totalEvalAmount
      : Number(account?.current_balance_krw || 0) || ledgerStats.purePrincipal;

  const parsedAnnualDeposit = Math.max(
    0,
    Math.round(parseNumericInput(baseAnnualDepositInput))
  );

  const dcSim = useMemo(
    () =>
      simulateDcRetirement({
        currentPrincipalKrw: ledgerStats.purePrincipal,
        currentBalanceKrw: displayEvalBalance,
        baseAnnualDepositKrw: parsedAnnualDeposit,
        wageGrowthPct,
        accumReturnPct,
        payoutReturnPct,
        payoutYears,
        serviceYears,
        policyRates: taxPolicyRates,
        currentYear,
        currentMonth,
        currentYearDepositedKrw: ledgerStats.currentYearRegularDeposit,
      }),
    [
      ledgerStats.purePrincipal,
      ledgerStats.currentYearRegularDeposit,
      displayEvalBalance,
      parsedAnnualDeposit,
      wageGrowthPct,
      accumReturnPct,
      payoutReturnPct,
      payoutYears,
      serviceYears,
      taxPolicyRates,
      currentYear,
      currentMonth,
    ]
  );

  const dcDivSim = useMemo(
    () =>
      simulateDcDividendMode({
        projectedCorpusKrw: dcSim.projectedCorpus,
        serviceYears,
        dividendYieldPct: divYieldPct,
        dividendGrowthPct: divGrowthPct,
        splitMonthlyNominalKrw: dcSim.avgMonthlyNet,
        splitPayoutYears: payoutYears,
        pensionTax55to69Pct: taxPolicyRates.pensionTax55to69Pct,
        pensionTax70to79Pct: taxPolicyRates.pensionTax70to79Pct,
        pensionTax80PlusPct: taxPolicyRates.pensionTax80PlusPct,
      }),
    [
      dcSim.projectedCorpus,
      dcSim.avgMonthlyNet,
      serviceYears,
      divYieldPct,
      divGrowthPct,
      payoutYears,
      taxPolicyRates,
    ]
  );

  const durationComparisons = useMemo(
    () =>
      [15, 20, 25, 30].map((yr) =>
        simulateDcRetirement({
          currentPrincipalKrw: ledgerStats.purePrincipal,
          currentBalanceKrw: displayEvalBalance,
          baseAnnualDepositKrw: parsedAnnualDeposit,
          wageGrowthPct,
          accumReturnPct,
          payoutReturnPct,
          payoutYears: yr,
          serviceYears,
          policyRates: taxPolicyRates,
          currentYear,
          currentMonth,
          currentYearDepositedKrw: ledgerStats.currentYearRegularDeposit,
        })
      ),
    [
      ledgerStats.purePrincipal,
      ledgerStats.currentYearRegularDeposit,
      displayEvalBalance,
      parsedAnnualDeposit,
      wageGrowthPct,
      accumReturnPct,
      payoutReturnPct,
      serviceYears,
      taxPolicyRates,
      currentYear,
      currentMonth,
    ]
  );

  const principalByAccount = useMemo(
    () => ({ DC_SHINHAN: ledgerStats.purePrincipal }),
    [ledgerStats.purePrincipal]
  );

  // 원장 핸들러
  const resetTxForm = () => {
    setEditingTxId(null);
    setTxDate(getTodayDateStr());
    setTxType('입금(수시부담금)');
    setTxAmount('');
    setTxMemo('');
  };

  const handleEditTx = (tx: TransactionRow) => {
    const formattedDate = formatTxDate(tx.tx_date);
    setEditingTxId(tx.id);
    setTxDate(formattedDate);
    setTxType(normalizeDcTxType(tx.tx_type, formattedDate));
    setTxAmount(String(Math.abs(Number(tx.amount_krw) || 0)));
    setTxMemo(tx.memo || '');
    txFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSaveTx = async () => {
    const amt = Math.round(Math.abs(parseNumericInput(txAmount)));
    if (amt <= 0 || isSavingTx) return;
    setIsSavingTx(true);
    try {
      const res = await saveDcTransactionAction({
        id: editingTxId ?? undefined,
        txDate,
        txType,
        amountKrw: amt,
        memo: txMemo,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) resetTxForm();
    } catch {
      showToast('저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingTx(false);
    }
  };

  const handleDeleteTx = async (tx: TransactionRow) => {
    if (isSavingTx) return;
    const amt = Math.abs(Number(tx.amount_krw) || 0).toLocaleString();
    const confirmed = await confirmDelete({
      title: 'DC 원장 내역을 삭제할까요?',
      description: `${formatTxDate(tx.tx_date)} · ${tx.tx_type} (${amt}원) 내역을 DB에서 영구 삭제합니다.`,
      confirmLabel: '원장 삭제',
    });
    if (!confirmed) return;

    setIsSavingTx(true);
    try {
      const res = await deleteDcTransactionAction(tx.id);
      showToast(res.message, res.success ? 'success' : 'error');
      if (editingTxId === tx.id) resetTxForm();
    } catch {
      showToast('삭제 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingTx(false);
    }
  };

  const isSelectedDividend = isDividendTx(txType);
  const isSelectedInterest = isInterestTx(txType);
  const selectedTxMeta = DC_TX_TYPE_OPTIONS.find((opt) => opt.value === txType);
  const annualDepositKoreanWon = formatKoreanWon(baseAnnualDepositInput);
  const txAmountKoreanWon = formatKoreanWon(txAmount);

  return (
    <div className="space-y-6">
      {/* 상단 퇴직연금 요약 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-emerald-700 text-xs font-bold">
            <Briefcase className="w-4 h-4" />
            <span>
              {payoutMode === 'dividend100'
                ? '3. 2층 DC형 퇴직연금 상세 (신한은행 → 타 증권사 IRP → 연금저축 100% 월배당)'
                : '3. 2층 DC형 퇴직연금 상세 (신한은행 → 정년 시 퇴직금 전용 IRP)'}
            </span>
          </div>
          <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
            DB 정책 연동: 위험자산 {riskLimitPct}% · 감면{' '}
            {taxPolicyRates.reduction1to10Pct}/{taxPolicyRates.reduction11to20Pct}/
            {taxPolicyRates.reduction21PlusPct}%
          </span>
        </div>
        <h2 className="text-xl md:text-2xl font-bold text-slate-900">
          {payoutMode === 'dividend100'
            ? `2044.09 개시 – 종신 수령 (연금저축 100% 월배당 · 첫해 현재가치 월 ${dcDivSim.firstYearMonthlyNetReal.toLocaleString()}원 / 명목 ${dcDivSim.firstYearMonthlyNetNominal.toLocaleString()}원)`
            : `${dcSim.startYm} 개시 – ${dcSim.endYm} 종료 (${dcSim.payoutYears}년 분할 · 세후 월 평균 ${dcSim.avgMonthlyNet.toLocaleString()}원)`}
        </h2>
        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
          신한은행 DC 계좌의 순수 납입 원금과 실제 ETF 포트폴리오(네이버증권 실시간 시세 연동)를 바탕으로, 정년 적립금과 타 증권사 연금저축 이전 월배당 · 분할수령 세후 실수령액을 자동 계산합니다.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mt-5">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              ① 순수 납입 원금 (배당·이자 제외)
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
              {ledgerStats.purePrincipal.toLocaleString()}원
            </div>
            <div className="text-xs text-slate-500 mt-1 tabular-nums">
              부담금 {ledgerStats.principalCount}건 (원장 합계{' '}
              {ledgerStats.ledgerTotal.toLocaleString()}원)
            </div>
          </div>

          <div className="bg-blue-50/60 border border-blue-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-blue-700">
              ② 현재 총 평가금액 (2번 합계)
            </div>
            <div className="text-lg font-bold text-blue-900 mt-1 tabular-nums">
              {displayEvalBalance.toLocaleString()}원
            </div>
            <div className="text-xs text-slate-600 mt-1 tabular-nums">
              종목 {evalSummary.investmentCount}개 + 현금{' '}
              {evalSummary.cashAmount.toLocaleString()}원
            </div>
          </div>

          <div
            className={`border rounded-xl p-4 ${
              evalSummary.totalEvalAmount === 0
                ? 'bg-slate-50 border-slate-200/80'
                : evalSummary.profitKrw >= 0
                ? 'bg-emerald-50/70 border-emerald-200/80'
                : 'bg-rose-50/70 border-rose-200/80'
            }`}
          >
            <div className="flex items-center gap-1 text-xs font-medium text-slate-600">
              <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
              <span>③ 순수원금 대비 수익률 (손익)</span>
            </div>
            {evalSummary.totalEvalAmount > 0 && ledgerStats.purePrincipal > 0 ? (
              <>
                <div
                  className={`text-lg font-bold mt-1 tabular-nums ${
                    evalSummary.profitKrw >= 0
                      ? 'text-emerald-800'
                      : 'text-rose-700'
                  }`}
                >
                  {evalSummary.returnRatePct >= 0 ? '+' : ''}
                  {evalSummary.returnRatePct.toFixed(2)}%
                </div>
                <div
                  className={`text-xs font-semibold mt-1 tabular-nums ${
                    evalSummary.profitKrw >= 0
                      ? 'text-emerald-700'
                      : 'text-rose-600'
                  }`}
                >
                  {evalSummary.profitKrw >= 0 ? '+' : ''}
                  {evalSummary.profitKrw.toLocaleString()}원
                </div>
              </>
            ) : (
              <>
                <div className="text-lg font-bold text-slate-500 mt-1">-</div>
                <div className="text-xs text-slate-500 mt-1">
                  투자 종목 등록 시 자동 산출
                </div>
              </>
            )}
          </div>

          <div className="bg-amber-50/60 border border-amber-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-amber-800">
              ④ 정년 시 예상 적립금 (2044.08)
            </div>
            <div className="text-lg font-bold text-amber-900 mt-1 tabular-nums">
              {dcSim.projectedCorpus.toLocaleString()}원
            </div>
            <div className="text-xs text-emerald-800 font-semibold mt-1 tabular-nums">
              {payoutMode === 'dividend100'
                ? `30년 누적 퇴직세 절감 약 ${dcDivSim.totalRetireTaxSaved30yr.toLocaleString()}원`
                : `연금 수령 절세액 약 ${dcSim.totalRetireTaxSaved.toLocaleString()}원`}
            </div>
          </div>
        </div>
      </div>

      {/* 공용 실제 투자 포트폴리오 관리 */}
      <PortfolioSection
        title="신한은행 DC 보유 ETF · 현금성 대기자산 · 위험/안전자산 비율"
        theme="blue"
        accounts={DC_ACCOUNTS}
        holdings={dcHoldings}
        principalByAccount={principalByAccount}
        principalLabel="순수원금 대비"
        totalRowLabelAll="실제 투자 자산 총 합계"
        riskLimitConfig={{
          targetAccountCode: 'DC_SHINHAN',
          limitPct: riskLimitPct,
          showFooterLegend: true,
        }}
        tickerPlaceholder="예: 069500"
        productPlaceholder="예: ACE 미국나스닥100미국채혼합50액티브"
        qtyPlaceholder="예: 150"
        saveButtonColorClass="bg-emerald-600 hover:bg-emerald-700"
      />

      {/* 타 증권사 연금저축 이전 후 100% 월배당 모드 비교 & 4단계 실행 가이드 */}
      <DcDividendModePanel
        payoutMode={payoutMode}
        onChangePayoutMode={setPayoutMode}
        divYieldPct={divYieldPct}
        onChangeDivYieldPct={setDivYieldPct}
        divGrowthPct={divGrowthPct}
        onChangeDivGrowthPct={setDivGrowthPct}
        projectedCorpusKrw={dcSim.projectedCorpus}
        serviceYears={serviceYears}
        splitMonthlyNominalKrw={dcSim.avgMonthlyNet}
        splitPayoutYears={payoutYears}
        pensionTax55to69Pct={taxPolicyRates.pensionTax55to69Pct}
        pensionTax70to79Pct={taxPolicyRates.pensionTax70to79Pct}
        pensionTax80PlusPct={taxPolicyRates.pensionTax80PlusPct}
      />

      {/* 퇴직소득세 감면 & 적립금 · 분할 수령 시뮬레이터 */}
      <div className="bg-white border-2 border-blue-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-blue-700">
              <SlidersHorizontal className="w-4 h-4" />
              <span>
                정년 적립금 산출 · 퇴직소득세 감면 & {dcSim.payoutYears}년 분할 수령 상세 시뮬레이터
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              실제 DC 평가액({displayEvalBalance.toLocaleString()}원) 출발 → 정년 적립금·절세액 실시간 계산
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                감면율 {taxPolicyRates.reduction1to10Pct}% ·{' '}
                {taxPolicyRates.reduction11to20Pct}% ·{' '}
                {taxPolicyRates.reduction21PlusPct}%
              </span>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200">
              연금세 {taxPolicyRates.pensionTax55to69Pct}% →{' '}
              {taxPolicyRates.pensionTax70to79Pct}% →{' '}
              {taxPolicyRates.pensionTax80PlusPct}%
            </span>
            <button
              type="button"
              onClick={handleResetDcSim}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
              title="DC 시뮬레이터 설정을 기본값으로 복원"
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
                연간 회사 납입금
              </label>
              {annualDepositKoreanWon && (
                <span className="text-[10px] font-bold text-emerald-700 tabular-nums">
                  {annualDepositKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={100000}
              value={baseAnnualDepositInput}
              onChange={(e) => setBaseAnnualDepositInput(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              임금상승률:{' '}
              <span className="text-blue-700">{wageGrowthPct.toFixed(1)}%</span>
            </label>
            <input
              type="range"
              min={0}
              max={5}
              step={0.5}
              value={wageGrowthPct}
              onChange={(e) => setWageGrowthPct(Number(e.target.value))}
              className="w-full accent-blue-600 mt-2 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              적립기 수익률:{' '}
              <span className="text-emerald-700">
                {accumReturnPct.toFixed(1)}%
              </span>
            </label>
            <input
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={accumReturnPct}
              onChange={(e) => setAccumReturnPct(Number(e.target.value))}
              className="w-full accent-emerald-600 mt-2 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              수령기 수익률(분할):{' '}
              <span className="text-indigo-700">
                {payoutReturnPct.toFixed(1)}%
              </span>
            </label>
            <input
              type="range"
              min={0}
              max={6}
              step={0.5}
              value={payoutReturnPct}
              onChange={(e) => setPayoutReturnPct(Number(e.target.value))}
              className="w-full accent-indigo-600 mt-2 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              분할 수령 기간 (비교용)
            </label>
            <select
              value={payoutYears}
              onChange={(e) => setPayoutYears(Number(e.target.value))}
              className="w-full h-10 px-2.5 rounded-xl bg-white border-2 border-emerald-400 text-xs font-bold text-emerald-900"
            >
              <option value={10}>10년 (120개월)</option>
              <option value={15}>15년 (180개월)</option>
              <option value={20}>20년 (240개월)</option>
              <option value={25}>25년 (300개월 · 권장)</option>
              <option value={30}>30년 (360개월)</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              정년 시 근속연수 (년)
            </label>
            <input
              type="number"
              min={1}
              max={45}
              value={serviceYears}
              onChange={(e) =>
                setServiceYears(Math.max(1, Number(e.target.value) || 1))
              }
              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              정년 예상 총 적립금 (2044.08)
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
              {dcSim.projectedCorpus.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              원금 {dcSim.projectedPrincipal.toLocaleString()} + 수익{' '}
              {dcSim.projectedEarnings.toLocaleString()}
            </div>
          </div>

          <div className="bg-rose-50/60 border border-rose-200 rounded-xl p-4">
            <div className="text-xs font-medium text-rose-700">
              일시금 수령 시 퇴직소득세
            </div>
            <div className="text-lg font-bold text-rose-800 mt-1 tabular-nums">
              {dcSim.lumpSumTax.totalLumpSumTax.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              실효세율 {(dcSim.lumpSumTax.effectiveRate * 100).toFixed(2)}% (근속{' '}
              {serviceYears}년 공제)
            </div>
          </div>

          <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
            <div className="text-xs font-medium text-emerald-700">
              {dcSim.payoutYears}년 분할 수령 시 퇴직세 절감
            </div>
            <div className="text-lg font-bold text-emerald-800 mt-1 tabular-nums">
              -{dcSim.totalRetireTaxSaved.toLocaleString()}원 절세
            </div>
            <div className="text-[11px] text-emerald-800/80 mt-1 tabular-nums">
              퇴직세 실납부 {dcSim.totalRetireTaxPaid.toLocaleString()}원 (운용수익세{' '}
              {dcSim.totalEarningsTaxPaid.toLocaleString()}원 별도)
            </div>
          </div>

          <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-4">
            <div className="text-xs font-medium text-blue-700">
              분할 수령 세후 월 평균 ({dcSim.totalMonths}개월)
            </div>
            <div className="text-lg font-bold text-blue-900 mt-1 tabular-nums">
              월 {dcSim.avgMonthlyNet.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              세전 월 {dcSim.monthlyGross.toLocaleString()}원 · 총 세후{' '}
              {(dcSim.totalNetReceived / 100000000).toFixed(2)}억 원
            </div>
          </div>
        </div>

        <div className="space-y-2.5">
          <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <CalendarRange className="w-4 h-4 text-emerald-600" />
            <span>
              분할 수령 연차별 구간 세후 월 실수령액 (세법상 원금 선인출 → 운용수익 후인출 적용)
            </span>
          </h4>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">수령 구간</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">지급 기간 (연령)</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">적용 세목 · 감면율</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">세전 월 수령액</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">예상 월 세금</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">세후 월 실수령액</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {dcSim.phases.map((phase) => (
                  <tr
                    key={phase.phaseLabel}
                    className="hover:bg-slate-50 transition"
                  >
                    <td className="py-3 px-3.5 font-bold text-slate-900 whitespace-nowrap">
                      {phase.phaseLabel} ({phase.yearsCount}년)
                    </td>
                    <td className="py-3 px-3.5 text-slate-700 font-mono text-xs whitespace-nowrap">
                      {phase.periodLabel}
                      <span className="block font-sans text-[11px] text-slate-500">
                        {phase.ageRangeLabel}
                      </span>
                    </td>
                    <td className="py-3 px-3.5 text-xs font-medium text-emerald-800">
                      {phase.taxDetailLabel}
                    </td>
                    <td className="py-3 px-3.5 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                      월 {phase.avgMonthlyGross.toLocaleString()}원
                    </td>
                    <td className="py-3 px-3.5 text-right font-medium text-rose-700 tabular-nums whitespace-nowrap">
                      -{phase.avgMonthlyTax.toLocaleString()}원
                    </td>
                    <td className="py-3 px-3.5 text-right font-bold text-blue-800 text-sm md:text-base tabular-nums whitespace-nowrap">
                      월 {phase.avgMonthlyNet.toLocaleString()}원
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-2.5">
          <h4 className="text-sm font-bold text-slate-900">
            분할 수령 기간별(15년 · 20년 · 25년 · 30년) 월 실수령액 및 총 세금 비교
          </h4>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">수령 기간</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">지급 기간 (시작 – 종료)</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">세전 월 수령액</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">세후 월 평균 실수령액</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">퇴직세 절세액</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">총 세후 수령 합계</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {durationComparisons.map((item) => {
                  const isSelected = item.payoutYears === payoutYears;
                  return (
                    <tr
                      key={item.payoutYears}
                      onClick={() => setPayoutYears(item.payoutYears)}
                      className={`cursor-pointer transition ${
                        isSelected
                          ? 'bg-emerald-50/80 font-semibold'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-3.5 font-bold text-slate-900 whitespace-nowrap">
                        {item.payoutYears}년 ({item.totalMonths}개월)
                        {isSelected && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                            선택됨
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-xs text-slate-600 font-mono whitespace-nowrap">
                        {item.startYm} – {item.endYm}
                      </td>
                      <td className="py-3 px-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                        월 {item.monthlyGross.toLocaleString()}원
                      </td>
                      <td className="py-3 px-3.5 text-right font-bold text-blue-800 tabular-nums whitespace-nowrap">
                        월 {item.avgMonthlyNet.toLocaleString()}원
                      </td>
                      <td className="py-3 px-3.5 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                        -{item.totalRetireTaxSaved.toLocaleString()}원
                      </td>
                      <td className="py-3 px-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                        {item.totalNetReceived.toLocaleString()}원
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 신한은행 DC형 실제 입금·배당·이자 원장 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-blue-600" />
            <span>신한은행 DC형 퇴직연금 실제 납입 원장 (DB 연동)</span>
          </h3>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            전체 {dcTransactions.length}건 · 총 합계{' '}
            {ledgerStats.ledgerTotal.toLocaleString()}원
          </span>
        </div>

        {/* 부담금 · 배당 · 이자 등록 / 수정 폼 */}
        <div
          ref={txFormRef}
          className={`rounded-xl p-4 space-y-3 transition ${
            editingTxId !== null
              ? 'bg-amber-50/40 border-2 border-amber-400'
              : 'bg-slate-50 border border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-800">
              {editingTxId !== null
                ? '선택한 DC 원장 내역 수정 모드'
                : '신한은행 DC 부담금 · 배당 · 이자 신규 등록'}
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
                거래일자
              </label>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-mono font-semibold text-slate-900"
              />
            </div>

            <div className="md:col-span-3">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                구분 (신한은행 통장 명칭)
              </label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value)}
                className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800"
              >
                {DC_TX_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2">
              <div className="flex items-center justify-between gap-1 mb-1">
                <label className="block text-[11px] font-bold text-slate-700">
                  금액 (원)
                </label>
                {txAmountKoreanWon && (
                  <span className="text-[10px] font-bold text-emerald-700 tabular-nums truncate">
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
                placeholder="예: 4104680"
                className={`w-full h-10 px-3 rounded-xl bg-white border-2 text-sm font-bold tabular-nums focus:outline-none ${
                  isSelectedDividend
                    ? 'border-violet-400 text-violet-800 focus:border-violet-600'
                    : isSelectedInterest
                    ? 'border-sky-400 text-sky-800 focus:border-sky-600'
                    : 'border-emerald-400 text-emerald-800 focus:border-emerald-600'
                }`}
              />
            </div>

            <div className={editingTxId !== null ? 'md:col-span-2' : 'md:col-span-3'}>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                비고
              </label>
              <input
                type="text"
                value={txMemo}
                onChange={(e) => setTxMemo(e.target.value)}
                placeholder={selectedTxMeta?.placeholder || '비고 입력 (선택)'}
                className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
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
                    : isSelectedDividend
                    ? 'bg-violet-600 hover:bg-violet-700'
                    : isSelectedInterest
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                }`}
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isSavingTx
                    ? '저장 중...'
                    : editingTxId !== null
                    ? '수정 저장'
                    : isSelectedDividend
                    ? '배당 등록'
                    : isSelectedInterest
                    ? '이자 등록'
                    : '납입금 등록'}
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

          {(isSelectedDividend || isSelectedInterest) && (
            <div className="text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-1.5">
              배당(주식현금배당)과 이자(고유대이자)는 운용수익으로 분류되어 원장 합계에는 포함되지만, 순수 납입원금(수익률 분모·퇴직소득세 원금)에서는 자동 제외됩니다.
            </div>
          )}
        </div>

        {/* 연도 필터 & 최근 12건 보기 */}
        <LedgerFilterBar
          years={dcAvailableYears}
          selectedYear={effectiveTxYear}
          onYearChange={handleDcYearChange}
          showRecentOnly={showRecentTxOnly}
          onToggleRecentOnly={setShowRecentTxOnly}
          totalCount={yearFilteredDcTxs.length}
          visibleCount={displayedDcTxs.length}
          accent="blue"
        />

        {/* 모바일 스크롤 안내 */}
        {displayedDcTxs.length > 0 && (
          <div className="md:hidden text-[11px] text-slate-400 text-right -mb-2">
            ← 표를 좌우로 스크롤할 수 있습니다 (우측 관리 버튼 고정)
          </div>
        )}

        {/* 납입 원장 테이블 */}
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-3 px-4 whitespace-nowrap">거래일자</th>
                <th className="py-3 px-4 whitespace-nowrap">구분</th>
                <th className="py-3 px-4 whitespace-nowrap">과세코드</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">금액</th>
                <th className="py-3 px-4 whitespace-nowrap">비고</th>
                <th className="py-3 px-4 text-center whitespace-nowrap sticky right-0 bg-slate-50 border-l border-slate-200/80">
                  관리
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {displayedDcTxs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-xs text-slate-500">
                    등록된 DC 퇴직연금 내역이 없습니다. 위 입력칸에서 내역을 등록해 보세요.
                  </td>
                </tr>
              ) : (
                displayedDcTxs.map((tx) => {
                  const isEditing = editingTxId === tx.id;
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
                      <td className="py-3 px-4 font-mono font-medium text-slate-700 whitespace-nowrap">
                        {formatTxDate(tx.tx_date)}
                        {isEditing && (
                          <span className="ml-1.5 text-[10px] font-sans px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                            수정중
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-800 whitespace-nowrap">
                        {tx.tx_type}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-md border font-semibold text-xs whitespace-nowrap ${
                            dividendRow
                              ? 'bg-violet-50 border-violet-200 text-violet-700'
                              : interestRow
                              ? 'bg-sky-50 border-sky-200 text-sky-700'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          }`}
                        >
                          {tx.tax_tag}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-bold tabular-nums whitespace-nowrap ${
                          dividendRow
                            ? 'text-violet-700'
                            : interestRow
                            ? 'text-sky-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {dividendRow || interestRow
                          ? `+${absAmt.toLocaleString()}원`
                          : `${absAmt.toLocaleString()}원`}
                      </td>
                      <td className="py-3 px-4 text-slate-600 text-xs min-w-[160px]">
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
                <td colSpan={3} className="py-3.5 px-4 text-xs md:text-sm whitespace-nowrap">
                  {effectiveTxYear === 'ALL'
                    ? '신한은행 DC 원장 총 합계'
                    : `${effectiveTxYear}년 신한은행 DC 원장 합계`}{' '}
                  (총 {yearFilteredDcTxs.length}건)
                </td>
                <td className="py-3.5 px-4 text-right text-sm md:text-base text-emerald-800 tabular-nums whitespace-nowrap">
                  {filteredDcLedgerStats.ledgerTotal.toLocaleString()}원
                </td>
                <td className="py-3.5 px-4 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                  납입원금 {filteredDcLedgerStats.purePrincipal.toLocaleString()}원
                  {filteredDcLedgerStats.totalDividend > 0 && (
                    <span className="text-violet-700">
                      {' '}
                      · 배당 +{filteredDcLedgerStats.totalDividend.toLocaleString()}원
                    </span>
                  )}
                  {filteredDcLedgerStats.totalInterest > 0 && (
                    <span className="text-sky-700">
                      {' '}
                      · 이자 +{filteredDcLedgerStats.totalInterest.toLocaleString()}원
                    </span>
                  )}
                </td>
                <td className="py-3.5 px-4 sticky right-0 bg-slate-100 border-l border-slate-200/80" />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
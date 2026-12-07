'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  Coins,
  Save,
  Pencil,
  Trash2,
  TrendingUp,
  X,
  SlidersHorizontal,
  ShieldCheck,
  ReceiptText,
  Calculator,
  RotateCcw,
} from 'lucide-react';
import { usePersistentState } from '@/lib/usePersistentState';
import { useLedgerFilter } from '@/lib/useLedgerFilter';
import { getDcTaxPolicyRates } from '@/lib/dcTaxUtils';
import { simulatePersonalPension } from '@/lib/personalPensionUtils';
import {
  TransactionRow,
  PortfolioHoldingRow,
  PolicyRuleRow,
} from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';
import { formatTxDate, getTodayDateStr } from '@/lib/dateUtils';
import {
  isDividendTx,
  isInterestTx,
  parseNumericInput,
  sumHoldingsEval,
  formatKoreanWon,
} from '@/lib/txUtils';
import {
  savePersonalTxAction,
  deletePersonalTxAction,
} from '@/app/actions/personalPension';
import PortfolioSection, {
  PortfolioAccountOption,
} from '@/components/common/PortfolioSection';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';
import LedgerFilterBar from '@/components/common/LedgerFilterBar';

interface PersonalPensionTabProps {
  personalTransactions: TransactionRow[];
  personalHoldings: PortfolioHoldingRow[];
  policyRules: PolicyRuleRow[];
}

type AccountFilter = 'ALL' | 'PENSION_SAVINGS_1' | 'IRP_PERSONAL';
type PersonalAccountCode = 'PENSION_SAVINGS_1' | 'IRP_PERSONAL';

const getTxYear = (tx: TransactionRow) => formatTxDate(tx.tx_date).slice(0, 4);

const PERSONAL_ACCOUNTS: readonly PortfolioAccountOption[] = [
  {
    code: 'PENSION_SAVINGS_1',
    shortLabel: '연금저축1',
    filterLabel: '연금저축1 (위험 100%)',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  {
    code: 'IRP_PERSONAL',
    shortLabel: '개인형 IRP',
    filterLabel: '개인형 IRP (위험 70%)',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
] as const;

const ACCOUNT_META: Record<
  PersonalAccountCode,
  { short: string; badgeClass: string }
> = {
  PENSION_SAVINGS_1: {
    short: '연금저축1',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  IRP_PERSONAL: {
    short: '개인형 IRP',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
};

const PERSONAL_TX_TYPE_OPTIONS = [
  {
    value: '입금(세액공제)',
    label: '입금(세액공제)',
    placeholder: '예: 월 정기 세액공제 적립금 입금',
  },
  {
    value: '입금(비공제/추가)',
    label: '입금(비공제/추가)',
    placeholder: '예: 세액공제 한도 외 추가 납입금',
  },
  {
    value: '입금(ISA만기전환)',
    label: '입금(ISA만기전환)',
    placeholder: '예: 중개형 ISA 만기 자금 연금계좌 전환',
  },
  {
    value: '배당(분배금)',
    label: '배당(분배금)',
    placeholder: '예: 월배당 ETF 분배금 입금',
  },
  {
    value: '이자(예수금이자)',
    label: '이자(예수금이자)',
    placeholder: '예: 예수금 이용료 / 대기자금 이자',
  },
] as const;

export default function PersonalPensionTab({
  personalTransactions,
  personalHoldings,
  policyRules,
}: PersonalPensionTabProps) {
  const { showToast, confirmDelete } = useUiFeedback();
  const txFormRef = useRef<HTMLDivElement>(null);

  const currentYear = new Date().getFullYear();
  const policyTargetYear = Math.max(currentYear, 2044);

  // DB 정책 실시간 연동
  const psTaxCreditLimit = getPolicyValue(
    policyRules,
    'PENSION_SAVINGS_TAX_CREDIT_LIMIT',
    currentYear,
    6000000
  );
  const totalTaxCreditLimit = getPolicyValue(
    policyRules,
    'PENSION_TOTAL_TAX_CREDIT_LIMIT',
    currentYear,
    9000000
  );
  const separateTaxLimit = getPolicyValue(
    policyRules,
    'PENSION_SEPARATE_TAX_LIMIT',
    policyTargetYear,
    15000000
  );
  const irpRiskLimitPct = getPolicyValue(
    policyRules,
    'DC_RISK_ASSET_LIMIT',
    currentYear,
    70
  );

  const taxPolicyRates = useMemo(
    () => getDcTaxPolicyRates(policyRules, policyTargetYear),
    [policyRules, policyTargetYear]
  );

  const [accountFilter, setAccountFilter] = useState<AccountFilter>('ALL');
  const [taxCreditRatePct, setTaxCreditRatePct] = usePersistentState<
    13.2 | 16.5
  >('retire_sim_ps_credit_rate', 13.2);

  // 배당전환 수급 시뮬레이터 파라미터 (1번 총연금 탭과 동일 키 공유 · 영구 저장)
  const [monthlyDepositInput, setMonthlyDepositInput] =
    usePersistentState<string>('retire_sim_ps_monthly', '750000');
  const [isaTransferInput, setIsaTransferInput] = usePersistentState<string>(
    'retire_sim_ps_isa_transfer',
    '0'
  );
  const [accumReturnPct, setAccumReturnPct] = usePersistentState<number>(
    'retire_sim_ps_accum_return',
    6.0
  );
  const [dividendYieldPct, setDividendYieldPct] = usePersistentState<number>(
    'retire_sim_ps_div_yield',
    3.8
  );

  const handleResetPersonalSim = () => {
    setMonthlyDepositInput('750000');
    setIsaTransferInput('0');
    setAccumReturnPct(6.0);
    setDividendYieldPct(3.8);
    showToast('개인연금 배당 시뮬레이터 설정을 기본값으로 복원했습니다.', 'info');
  };

  // 원장 등록/수정 상태
  const [editingTxId, setEditingTxId] = useState<number | null>(null);
  const [txAccountCode, setTxAccountCode] =
    useState<PersonalAccountCode>('PENSION_SAVINGS_1');
  const [txDate, setTxDate] = useState<string>(() => getTodayDateStr());
  const [txType, setTxType] = useState<string>('입금(세액공제)');
  const [txAmount, setTxAmount] = useState<string>('');
  const [txMemo, setTxMemo] = useState<string>('');
  const [isSavingTx, setIsSavingTx] = useState<boolean>(false);

  // 1) 원장 집계 (전체 & 당해연도 세액공제 한도)
  const ledgerStats = useMemo(() => {
    let purePrincipalAll = 0;
    let purePrincipalPs = 0;
    let purePrincipalIrp = 0;
    let totalDividend = 0;
    let totalInterest = 0;

    let currentYearPsDeductible = 0;
    let currentYearIrpDeductible = 0;

    for (const tx of personalTransactions) {
      const amt = Math.abs(Number(tx.amount_krw) || 0);
      const txYear = Number(formatTxDate(tx.tx_date).slice(0, 4));

      if (isDividendTx(tx.tx_type)) {
        totalDividend += amt;
      } else if (isInterestTx(tx.tx_type)) {
        totalInterest += amt;
      } else {
        purePrincipalAll += amt;
        if (tx.account_code === 'PENSION_SAVINGS_1') {
          purePrincipalPs += amt;
        } else if (tx.account_code === 'IRP_PERSONAL') {
          purePrincipalIrp += amt;
        }

        if (txYear === currentYear && tx.tx_type === '입금(세액공제)') {
          if (tx.account_code === 'PENSION_SAVINGS_1') {
            currentYearPsDeductible += amt;
          } else if (tx.account_code === 'IRP_PERSONAL') {
            currentYearIrpDeductible += amt;
          }
        }
      }
    }

    const recognizedPs = Math.min(currentYearPsDeductible, psTaxCreditLimit);
    const recognizedTotal = Math.min(
      recognizedPs + currentYearIrpDeductible,
      totalTaxCreditLimit
    );
    const remainingTotalLimit = Math.max(
      0,
      totalTaxCreditLimit - recognizedTotal
    );
    const expectedRefundKrw = Math.round(
      recognizedTotal * (taxCreditRatePct / 100)
    );

    return {
      purePrincipalAll,
      purePrincipalPs,
      purePrincipalIrp,
      totalDividend,
      totalInterest,
      currentYearPsDeductible,
      currentYearIrpDeductible,
      recognizedTotal,
      remainingTotalLimit,
      expectedRefundKrw,
      progressPct:
        totalTaxCreditLimit > 0
          ? Math.min(100, (recognizedTotal / totalTaxCreditLimit) * 100)
          : 0,
    };
  }, [
    personalTransactions,
    currentYear,
    psTaxCreditLimit,
    totalTaxCreditLimit,
    taxCreditRatePct,
  ]);

  // 2) 상단 요약용 평가액 합계
  const evalSummary = useMemo(() => {
    const psEval = sumHoldingsEval(personalHoldings, 'PENSION_SAVINGS_1');
    const irpEval = sumHoldingsEval(personalHoldings, 'IRP_PERSONAL');
    const totalEvalAll = psEval + irpEval;
    const profitAllKrw = totalEvalAll - ledgerStats.purePrincipalAll;
    const returnAllPct =
      ledgerStats.purePrincipalAll > 0
        ? (profitAllKrw / ledgerStats.purePrincipalAll) * 100
        : 0;

    return { psEval, irpEval, totalEvalAll, profitAllKrw, returnAllPct };
  }, [personalHoldings, ledgerStats.purePrincipalAll]);

  const principalByAccount = useMemo(
    () => ({
      PENSION_SAVINGS_1: ledgerStats.purePrincipalPs,
      IRP_PERSONAL: ledgerStats.purePrincipalIrp,
    }),
    [ledgerStats.purePrincipalPs, ledgerStats.purePrincipalIrp]
  );

  // 3) 정년(2044.08) 배당전환 수급 & 분리과세 시뮬레이션 (1번 총연금 탭과 동일 엔진 공유)
  const dividendSim = useMemo(
    () =>
      simulatePersonalPension({
        currentPrincipalKrw: ledgerStats.purePrincipalAll,
        currentEvalKrw: evalSummary.totalEvalAll,
        monthlyDepositKrw: parseNumericInput(monthlyDepositInput),
        isaTransferKrw: parseNumericInput(isaTransferInput),
        accumReturnPct,
        dividendYieldPct,
        separateTaxLimitKrw: separateTaxLimit,
        taxRates: taxPolicyRates,
      }),
    [
      evalSummary.totalEvalAll,
      ledgerStats.purePrincipalAll,
      monthlyDepositInput,
      isaTransferInput,
      accumReturnPct,
      dividendYieldPct,
      separateTaxLimit,
      taxPolicyRates,
    ]
  );
  
  // 계좌 필터 + 공용 연도 필터 훅
  const accountFilteredTransactions = useMemo(() => {
    if (accountFilter === 'ALL') return personalTransactions;
    return personalTransactions.filter(
      (tx) => tx.account_code === accountFilter
    );
  }, [personalTransactions, accountFilter]);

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
    let purePrincipal = 0;
    let totalDividend = 0;
    let totalInterest = 0;
    for (const tx of filteredTransactions) {
      const amt = Math.abs(Number(tx.amount_krw) || 0);
      if (isDividendTx(tx.tx_type)) totalDividend += amt;
      else if (isInterestTx(tx.tx_type)) totalInterest += amt;
      else purePrincipal += amt;
    }
    return {
      purePrincipal,
      totalDividend,
      totalInterest,
      total: purePrincipal + totalDividend + totalInterest,
    };
  }, [filteredTransactions]);

  const handleSelectFilter = (next: string) => {
    const typed = next as AccountFilter;
    setAccountFilter(typed);
    if (typed !== 'ALL' && editingTxId === null) {
      setTxAccountCode(typed);
    }
  };

  // 원장 핸들러
  const resetTxForm = () => {
    setEditingTxId(null);
    setTxAccountCode(
      accountFilter === 'ALL' ? 'PENSION_SAVINGS_1' : accountFilter
    );
    setTxDate(getTodayDateStr());
    setTxType('입금(세액공제)');
    setTxAmount('');
    setTxMemo('');
  };

  const handleEditTx = (tx: TransactionRow) => {
    setEditingTxId(tx.id);
    setTxAccountCode(
      tx.account_code === 'IRP_PERSONAL' ? 'IRP_PERSONAL' : 'PENSION_SAVINGS_1'
    );
    setTxDate(formatTxDate(tx.tx_date));
    const matched = PERSONAL_TX_TYPE_OPTIONS.find(
      (opt) => opt.value === tx.tx_type
    );
    setTxType(matched ? matched.value : '입금(세액공제)');
    setTxAmount(String(Math.abs(Number(tx.amount_krw) || 0)));
    setTxMemo(tx.memo || '');
    txFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSaveTx = async () => {
    const amt = Math.round(Math.abs(parseNumericInput(txAmount)));
    if (amt <= 0 || isSavingTx) return;
    setIsSavingTx(true);
    try {
      const res = await savePersonalTxAction({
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
    const acctCode: PersonalAccountCode =
      tx.account_code === 'IRP_PERSONAL' ? 'IRP_PERSONAL' : 'PENSION_SAVINGS_1';
    const absAmt = Math.abs(Number(tx.amount_krw) || 0).toLocaleString();

    const confirmed = await confirmDelete({
      title: '개인연금 원장 내역을 삭제할까요?',
      description: `${formatTxDate(tx.tx_date)} · ${ACCOUNT_META[acctCode].short} · ${tx.tx_type} (${absAmt}원) 내역을 DB에서 영구 삭제합니다.`,
      confirmLabel: '원장 삭제',
    });
    if (!confirmed) return;

    setIsSavingTx(true);
    try {
      const res = await deletePersonalTxAction(tx.id);
      showToast(res.message, res.success ? 'success' : 'error');
      if (editingTxId === tx.id) resetTxForm();
    } catch {
      showToast('원장 삭제 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingTx(false);
    }
  };

  const isSelectedDividend = isDividendTx(txType);
  const isSelectedInterest = isInterestTx(txType);
  const selectedTxMeta = PERSONAL_TX_TYPE_OPTIONS.find(
    (opt) => opt.value === txType
  );
  const monthlyDepositKoreanWon = formatKoreanWon(monthlyDepositInput);
  const isaTransferKoreanWon = formatKoreanWon(isaTransferInput);
  const txAmountKoreanWon = formatKoreanWon(txAmount);

  return (
    <div className="space-y-6">
      {/* 상단 개인연금 통합 요약 + 당해연도 세액공제 한도 트래커 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-indigo-700 text-xs font-bold">
              <Coins className="w-4 h-4" />
              <span>4. 3층 개인연금 통합 관리 (미래에셋 연금저축1 · 개인형 IRP)</span>
            </div>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200 tabular-nums">
              DB 정책 연동: 세액공제 {(psTaxCreditLimit / 10000).toLocaleString()}만/
              {(totalTaxCreditLimit / 10000).toLocaleString()}만 · 분리과세 연{' '}
              {(separateTaxLimit / 10000).toLocaleString()}만
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-900">
            세액공제 적립 · 네이버 실시간 시세 · 정년 배당전환 수급 시뮬레이터
          </h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            미래에셋 연금저축1(연 600만)과 개인형 IRP(연 300만)의 실제 입금·보유 ETF를 통합 관리하고, 만 65세 정년 시 월배당 ETF 전환 수령액과 분리과세 한도를 실시간 점검합니다.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              ① 통합 순수 납입 원금
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
              {ledgerStats.purePrincipalAll.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              연금1 {ledgerStats.purePrincipalPs.toLocaleString()} + IRP{' '}
              {ledgerStats.purePrincipalIrp.toLocaleString()}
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
              연금1 {evalSummary.psEval.toLocaleString()} + IRP{' '}
              {evalSummary.irpEval.toLocaleString()}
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
              <span>③ 순수원금 대비 수익률 (손익)</span>
            </div>
            {evalSummary.totalEvalAll > 0 && ledgerStats.purePrincipalAll > 0 ? (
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

          <div className="bg-indigo-50/70 border border-indigo-200/80 rounded-xl p-4">
            <div className="text-xs font-medium text-indigo-700">
              ④ 만 65세 배당전환 세후 월배당
            </div>
            <div className="text-lg font-bold text-indigo-900 mt-1 tabular-nums">
              월 {dividendSim.firstPhaseMonthlyNet.toLocaleString()}원
            </div>
            <div className="text-[11px] text-indigo-800/80 font-semibold mt-1 tabular-nums">
              현재가치 약 월 {dividendSim.firstPhaseMonthlyNetReal.toLocaleString()}원 (연{' '}
              {dividendYieldPct}%)
            </div>
          </div>
        </div>

        {/* 당해연도 세액공제 한도 진행 바 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
              <Calculator className="w-4 h-4 text-indigo-600" />
              <span>
                {currentYear}년 세액공제 납입 현황 (
                {ledgerStats.recognizedTotal.toLocaleString()}원 /{' '}
                {totalTaxCreditLimit.toLocaleString()}원 ·{' '}
                {ledgerStats.progressPct.toFixed(1)}%)
              </span>
            </div>

            <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200 text-[11px]">
              <button
                type="button"
                onClick={() => setTaxCreditRatePct(13.2)}
                className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                  taxCreditRatePct === 13.2
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                13.2% (총급여 5,500만↑)
              </button>
              <button
                type="button"
                onClick={() => setTaxCreditRatePct(16.5)}
                className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                  taxCreditRatePct === 16.5
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                16.5% (총급여 5,500만↓)
              </button>
            </div>
          </div>

          <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${ledgerStats.progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 tabular-nums">
            <span>
              연금저축1:{' '}
              <strong>
                {ledgerStats.currentYearPsDeductible.toLocaleString()}원
              </strong>{' '}
              (인정한도 {(psTaxCreditLimit / 10000).toLocaleString()}만) · 개인형
              IRP:{' '}
              <strong>
                {ledgerStats.currentYearIrpDeductible.toLocaleString()}원
              </strong>
            </span>
            <span className="font-bold text-emerald-700">
              예상 연말정산 환급액: 약{' '}
              {ledgerStats.expectedRefundKrw.toLocaleString()}원 (잔여 한도{' '}
              {ledgerStats.remainingTotalLimit.toLocaleString()}원)
            </span>
          </div>
        </div>
      </div>

      {/* 공용 실제 투자 포트폴리오 관리 */}
      <PortfolioSection
        title="미래에셋 개인연금 보유 ETF · 현금성 대기자산 · IRP 위험자산 한도 점검"
        theme="indigo"
        accounts={PERSONAL_ACCOUNTS}
        holdings={personalHoldings}
        principalByAccount={principalByAccount}
        principalLabel="순수원금 대비"
        accountFilter={accountFilter}
        onAccountFilterChange={handleSelectFilter}
        allFilterLabel="전체 통합 (연금1 + IRP)"
        totalRowLabelAll="개인연금 전체 투자 자산 총 합계"
        riskLimitConfig={{
          targetAccountCode: 'IRP_PERSONAL',
          limitPct: irpRiskLimitPct,
          titlePrefix: '[개인형 IRP 전용 한도 점검]',
          hideWhenFilterAccount: 'PENSION_SAVINGS_1',
        }}
        infoPill={
          accountFilter === 'PENSION_SAVINGS_1'
            ? '연금저축1은 법정 위험자산 제한 없이 주식형 ETF 100% 투자 가능'
            : undefined
        }
        infoPillTone="indigo"
        tickerPlaceholder="458730"
        productPlaceholder="예: TIGER 미국배당다우존스"
        qtyPlaceholder="100"
      />

      {/* 정년(2044.08) 배당전환 수급 & 분리과세 시뮬레이터 */}
      <div className="bg-white border-2 border-emerald-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
              <SlidersHorizontal className="w-4 h-4" />
              <span>
                정년(2044.08) 월배당 ETF 전환 수급 & 분리과세(1,500만 원) 시뮬레이터
              </span>
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
              실제 평가액({dividendSim.startBalance.toLocaleString()}원) 출발 → 정년 원금보존형 배당 현금흐름
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
            <span
              className={`px-2.5 py-1 rounded-lg border flex items-center gap-1 ${
                dividendSim.isOverSeparateLimit
                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                  : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                {dividendSim.isOverSeparateLimit
                  ? `분리과세 한도(${(separateTaxLimit / 10000).toLocaleString()}만) 초과 주의`
                  : `분리과세 한도(${(separateTaxLimit / 10000).toLocaleString()}만) 이내 안전`}
              </span>
            </span>
            <button
              type="button"
              onClick={handleResetPersonalSim}
              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
              title="배당 시뮬레이터 설정을 기본값으로 복원"
            >
              <RotateCcw className="w-3 h-3" />
              <span>기본값</span>
            </button>
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                월 적립액 합계 (원)
              </label>
              {monthlyDepositKoreanWon && (
                <span className="text-[10px] font-bold text-indigo-700 tabular-nums">
                  {monthlyDepositKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={50000}
              value={monthlyDepositInput}
              onChange={(e) => setMonthlyDepositInput(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-1 mb-1">
              <label className="block text-[11px] font-bold text-slate-700">
                2028 ISA 만기전환 (원)
              </label>
              {isaTransferKoreanWon && (
                <span className="text-[10px] font-bold text-emerald-700 tabular-nums">
                  {isaTransferKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={1000000}
              value={isaTransferInput}
              onChange={(e) => setIsaTransferInput(e.target.value)}
              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-900 tabular-nums"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              적립기 연평균 수익률:{' '}
              <span className="text-emerald-700">
                {accumReturnPct.toFixed(1)}%
              </span>
            </label>
            <input
              type="range"
              min={2}
              max={12}
              step={0.5}
              value={accumReturnPct}
              onChange={(e) => setAccumReturnPct(Number(e.target.value))}
              className="w-full accent-emerald-600 mt-2 cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              정년 후 전환 배당률:{' '}
              <span className="text-indigo-700">
                {dividendYieldPct.toFixed(1)}%
              </span>
            </label>
            <input
              type="range"
              min={2}
              max={7}
              step={0.2}
              value={dividendYieldPct}
              onChange={(e) => setDividendYieldPct(Number(e.target.value))}
              className="w-full accent-indigo-600 mt-2 cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="text-xs font-medium text-slate-500">
              2044년 8월 예상 총 적립금 ({dividendSim.monthsToRetire}개월 적립)
            </div>
            <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
              {dividendSim.projectedCorpus.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              원금 {dividendSim.projectedPrincipal.toLocaleString()} + 운용수익{' '}
              {dividendSim.projectedEarnings.toLocaleString()}
            </div>
          </div>

          <div
            className={`border rounded-xl p-4 ${
              dividendSim.isOverSeparateLimit
                ? 'bg-rose-50/70 border-rose-200'
                : 'bg-emerald-50/70 border-emerald-200'
            }`}
          >
            <div className="text-xs font-medium text-slate-600">
              연간 예상 배당 수령액 (세전)
            </div>
            <div
              className={`text-lg font-bold mt-1 tabular-nums ${
                dividendSim.isOverSeparateLimit
                  ? 'text-rose-800'
                  : 'text-emerald-800'
              }`}
            >
              연 {dividendSim.annualGrossDividend.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              저율 분리과세 한도 연 {separateTaxLimit.toLocaleString()}원 대비{' '}
              {(
                (dividendSim.annualGrossDividend / separateTaxLimit) *
                100
              ).toFixed(1)}
              %
            </div>
          </div>

          <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-4">
            <div className="text-xs font-medium text-indigo-700">
              만 65세 개시 월 세후 배당금 (5.5% 적용)
            </div>
            <div className="text-lg font-bold text-indigo-900 mt-1 tabular-nums">
              월 {dividendSim.firstPhaseMonthlyNet.toLocaleString()}원
            </div>
            <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
              현재가치 환산 약 월{' '}
              {dividendSim.firstPhaseMonthlyNetReal.toLocaleString()}원 (원금 유지
              가정)
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs md:text-sm">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-2.5 px-4 whitespace-nowrap">수령 연령 구간</th>
                <th className="py-2.5 px-4 whitespace-nowrap">지급 기간</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">연금소득세율</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">세전 월 배당</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">예상 월 세금</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">세후 월 배당 (명목)</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">현재가치 환산</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {dividendSim.ageBrackets.map((row) => (
                <tr key={row.label} className="hover:bg-slate-50 transition">
                  <td className="py-3 px-4 font-bold text-slate-900 whitespace-nowrap">
                    {row.label}
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {row.period}
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                    {row.taxRatePct}%
                  </td>
                  <td className="py-3 px-4 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    월 {row.monthlyGross.toLocaleString()}원
                  </td>
                  <td className="py-3 px-4 text-right text-rose-600 tabular-nums whitespace-nowrap">
                    -{row.monthlyTax.toLocaleString()}원
                  </td>
                  <td className="py-3 px-4 text-right font-bold text-indigo-800 text-sm md:text-base tabular-nums whitespace-nowrap">
                    월 {row.monthlyNetNominal.toLocaleString()}원
                  </td>
                  <td className="py-3 px-4 text-right font-semibold text-slate-600 tabular-nums whitespace-nowrap">
                    약 월 {row.monthlyNetReal.toLocaleString()}원
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 미래에셋 개인연금 실제 입금·배당·이자 원장 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <ReceiptText className="w-4 h-4 text-indigo-600" />
            <span>미래에셋 개인연금 실제 입금 · 배당 · 이자 원장 (DB 연동)</span>
          </h3>
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            {effectiveTxYear !== 'ALL' ? `${effectiveTxYear}년 ` : ''}
            {accountFilter === 'ALL' ? '전체' : ACCOUNT_META[accountFilter].short}{' '}
            {filteredTransactions.length}건 · 합계{' '}
            {filteredLedgerSummary.total.toLocaleString()}원
          </span>
        </div>

        {/* 원장 등록 / 수정 폼 */}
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
                ? '선택한 개인연금 원장 내역 수정 모드'
                : '미래에셋 연금저축1 · IRP 입금 · 배당 · 이자 신규 등록'}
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
                onChange={(e) =>
                  setTxAccountCode(e.target.value as PersonalAccountCode)
                }
                className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800"
              >
                <option value="PENSION_SAVINGS_1">연금저축1</option>
                <option value="IRP_PERSONAL">개인형 IRP</option>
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
                {PERSONAL_TX_TYPE_OPTIONS.map((opt) => (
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
                  <span className="text-[10px] font-bold text-indigo-700 tabular-nums truncate">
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
                  isSelectedDividend
                    ? 'border-violet-400 text-violet-800'
                    : isSelectedInterest
                    ? 'border-sky-400 text-sky-800'
                    : 'border-indigo-400 text-indigo-800'
                }`}
              />
            </div>

            <div className={editingTxId !== null ? 'md:col-span-1' : 'md:col-span-2'}>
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
                    : isSelectedDividend
                    ? 'bg-violet-600 hover:bg-violet-700'
                    : isSelectedInterest
                    ? 'bg-sky-600 hover:bg-sky-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                <Save className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {isSavingTx
                    ? '저장 중...'
                    : editingTxId !== null
                    ? '수정 저장'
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
          accent="indigo"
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
                  <td colSpan={7} className="py-8 text-center text-xs text-slate-500">
                    등록된 개인연금 원장 내역이 없습니다. 위 입력칸에서 연금저축1 또는 개인형 IRP 입금 내역을 등록해 보세요.
                  </td>
                </tr>
              ) : (
                displayedTransactions.map((tx) => {
                  const isEditing = editingTxId === tx.id;
                  const acctCode: PersonalAccountCode =
                    tx.account_code === 'IRP_PERSONAL'
                      ? 'IRP_PERSONAL'
                      : 'PENSION_SAVINGS_1';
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
                            dividendRow
                              ? 'bg-violet-50 border-violet-200 text-violet-700'
                              : interestRow
                              ? 'bg-sky-50 border-sky-200 text-sky-700'
                              : 'bg-indigo-50 border-indigo-200 text-indigo-700'
                          }`}
                        >
                          {tx.tax_tag}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-3.5 text-right font-bold tabular-nums whitespace-nowrap ${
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
                    ? '개인연금 원장 총 합계'
                    : `${ACCOUNT_META[accountFilter].short} 원장 총 합계`}{' '}
                  (총 {filteredTransactions.length}건)
                </td>
                <td className="py-3.5 px-3.5 text-right text-sm md:text-base text-indigo-800 tabular-nums whitespace-nowrap">
                  {filteredLedgerSummary.total.toLocaleString()}원
                </td>
                <td className="py-3.5 px-3.5 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                  납입원금 {filteredLedgerSummary.purePrincipal.toLocaleString()}원
                  {filteredLedgerSummary.totalDividend > 0 && (
                    <span className="text-violet-700">
                      {' '}
                      · 배당 +{filteredLedgerSummary.totalDividend.toLocaleString()}원
                    </span>
                  )}
                  {filteredLedgerSummary.totalInterest > 0 && (
                    <span className="text-sky-700">
                      {' '}
                      · 이자 +{filteredLedgerSummary.totalInterest.toLocaleString()}원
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
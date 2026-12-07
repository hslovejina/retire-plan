'use client';

import React, { useState, useMemo, useRef } from 'react';
import {
  PieChart,
  RefreshCw,
  Search,
  Save,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  X,
} from 'lucide-react';
import { PortfolioHoldingRow } from '@/types/pension';
import { InvestAccountCode } from '@/lib/accountSync';
import { classifyDcAssetType } from '@/lib/naverStock';
import { parseNumericInput, formatKoreanWon } from '@/lib/txUtils';
import RebalanceCalculator from '@/components/common/RebalanceCalculator';
import {
  lookupTickerAction,
  saveHoldingAction,
  updateCashHoldingAction,
  deleteHoldingAction,
  refreshHoldingPricesAction,
} from '@/app/actions/portfolio';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';

export interface PortfolioAccountOption {
  code: InvestAccountCode;
  shortLabel: string;
  filterLabel?: string;
  badgeClass: string;
}

export interface PortfolioSectionProps {
  title: string;
  theme: 'blue' | 'indigo' | 'amber';
  accounts: readonly PortfolioAccountOption[];
  holdings: PortfolioHoldingRow[];
  principalByAccount: Record<string, number>;
  principalLabel?: string;
  accountFilter?: string;
  onAccountFilterChange?: (next: string) => void;
  allFilterLabel?: string;
  totalRowLabelAll?: string;
  riskLimitConfig?: {
    targetAccountCode: InvestAccountCode;
    limitPct: number;
    titlePrefix?: string;
    showFooterLegend?: boolean;
    hideWhenFilterAccount?: string;
  };
  infoPill?: string;
  infoPillTone?: 'indigo' | 'teal';
  tickerPlaceholder?: string;
  productPlaceholder?: string;
  qtyPlaceholder?: string;
  saveButtonColorClass?: string;
}

const THEME_STYLES = {
  blue: {
    cardBorder: 'border-blue-200',
    headerText: 'text-blue-700',
    refreshBtn: 'bg-blue-600 hover:bg-blue-700',
    activeTab: 'text-blue-700',
    qtyBorder: 'border-blue-400 focus:border-blue-600',
    previewText: 'text-blue-800',
    weightText: 'text-indigo-700',
    totalText: 'text-blue-900',
    defaultSaveBtn: 'bg-emerald-600 hover:bg-emerald-700',
  },
  indigo: {
    cardBorder: 'border-indigo-200',
    headerText: 'text-indigo-700',
    refreshBtn: 'bg-indigo-600 hover:bg-indigo-700',
    activeTab: 'text-indigo-700',
    qtyBorder: 'border-indigo-400 focus:border-indigo-600',
    previewText: 'text-indigo-800',
    weightText: 'text-indigo-700',
    totalText: 'text-indigo-900',
    defaultSaveBtn: 'bg-indigo-600 hover:bg-indigo-700',
  },
  amber: {
    cardBorder: 'border-amber-200',
    headerText: 'text-amber-700',
    refreshBtn: 'bg-amber-600 hover:bg-amber-700',
    activeTab: 'text-amber-800',
    qtyBorder: 'border-amber-400 focus:border-amber-600',
    previewText: 'text-amber-800',
    weightText: 'text-amber-800',
    totalText: 'text-amber-900',
    defaultSaveBtn: 'bg-teal-600 hover:bg-teal-700',
  },
} as const;

export default function PortfolioSection({
  title,
  theme,
  accounts,
  holdings,
  principalByAccount,
  principalLabel = '순수원금 대비',
  accountFilter = 'ALL',
  onAccountFilterChange,
  allFilterLabel = '전체 통합',
  totalRowLabelAll = '실제 투자 자산 총 합계',
  riskLimitConfig,
  infoPill,
  infoPillTone = 'indigo',
  tickerPlaceholder = '069500',
  productPlaceholder = '예: ETF 상품명 입력',
  qtyPlaceholder = '100',
  saveButtonColorClass,
}: PortfolioSectionProps) {
  const { showToast, confirmDelete } = useUiFeedback();
  const formRef = useRef<HTMLDivElement>(null);
  const styles = THEME_STYLES[theme];
  const isMultiAccount = accounts.length > 1;
  const defaultAccountCode = accounts[0].code;

  const allowedAccounts = useMemo(
    () => accounts.map((a) => a.code),
    [accounts]
  );

  const accountMap = useMemo(() => {
    const map: Record<string, PortfolioAccountOption> = {};
    for (const acc of accounts) {
      map[acc.code] = acc;
    }
    return map;
  }, [accounts]);

  const [editingHoldingId, setEditingHoldingId] = useState<number | null>(null);
  const [holdingAccountCode, setHoldingAccountCode] =
    useState<InvestAccountCode>(defaultAccountCode);
  const [tickerInput, setTickerInput] = useState<string>('');
  const [productNameInput, setProductNameInput] = useState<string>('');
  const [priceInput, setPriceInput] = useState<string>('');
  const [avgBuyPriceInput, setAvgBuyPriceInput] = useState<string>('');
  const [qtyInput, setQtyInput] = useState<string>('');
  const [assetTypeOverride, setAssetTypeOverride] = useState<
    'AUTO' | '위험자산' | '안전자산'
  >('AUTO');
  const [isLookingUp, setIsLookingUp] = useState<boolean>(false);
  const [isSavingHolding, setIsSavingHolding] = useState<boolean>(false);
  const [isRefreshingAll, setIsRefreshingAll] = useState<boolean>(false);

  const [editingCashAccount, setEditingCashAccount] =
    useState<InvestAccountCode | null>(null);
  const [cashAmountInput, setCashAmountInput] = useState<string>('');

  const activeFilter = isMultiAccount ? accountFilter : defaultAccountCode;

  const stats = useMemo(() => {
    const investmentAll = holdings.filter((h) => !h.is_cash);
    const cashByAccount: Record<string, number> = {};
    for (const acc of accounts) {
      const cashRow = holdings.find(
        (h) => h.is_cash && h.account_code === acc.code
      );
      cashByAccount[acc.code] = Math.max(
        0,
        Math.round(Number(cashRow?.cash_amount_krw || 0))
      );
    }

    const mappedAll = investmentAll.map((h) => {
      const price = Number(h.current_price) || 0;
      const avgBuy = Math.max(0, Number(h.avg_buy_price) || 0);
      const qty = Number(h.quantity) || 0;
      const amount = Math.round(price * qty);
      const costBasis = avgBuy > 0 ? Math.round(avgBuy * qty) : 0;
      const itemProfit = costBasis > 0 ? amount - costBasis : 0;
      const itemReturnPct =
        costBasis > 0 ? (itemProfit / costBasis) * 100 : 0;
      const detectedType =
        h.asset_type === '안전자산' || h.asset_type === '위험자산'
          ? h.asset_type
          : classifyDcAssetType(h.product_name, false);

      return {
        ...h,
        priceNum: price,
        avgBuyNum: avgBuy,
        qtyNum: qty,
        amount,
        costBasis,
        itemProfit,
        itemReturnPct,
        resolvedAssetType: detectedType,
      };
    });

    const evalByAccount: Record<string, number> = {};
    for (const acc of accounts) {
      const invSum = mappedAll
        .filter((i) => i.account_code === acc.code)
        .reduce((s, i) => s + i.amount, 0);
      evalByAccount[acc.code] = invSum + (cashByAccount[acc.code] || 0);
    }

    const totalEvalAll = Object.values(evalByAccount).reduce((s, v) => s + v, 0);
    const totalPrincipalAll = accounts.reduce(
      (s, acc) => s + (principalByAccount[acc.code] || 0),
      0
    );

    const filteredItems =
      activeFilter === 'ALL'
        ? mappedAll
        : mappedAll.filter((i) => i.account_code === activeFilter);

    const filteredEvalTotal =
      activeFilter === 'ALL'
        ? totalEvalAll
        : evalByAccount[activeFilter] || 0;

    const filteredPrincipal =
      activeFilter === 'ALL'
        ? totalPrincipalAll
        : principalByAccount[activeFilter] || 0;

    const filteredProfitKrw = filteredEvalTotal - filteredPrincipal;
    const filteredReturnPct =
      filteredPrincipal > 0 ? (filteredProfitKrw / filteredPrincipal) * 100 : 0;

    // 매입단가가 입력된 종목들의 합산 평가손익
    const costKnownItems = filteredItems.filter((i) => i.costBasis > 0);
    const costKnownBasis = costKnownItems.reduce((s, i) => s + i.costBasis, 0);
    const costKnownEval = costKnownItems.reduce((s, i) => s + i.amount, 0);
    const costKnownProfit = costKnownEval - costKnownBasis;
    const costKnownReturnPct =
      costKnownBasis > 0 ? (costKnownProfit / costKnownBasis) * 100 : 0;

    let riskAmount = 0;
    let safeAmount = 0;
    let riskEvalTotal = 0;
    if (riskLimitConfig) {
      const targetCode = riskLimitConfig.targetAccountCode;
      const targetItems = mappedAll.filter((i) => i.account_code === targetCode);
      const targetCash = cashByAccount[targetCode] || 0;
      riskAmount = targetItems
        .filter((i) => i.resolvedAssetType === '위험자산')
        .reduce((s, i) => s + i.amount, 0);
      safeAmount =
        targetItems
          .filter((i) => i.resolvedAssetType === '안전자산')
          .reduce((s, i) => s + i.amount, 0) + targetCash;
      riskEvalTotal = evalByAccount[targetCode] || 0;
    }

    const riskRatioPct =
      riskEvalTotal > 0 ? (riskAmount / riskEvalTotal) * 100 : 0;
    const safeRatioPct =
      riskEvalTotal > 0 ? (safeAmount / riskEvalTotal) * 100 : 0;

    const latestPriceDate = mappedAll
      .map((i) =>
        i.price_updated_at ? new Date(i.price_updated_at).getTime() : 0
      )
      .reduce((max, cur) => (cur > max ? cur : max), 0);

    return {
      investmentAllCount: mappedAll.length,
      items: filteredItems.map((i) => ({
        ...i,
        weightPct:
          filteredEvalTotal > 0 ? (i.amount / filteredEvalTotal) * 100 : 0,
      })),
      cashByAccount,
      filteredEvalTotal,
      filteredPrincipal,
      filteredProfitKrw,
      filteredReturnPct,
      costKnownBasis,
      costKnownProfit,
      costKnownReturnPct,
      riskAmount,
      safeAmount,
      riskEvalTotal,
      riskRatioPct,
      safeRatioPct,
      latestPriceStr:
        latestPriceDate > 0
          ? new Date(latestPriceDate).toLocaleString('ko-KR', {
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            })
          : null,
    };
  }, [holdings, accounts, principalByAccount, activeFilter, riskLimitConfig]);

  const previewAssetType = useMemo(() => {
    if (assetTypeOverride !== 'AUTO') return assetTypeOverride;
    return classifyDcAssetType(productNameInput, false);
  }, [assetTypeOverride, productNameInput]);

  const previewMetrics = useMemo(() => {
    const p = parseNumericInput(priceInput);
    const avg = Math.max(0, parseNumericInput(avgBuyPriceInput));
    const q = parseNumericInput(qtyInput);
    const evalAmt = Math.round(p * q);
    const costAmt = avg > 0 ? Math.round(avg * q) : 0;
    const profit = costAmt > 0 ? evalAmt - costAmt : 0;
    const returnPct = costAmt > 0 ? (profit / costAmt) * 100 : 0;
    return { evalAmt, costAmt, profit, returnPct };
  }, [priceInput, avgBuyPriceInput, qtyInput]);

  const previewKoreanWon = formatKoreanWon(previewMetrics.evalAmt);
  const cashPreviewKoreanWon = formatKoreanWon(cashAmountInput);

  const visibleCashAccounts: InvestAccountCode[] =
    activeFilter === 'ALL'
      ? allowedAccounts
      : [activeFilter as InvestAccountCode];

  const totalRowTitle =
    activeFilter === 'ALL' || !isMultiAccount
      ? totalRowLabelAll
      : `${accountMap[activeFilter]?.shortLabel || ''} 투자 자산 총 합계`;

  const saveButtonLabel = isSavingHolding
    ? '저장 중...'
    : editingHoldingId !== null
    ? '수정 내용 저장'
    : '종목 DB 저장';

  const handleFilterClick = (next: string) => {
    onAccountFilterChange?.(next);
    if (next !== 'ALL' && editingHoldingId === null) {
      setHoldingAccountCode(next as InvestAccountCode);
    }
  };

  const resetHoldingForm = () => {
    setEditingHoldingId(null);
    setHoldingAccountCode(
      activeFilter === 'ALL'
        ? defaultAccountCode
        : (activeFilter as InvestAccountCode)
    );
    setTickerInput('');
    setProductNameInput('');
    setPriceInput('');
    setAvgBuyPriceInput('');
    setQtyInput('');
    setAssetTypeOverride('AUTO');
  };

  const handleLookupTicker = async () => {
    if (!tickerInput.trim() || isLookingUp) return;
    setIsLookingUp(true);
    try {
      const quote = await lookupTickerAction(tickerInput);
      if (quote.success) {
        setTickerInput(quote.ticker);
        setProductNameInput(quote.stockName);
        setPriceInput(String(quote.currentPrice));
        setAssetTypeOverride('AUTO');
        showToast(
          `네이버증권 조회 완료: ${quote.stockName} · ${quote.currentPrice.toLocaleString()}원 (${quote.assetType})`,
          'info'
        );
      } else {
        showToast(quote.message || '종목 시세를 불러오지 못했습니다.', 'error');
      }
    } catch {
      showToast('네이버증권 조회 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleEditHolding = (item: PortfolioHoldingRow) => {
    const validCode = accountMap[item.account_code]
      ? (item.account_code as InvestAccountCode)
      : defaultAccountCode;
    const avgBuy = Number(item.avg_buy_price) || 0;
    setEditingHoldingId(item.id);
    setHoldingAccountCode(validCode);
    setTickerInput(item.ticker || '');
    setProductNameInput(item.product_name || '');
    setPriceInput(String(Number(item.current_price) || 0));
    setAvgBuyPriceInput(avgBuy > 0 ? String(avgBuy) : '');
    setQtyInput(String(Number(item.quantity) || 0));
    setAssetTypeOverride(item.asset_type || 'AUTO');
    formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleSaveHolding = async () => {
    if (isSavingHolding) return;
    setIsSavingHolding(true);
    try {
      const res = await saveHoldingAction({
        id: editingHoldingId ?? undefined,
        accountCode: isMultiAccount ? holdingAccountCode : defaultAccountCode,
        allowedAccounts,
        productName: productNameInput,
        ticker: tickerInput,
        currentPrice: parseNumericInput(priceInput),
        avgBuyPrice: parseNumericInput(avgBuyPriceInput),
        quantity: parseNumericInput(qtyInput),
        assetTypeOverride,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) resetHoldingForm();
    } catch {
      showToast('종목 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingHolding(false);
    }
  };

  const handleDeleteHolding = async (
    id: number,
    productName: string,
    amount: number
  ) => {
    if (isSavingHolding) return;
    const confirmed = await confirmDelete({
      title: '보유 종목을 삭제할까요?',
      description: `[${productName}] (${amount.toLocaleString()}원) 항목을 포트폴리오에서 영구 삭제합니다.`,
      confirmLabel: '종목 삭제',
    });
    if (!confirmed) return;

    setIsSavingHolding(true);
    try {
      const res = await deleteHoldingAction(id, allowedAccounts);
      showToast(res.message, res.success ? 'success' : 'error');
      if (editingHoldingId === id) resetHoldingForm();
    } catch {
      showToast('종목 삭제 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingHolding(false);
    }
  };

  const handleRefreshAllPrices = async () => {
    if (isRefreshingAll) return;
    setIsRefreshingAll(true);
    try {
      const res = await refreshHoldingPricesAction(allowedAccounts);
      showToast(res.message, res.success ? 'info' : 'error');
    } catch {
      showToast('실시간 시세 갱신 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsRefreshingAll(false);
    }
  };

  const handleStartEditCash = (code: InvestAccountCode) => {
    setCashAmountInput(String(stats.cashByAccount[code] || 0));
    setEditingCashAccount(code);
  };

  const handleSaveCash = async (code: InvestAccountCode) => {
    if (isSavingHolding) return;
    setIsSavingHolding(true);
    try {
      const amt = Math.max(0, Math.round(parseNumericInput(cashAmountInput)));
      const res = await updateCashHoldingAction(code, amt, allowedAccounts);
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) setEditingCashAccount(null);
    } catch {
      showToast('현금성 대기자산 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsSavingHolding(false);
    }
  };

  const showRiskBar =
    Boolean(riskLimitConfig) &&
    activeFilter !== riskLimitConfig?.hideWhenFilterAccount;
  const isRiskOverLimit =
    riskLimitConfig !== undefined &&
    stats.riskRatioPct > riskLimitConfig.limitPct;
  const normalSaveBtnClass = saveButtonColorClass || styles.defaultSaveBtn;

  return (
    <div
      className={`bg-white border-2 ${styles.cardBorder} rounded-2xl p-5 md:p-6 shadow-xs space-y-5`}
    >
      {/* 헤더 + 실시간 시세 갱신 버튼 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div
            className={`flex items-center gap-2 text-xs font-bold ${styles.headerText}`}
          >
            <PieChart className="w-4 h-4" />
            <span>실제 투자 포트폴리오 관리 (네이버증권 실시간 현재가 · 종목별 수익률)</span>
          </div>
          <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
            {title}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {stats.latestPriceStr && (
            <span className="text-[11px] font-medium text-slate-500 tabular-nums">
              최근 시세 갱신: {stats.latestPriceStr}
            </span>
          )}
          <button
            type="button"
            onClick={handleRefreshAllPrices}
            disabled={isRefreshingAll || stats.investmentAllCount === 0}
            className={`px-3.5 py-2 rounded-xl ${styles.refreshBtn} disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer`}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isRefreshingAll ? 'animate-spin' : ''}`}
            />
            <span>
              {isRefreshingAll
                ? '시세 갱신 중...'
                : '네이버증권 현재가 실시간 갱신'}
            </span>
          </button>
        </div>
      </div>

      {/* 계좌 필터 탭 */}
      {isMultiAccount && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs">
            <button
              type="button"
              onClick={() => handleFilterClick('ALL')}
              className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                activeFilter === 'ALL'
                  ? `bg-white ${styles.activeTab} shadow-xs border border-slate-200`
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {allFilterLabel}
            </button>
            {accounts.map((acc) => (
              <button
                key={acc.code}
                type="button"
                onClick={() => handleFilterClick(acc.code)}
                className={`px-3 py-1.5 rounded-lg font-bold transition cursor-pointer ${
                  activeFilter === acc.code
                    ? `bg-white ${styles.activeTab} shadow-xs border border-slate-200`
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {acc.filterLabel || acc.shortLabel}
              </button>
            ))}
          </div>

          {infoPill && (
            <span
              className={`text-xs font-semibold px-3 py-1 rounded-full border ${
                infoPillTone === 'teal'
                  ? 'text-teal-800 bg-teal-50 border-teal-200'
                  : 'text-indigo-700 bg-indigo-50 border-indigo-200'
              }`}
            >
              {infoPill}
            </span>
          )}
        </div>
      )}

      {/* 위험자산 vs 안전자산 법정 한도 막대 바 */}
      {showRiskBar && riskLimitConfig && (
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              {riskLimitConfig.titlePrefix && (
                <span className="font-bold text-slate-800">
                  {riskLimitConfig.titlePrefix}
                </span>
              )}
              <span className="font-bold text-rose-700 tabular-nums">
                위험자산: {stats.riskRatioPct.toFixed(1)}% (
                {stats.riskAmount.toLocaleString()}원)
              </span>
              <span className="text-slate-300">|</span>
              <span className="font-bold text-emerald-700 tabular-nums">
                안전자산: {stats.safeRatioPct.toFixed(1)}% (
                {stats.safeAmount.toLocaleString()}원)
              </span>
            </div>

            {stats.riskEvalTotal > 0 && (
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-bold text-[11px] border ${
                  isRiskOverLimit
                    ? 'bg-rose-50 text-rose-700 border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {isRiskOverLimit ? (
                  <>
                    <AlertTriangle className="w-3 h-3" />
                    <span>위험자산 {riskLimitConfig.limitPct}% 한도 초과 주의</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>법정 위험자산 {riskLimitConfig.limitPct}% 한도 준수 중</span>
                  </>
                )}
              </span>
            )}
          </div>

          <div className="relative h-3.5 w-full rounded-full bg-slate-200 overflow-hidden flex">
            <div
              className="h-full bg-rose-500 transition-all duration-300"
              style={{ width: `${Math.min(100, stats.riskRatioPct)}%` }}
            />
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${Math.min(100, stats.safeRatioPct)}%` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-slate-900/70"
              style={{ left: `${riskLimitConfig.limitPct}%` }}
              title={`위험자산 한도 ${riskLimitConfig.limitPct}%`}
            />
          </div>

          {riskLimitConfig.showFooterLegend && (
            <div className="flex justify-between text-[11px] text-slate-500">
              <span>위험자산 (주식형·섹터 ETF)</span>
              <span>▲ 법정 한도선 ({riskLimitConfig.limitPct}%)</span>
              <span>안전자산 (채권혼합·TDF·현금성 대기자산)</span>
            </div>
          )}
        </div>
      )}

      {/* 보유 종목 등록 / 수정 폼 (2행 레이아웃으로 매입단가 입력 공간 확보) */}
      <div
        ref={formRef}
        className={`rounded-xl p-4 space-y-3 transition ${
          editingHoldingId !== null
            ? 'bg-amber-50/40 border-2 border-amber-400'
            : 'bg-slate-50/80 border border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-xs font-bold text-slate-800">
            {editingHoldingId !== null
              ? '보유 투자 종목 수정 모드'
              : '신규 투자 종목 등록 (종목코드 조회 시 상품명·현재가·자산구분 자동 완성)'}
          </div>
          {editingHoldingId !== null && (
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
              수정 중
            </span>
          )}
        </div>

        {/* 1행: 계좌 / 종목코드 / 상품명 / 자산구분 */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          {isMultiAccount && (
            <div className="md:col-span-2">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                계좌 선택
              </label>
              <select
                value={holdingAccountCode}
                onChange={(e) =>
                  setHoldingAccountCode(e.target.value as InvestAccountCode)
                }
                className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800"
              >
                {accounts.map((acc) => (
                  <option key={acc.code} value={acc.code}>
                    {acc.shortLabel}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              종목코드 (6자리)
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={tickerInput}
                onChange={(e) => setTickerInput(e.target.value)}
                placeholder={tickerPlaceholder}
                className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-mono font-bold text-slate-900"
              />
              <button
                type="button"
                onClick={handleLookupTicker}
                disabled={isLookingUp || !tickerInput.trim()}
                className="px-3 h-10 rounded-xl bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                title="네이버증권에서 종목명과 현재가 조회"
              >
                <Search className="w-3.5 h-3.5" />
                <span>{isLookingUp ? '조회중' : '조회'}</span>
              </button>
            </div>
          </div>

          <div className={isMultiAccount ? 'md:col-span-4' : 'md:col-span-6'}>
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              상품명
            </label>
            <input
              type="text"
              value={productNameInput}
              onChange={(e) => setProductNameInput(e.target.value)}
              placeholder={productPlaceholder}
              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-900"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              자산구분 (자동 판별)
            </label>
            <select
              value={assetTypeOverride}
              onChange={(e) =>
                setAssetTypeOverride(
                  e.target.value as 'AUTO' | '위험자산' | '안전자산'
                )
              }
              className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800"
            >
              <option value="AUTO">자동 ({previewAssetType})</option>
              <option value="위험자산">위험자산 (고정)</option>
              <option value="안전자산">안전자산 (고정)</option>
            </select>
          </div>
        </div>

        {/* 2행: 현재가 / 평균 매입단가(선택) / 보유 수량 */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              현재가 (원)
            </label>
            <input
              type="number"
              value={priceInput}
              onChange={(e) => setPriceInput(e.target.value)}
              placeholder="종목코드 조회 시 자동 입력"
              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-blue-800 tabular-nums"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              평균 매입단가 (원 · 선택, 입력 시 종목별 수익률 산출)
            </label>
            <input
              type="number"
              step="any"
              value={avgBuyPriceInput}
              onChange={(e) => setAvgBuyPriceInput(e.target.value)}
              placeholder="예: 12450 (미입력 시 수익률 생략)"
              className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800 tabular-nums"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block text-[11px] font-bold text-slate-700 mb-1">
              현재수량 (주)
            </label>
            <input
              type="number"
              step="any"
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              placeholder={qtyPlaceholder}
              className={`w-full h-10 px-3 rounded-xl bg-white border-2 ${styles.qtyBorder} text-xs font-bold text-slate-900 tabular-nums focus:outline-none`}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="text-xs text-slate-600 tabular-nums">
            예상 평가금액:{' '}
            <strong className={styles.previewText}>
              {previewMetrics.evalAmt.toLocaleString()}원
            </strong>
            {previewKoreanWon && (
              <span className="ml-1 text-[11px] font-semibold text-slate-500">
                ({previewKoreanWon})
              </span>
            )}
            {previewMetrics.costAmt > 0 && (
              <span
                className={`ml-2 font-bold ${
                  previewMetrics.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                · 예상 손익 {previewMetrics.profit >= 0 ? '+' : ''}
                {previewMetrics.profit.toLocaleString()}원 (
                {previewMetrics.returnPct >= 0 ? '+' : ''}
                {previewMetrics.returnPct.toFixed(1)}%)
              </span>
            )}
            {isMultiAccount && (
              <>
                {' '}
                · 계좌:{' '}
                <strong>{accountMap[holdingAccountCode]?.shortLabel}</strong>
              </>
            )}{' '}
            · 판별:{' '}
            <strong
              className={
                previewAssetType === '안전자산'
                  ? 'text-emerald-700'
                  : 'text-rose-700'
              }
            >
              {previewAssetType}
            </strong>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveHolding}
              disabled={
                isSavingHolding ||
                (!productNameInput.trim() && !tickerInput.trim())
              }
              className={`px-4 h-10 rounded-xl disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap ${
                editingHoldingId !== null
                  ? 'bg-amber-600 hover:bg-amber-700'
                  : normalSaveBtnClass
              }`}
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>{saveButtonLabel}</span>
            </button>

            {editingHoldingId !== null && (
              <button
                type="button"
                onClick={resetHoldingForm}
                disabled={isSavingHolding}
                className="px-3.5 h-10 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>수정 취소</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 모바일 가로 스크롤 안내 */}
      <div className="md:hidden text-[11px] text-slate-400 text-right -mb-3">
        ← 표를 좌우로 스크롤할 수 있습니다 (우측 관리 버튼 고정)
      </div>

      {/* 보유 투자 종목 테이블 */}
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs md:text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
            <tr>
              {isMultiAccount && <th className="py-3 px-3 whitespace-nowrap">계좌</th>}
              <th className="py-3 px-3 whitespace-nowrap">자산구분</th>
              <th className="py-3 px-3 whitespace-nowrap">상품명</th>
              <th className="py-3 px-3 whitespace-nowrap">종목코드</th>
              <th className="py-3 px-3 text-right whitespace-nowrap">현재가 / 매입단가</th>
              <th className="py-3 px-3 text-right whitespace-nowrap">현재수량</th>
              <th className="py-3 px-3 text-right whitespace-nowrap">평가금액</th>
              <th className="py-3 px-3 text-right whitespace-nowrap">종목 손익</th>
              <th className="py-3 px-3 text-right whitespace-nowrap">비율</th>
              <th className="py-3 px-3 text-center whitespace-nowrap sticky right-0 bg-slate-50 border-l border-slate-200/80">
                관리
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 bg-white">
            {stats.items.map((item) => {
              const isEditing = editingHoldingId === item.id;
              const accMeta = accountMap[item.account_code] || accounts[0];

              return (
                <tr
                  key={item.id}
                  className={`transition ${
                    isEditing ? 'bg-amber-50' : 'hover:bg-slate-50'
                  }`}
                >
                  {isMultiAccount && (
                    <td className="py-3 px-3">
                      <span
                        className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-md border whitespace-nowrap ${accMeta.badgeClass}`}
                      >
                        {accMeta.shortLabel}
                      </span>
                    </td>
                  )}
                  <td className="py-3 px-3">
                    <span
                      className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                        item.resolvedAssetType === '안전자산'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {item.resolvedAssetType}
                    </span>
                  </td>
                  <td className="py-3 px-3 font-semibold text-slate-900 min-w-[160px]">
                    {item.product_name}
                    {isEditing && (
                      <span className="ml-1.5 text-[10px] font-sans px-1.5 py-0.5 rounded bg-amber-200 text-amber-900">
                        수정중
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                    {item.ticker || '-'}
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                    <div className="font-semibold text-blue-700">
                      {item.priceNum.toLocaleString()}원
                    </div>
                    {item.avgBuyNum > 0 && (
                      <div className="text-[11px] text-slate-500">
                        매입 {item.avgBuyNum.toLocaleString()}원
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-700 tabular-nums whitespace-nowrap">
                    {item.qtyNum.toLocaleString()}주
                  </td>
                  <td className="py-3 px-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {item.amount.toLocaleString()}원
                  </td>
                  <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                    {item.costBasis > 0 ? (
                      <>
                        <div
                          className={`font-bold ${
                            item.itemProfit >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-600'
                          }`}
                        >
                          {item.itemReturnPct >= 0 ? '+' : ''}
                          {item.itemReturnPct.toFixed(1)}%
                        </div>
                        <div
                          className={`text-[11px] font-medium ${
                            item.itemProfit >= 0
                              ? 'text-emerald-700/90'
                              : 'text-rose-600/90'
                          }`}
                        >
                          {item.itemProfit >= 0 ? '+' : ''}
                          {item.itemProfit.toLocaleString()}원
                        </div>
                      </>
                    ) : (
                      <span className="text-slate-400 text-xs">-</span>
                    )}
                  </td>
                  <td
                    className={`py-3 px-3 text-right font-bold ${styles.weightText} tabular-nums whitespace-nowrap`}
                  >
                    {item.weightPct.toFixed(1)}%
                  </td>
                  <td
                    className={`py-3 px-3 sticky right-0 border-l border-slate-200/80 ${
                      isEditing ? 'bg-amber-50' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleEditHolding(item)}
                        className="p-1.5 rounded-lg bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 transition cursor-pointer"
                        title="수정"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteHolding(
                            item.id,
                            item.product_name,
                            item.amount
                          )
                        }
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

            {/* 계좌별 고정 항목: 현금성 대기자산 */}
            {visibleCashAccounts.map((code) => {
              const cashAmt = stats.cashByAccount[code] || 0;
              const cashPct =
                stats.filteredEvalTotal > 0
                  ? (cashAmt / stats.filteredEvalTotal) * 100
                  : 0;
              const isEditingThisCash = editingCashAccount === code;
              const accMeta = accountMap[code] || accounts[0];

              return (
                <tr
                  key={`cash-${code}`}
                  className="bg-emerald-50/60 hover:bg-emerald-50 transition"
                >
                  {isMultiAccount && (
                    <td className="py-3 px-3">
                      <span
                        className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-md border whitespace-nowrap ${accMeta.badgeClass}`}
                      >
                        {accMeta.shortLabel}
                      </span>
                    </td>
                  )}
                  <td className="py-3 px-3">
                    <span className="inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200 whitespace-nowrap">
                      안전자산
                    </span>
                  </td>
                  <td className="py-3 px-3 font-bold text-slate-900 whitespace-nowrap">
                    현금성 대기자산
                    <span className="ml-1.5 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-200 text-slate-600">
                      고정
                    </span>
                  </td>
                  <td className="py-3 px-3 text-slate-400">-</td>
                  <td className="py-3 px-3 text-right text-slate-400">-</td>
                  <td className="py-3 px-3 text-right text-slate-400">-</td>
                  <td className="py-3 px-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                    {isEditingThisCash ? (
                      <div className="flex flex-col items-end gap-0.5">
                        <input
                          type="number"
                          value={cashAmountInput}
                          onChange={(e) => setCashAmountInput(e.target.value)}
                          className="w-28 h-8 px-2 rounded-lg bg-white border-2 border-emerald-500 text-right text-xs font-bold text-slate-900 tabular-nums"
                        />
                        {cashPreviewKoreanWon && (
                          <span className="text-[10px] font-semibold text-emerald-700">
                            {cashPreviewKoreanWon}
                          </span>
                        )}
                      </div>
                    ) : (
                      `${cashAmt.toLocaleString()}원`
                    )}
                  </td>
                  <td className="py-3 px-3 text-right text-slate-400">-</td>
                  <td className="py-3 px-3 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                    {cashPct.toFixed(1)}%
                  </td>
                  <td className="py-3 px-3 text-center sticky right-0 bg-emerald-50 border-l border-emerald-200/70">
                    {isEditingThisCash ? (
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSaveCash(code)}
                          disabled={isSavingHolding}
                          className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          저장
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingCashAccount(null)}
                          className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                        >
                          취소
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleStartEditCash(code)}
                        className="px-2.5 py-1 rounded-lg bg-white hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                      >
                        금액 수정
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>

          <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
            <tr>
              <td
                colSpan={isMultiAccount ? 6 : 5}
                className="py-3.5 px-3 text-xs md:text-sm"
              >
                <span>{totalRowTitle}</span>
                {stats.filteredEvalTotal > 0 && stats.filteredPrincipal > 0 && (
                  <span
                    className={`ml-3 text-xs font-bold tabular-nums ${
                      stats.filteredProfitKrw >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-700'
                    }`}
                  >
                    ({principalLabel}{' '}
                    {stats.filteredReturnPct >= 0 ? '+' : ''}
                    {stats.filteredReturnPct.toFixed(2)}% /{' '}
                    {stats.filteredProfitKrw >= 0 ? '+' : ''}
                    {stats.filteredProfitKrw.toLocaleString()}원)
                  </span>
                )}
              </td>
              <td
                className={`py-3.5 px-3 text-right text-sm md:text-base ${styles.totalText} tabular-nums whitespace-nowrap`}
              >
                {stats.filteredEvalTotal.toLocaleString()}원
              </td>
              <td className="py-3.5 px-3 text-right text-xs tabular-nums whitespace-nowrap">
                {stats.costKnownBasis > 0 ? (
                  <span
                    className={
                      stats.costKnownProfit >= 0
                        ? 'text-emerald-700'
                        : 'text-rose-600'
                    }
                  >
                    {stats.costKnownReturnPct >= 0 ? '+' : ''}
                    {stats.costKnownReturnPct.toFixed(1)}%
                  </span>
                ) : (
                  <span className="text-slate-400">-</span>
                )}
              </td>
              <td className="py-3.5 px-3 text-right text-sm text-slate-900 tabular-nums whitespace-nowrap">
                {stats.filteredEvalTotal > 0 ? '100.0%' : '0.0%'}
              </td>
              <td className="py-3.5 px-3 sticky right-0 bg-slate-100 border-l border-slate-200/80" />
            </tr>
          </tfoot>
        </table>
      </div>
      {/* 목표 비중 & 리밸런싱 · 무매도 추가매수 계산기 */}
      <RebalanceCalculator
        storageKeyPrefix={`retire_rebal_${allowedAccounts.join('_')}_${activeFilter}`}
        items={stats.items.map((item) => ({
          id: item.id,
          productName: item.product_name,
          ticker: item.ticker,
          priceNum: item.priceNum,
          qtyNum: item.qtyNum,
          amount: item.amount,
          weightPct: item.weightPct,
          resolvedAssetType: item.resolvedAssetType,
        }))}
        cashAmount={visibleCashAccounts.reduce(
          (sum, code) => sum + (stats.cashByAccount[code] || 0),
          0
        )}
        totalEval={stats.filteredEvalTotal}
        riskLimitPct={showRiskBar ? riskLimitConfig?.limitPct : undefined}
        theme={theme}
      />
    </div>
  );
}
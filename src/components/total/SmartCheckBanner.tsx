'use client';

import React, { useMemo } from 'react';
import {
  BellRing,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import {
  TransactionRow,
  PortfolioHoldingRow,
  PolicyRuleRow,
  TabKey,
} from '@/types/pension';
import { getPolicyValue } from '@/lib/policyUtils';
import { formatTxDate } from '@/lib/dateUtils';
import { formatEokMan } from '@/lib/txUtils';

interface SmartCheckBannerProps {
  npsTransactions: TransactionRow[];
  personalTransactions: TransactionRow[];
  allHoldings: PortfolioHoldingRow[];
  policyRules: PolicyRuleRow[];
  isaDays: number;
  isaMatStr: string;
  isRefreshingAll: boolean;
  onRefreshPrices: () => void;
  onNavigateTab: (tab: TabKey) => void;
}

interface CheckAlert {
  id: string;
  tone: 'amber' | 'rose' | 'blue';
  label: string;
  actionText: string;
  onClick: () => void;
}

export default function SmartCheckBanner({
  npsTransactions,
  personalTransactions,
  allHoldings,
  policyRules,
  isaDays,
  isaMatStr,
  isRefreshingAll,
  onRefreshPrices,
  onNavigateTab,
}: SmartCheckBannerProps) {
  const alerts = useMemo<CheckAlert[]>(() => {
    const list: CheckAlert[] = [];
    const now = new Date();
    const currentYear = now.getFullYear();

    // 1) 전월 국민연금 급여분 미입력 확인 (2026-10 이후부터 적용)
    const prevMonthDt = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevYm = `${prevMonthDt.getFullYear()}-${String(
      prevMonthDt.getMonth() + 1
    ).padStart(2, '0')}`;

    if (prevYm >= '2026-10') {
      const hasPrevNps = npsTransactions.some(
        (tx) =>
          tx.tx_type !== '추납' &&
          formatTxDate(tx.tx_date).slice(0, 7) === prevYm
      );
      if (!hasPrevNps) {
        list.push({
          id: 'nps-missing',
          tone: 'blue',
          label: `전월(${prevYm}) 국민연금 납입 미입력`,
          actionText: '2번 탭 입력',
          onClick: () => onNavigateTab('national'),
        });
      }
    }

    // 2) 실시간 시세 갱신 7일 이상 경과 확인
    const tickerHoldings = allHoldings.filter(
      (h) => !h.is_cash && h.ticker && h.ticker.trim() !== ''
    );
    if (tickerHoldings.length > 0) {
      const latestMs = tickerHoldings.reduce((max, h) => {
        const ms = h.price_updated_at
          ? new Date(h.price_updated_at).getTime()
          : 0;
        return ms > max ? ms : max;
      }, 0);

      const elapsedDays =
        latestMs > 0
          ? Math.floor((now.getTime() - latestMs) / (1000 * 60 * 60 * 24))
          : 999;

      if (elapsedDays >= 7) {
        list.push({
          id: 'price-stale',
          tone: 'amber',
          label:
            latestMs === 0
              ? '보유 종목 실시간 시세 미갱신'
              : `시세 갱신 후 ${elapsedDays}일 경과`,
          actionText: isRefreshingAll ? '갱신 중...' : '지금 갱신',
          onClick: onRefreshPrices,
        });
      }
    }

    // 3) 당해 연도 개인연금 세액공제 잔여 한도 확인
    const psLimit = getPolicyValue(
      policyRules,
      'PENSION_SAVINGS_TAX_CREDIT_LIMIT',
      currentYear,
      6000000
    );
    const totalLimit = getPolicyValue(
      policyRules,
      'PENSION_TOTAL_TAX_CREDIT_LIMIT',
      currentYear,
      9000000
    );

    let yrPs = 0;
    let yrIrp = 0;
    for (const tx of personalTransactions) {
      if (tx.tx_type !== '입금(세액공제)') continue;
      if (Number(formatTxDate(tx.tx_date).slice(0, 4)) !== currentYear) continue;
      const amt = Math.abs(Number(tx.amount_krw) || 0);
      if (tx.account_code === 'PENSION_SAVINGS_1') yrPs += amt;
      else if (tx.account_code === 'IRP_PERSONAL') yrIrp += amt;
    }
    const recognized = Math.min(Math.min(yrPs, psLimit) + yrIrp, totalLimit);
    const remainCredit = Math.max(0, totalLimit - recognized);

    if (remainCredit > 0) {
      list.push({
        id: 'credit-remain',
        tone: 'blue',
        label: `${currentYear}년 세액공제 잔여 ${formatEokMan(remainCredit)}`,
        actionText: '4번 탭 확인',
        onClick: () => onNavigateTab('personal'),
      });
    }

    // 4) ISA 만기 60일 이내 임박 또는 만기 도래 확인
    if (isaDays <= 60) {
      list.push({
        id: 'isa-maturity',
        tone: 'rose',
        label:
          isaDays <= 0
            ? `중개형 ISA 만기 도래 (${isaMatStr})`
            : `중개형 ISA 만기 D-${isaDays}일 (${isaMatStr})`,
        actionText: '5번 탭 관리',
        onClick: () => onNavigateTab('emergency'),
      });
    }

    return list;
  }, [
    npsTransactions,
    personalTransactions,
    allHoldings,
    policyRules,
    isaDays,
    isaMatStr,
    isRefreshingAll,
    onRefreshPrices,
    onNavigateTab,
  ]);

  if (alerts.length === 0) {
    return (
      <div className="bg-emerald-50/80 border border-emerald-200 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-emerald-800">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>
            이번 달 스마트 점검 완료 — 전월 국민연금, 시세 갱신, 세액공제 한도, ISA 만기 모두 정상 상태입니다.
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-white border border-amber-200/90 rounded-2xl px-4 py-3 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
      <div className="flex items-center gap-2 text-xs font-bold text-amber-900 shrink-0">
        <BellRing className="w-4 h-4 text-amber-600 shrink-0" />
        <span>이번 달 점검 항목 ({alerts.length})</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {alerts.map((item) => {
          const toneClass =
            item.tone === 'rose'
              ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
              : item.tone === 'amber'
              ? 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200'
              : 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-200';

          return (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              disabled={item.id === 'price-stale' && isRefreshingAll}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60 ${toneClass}`}
            >
              {item.tone === 'rose' || item.tone === 'amber' ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : null}
              <span>{item.label}</span>
              <span className="inline-flex items-center gap-0.5 underline underline-offset-2 opacity-90">
                {item.id === 'price-stale' && isRefreshingAll ? (
                  <RefreshCw className="w-3 h-3 animate-spin" />
                ) : (
                  <>
                    <span>{item.actionText}</span>
                    <ArrowRight className="w-3 h-3" />
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
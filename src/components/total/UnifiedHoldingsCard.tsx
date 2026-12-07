'use client';

import React, { useState, useMemo } from 'react';
import {
  PieChart,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
} from 'lucide-react';
import { PortfolioHoldingRow } from '@/types/pension';
import { classifyDcAssetType } from '@/lib/naverStock';

interface UnifiedHoldingsCardProps {
  holdings: PortfolioHoldingRow[];
}

const ACCOUNT_SHORT_LABEL: Record<string, string> = {
  DC_SHINHAN: '신한DC',
  PENSION_SAVINGS_1: '연금1',
  IRP_PERSONAL: 'IRP',
  ISA_MIRAE: 'ISA',
  PENSION_SAVINGS_2: '연금2',
};

interface MergedHoldingRow {
  key: string;
  ticker: string;
  productName: string;
  assetType: '위험자산' | '안전자산';
  totalEval: number;
  totalCostBasis: number;
  totalQty: number;
  accounts: string[];
  profit: number;
  returnPct: number;
  weightPct: number;
}

export default function UnifiedHoldingsCard({
  holdings,
}: UnifiedHoldingsCardProps) {
  const [showAllRows, setShowAllRows] = useState(false);

  const summary = useMemo(() => {
    let riskEval = 0;
    let safeEtfEval = 0;
    let cashEval = 0;

    const map = new Map<
      string,
      {
        ticker: string;
        productName: string;
        assetType: '위험자산' | '안전자산';
        totalEval: number;
        totalCostBasis: number;
        totalQty: number;
        accountSet: Set<string>;
      }
    >();

    for (const h of holdings) {
      if (h.is_cash) {
        cashEval += Math.max(0, Math.round(Number(h.cash_amount_krw || 0)));
        continue;
      }

      const price = Number(h.current_price) || 0;
      const qty = Number(h.quantity) || 0;
      const avgBuy = Math.max(0, Number(h.avg_buy_price) || 0);
      const evalAmt = Math.round(price * qty);
      if (evalAmt <= 0 && qty <= 0) continue;

      const costBasis = avgBuy > 0 ? Math.round(avgBuy * qty) : 0;
      const resolvedType =
        h.asset_type === '안전자산' || h.asset_type === '위험자산'
          ? h.asset_type
          : classifyDcAssetType(h.product_name, false);

      if (resolvedType === '안전자산') safeEtfEval += evalAmt;
      else riskEval += evalAmt;

      const cleanTicker = (h.ticker || '').trim().toUpperCase();
      const key = cleanTicker || h.product_name.trim();
      const acctLabel = ACCOUNT_SHORT_LABEL[h.account_code] || h.account_code;

      const prev = map.get(key);
      if (prev) {
        prev.totalEval += evalAmt;
        prev.totalCostBasis += costBasis;
        prev.totalQty += qty;
        prev.accountSet.add(acctLabel);
      } else {
        map.set(key, {
          ticker: cleanTicker,
          productName: h.product_name,
          assetType: resolvedType,
          totalEval: evalAmt,
          totalCostBasis: costBasis,
          totalQty: qty,
          accountSet: new Set([acctLabel]),
        });
      }
    }

    const totalEval = riskEval + safeEtfEval + cashEval;

    const rows: MergedHoldingRow[] = Array.from(map.entries())
      .map(([key, item]) => {
        const profit =
          item.totalCostBasis > 0 ? item.totalEval - item.totalCostBasis : 0;
        const returnPct =
          item.totalCostBasis > 0 ? (profit / item.totalCostBasis) * 100 : 0;
        const weightPct =
          totalEval > 0 ? (item.totalEval / totalEval) * 100 : 0;
        return {
          key,
          ticker: item.ticker,
          productName: item.productName,
          assetType: item.assetType,
          totalEval: item.totalEval,
          totalCostBasis: item.totalCostBasis,
          totalQty: item.totalQty,
          accounts: Array.from(item.accountSet),
          profit,
          returnPct,
          weightPct,
        };
      })
      .sort((a, b) => b.totalEval - a.totalEval);

    const riskPct = totalEval > 0 ? (riskEval / totalEval) * 100 : 0;
    const safeEtfPct = totalEval > 0 ? (safeEtfEval / totalEval) * 100 : 0;
    const cashPct = totalEval > 0 ? (cashEval / totalEval) * 100 : 0;
    const topSingleRow = rows[0] || null;

    return {
      totalEval,
      riskEval,
      safeEtfEval,
      cashEval,
      riskPct,
      safeEtfPct,
      cashPct,
      rows,
      topSingleRow,
    };
  }, [holdings]);

  if (summary.totalEval === 0 && summary.rows.length === 0) {
    return null;
  }

  const displayedRows = showAllRows ? summary.rows : summary.rows.slice(0, 6);

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <PieChart className="w-4 h-4 text-indigo-600" />
          <span>전 계좌 통합 종목(티커) 합산 & 자산군 집중도</span>
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {summary.topSingleRow && summary.topSingleRow.weightPct >= 35 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 tabular-nums">
              <AlertTriangle className="w-3 h-3" />
              <span>
                단일 종목 최대 비중 {summary.topSingleRow.weightPct.toFixed(1)}%
              </span>
            </span>
          )}
          <span className="text-xs font-semibold text-slate-500 tabular-nums">
            고유 종목 {summary.rows.length}개 · 금융자산 총{' '}
            {summary.totalEval.toLocaleString()}원
          </span>
        </div>
      </div>

      {/* 전 계좌 위험/안전/현금 통합 비중 바 */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
          <div className="flex flex-wrap items-center gap-3 font-bold">
            <span className="text-rose-700">
              위험자산 {summary.riskPct.toFixed(1)}% (
              {summary.riskEval.toLocaleString()}원)
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-emerald-700">
              안전자산 ETF {summary.safeEtfPct.toFixed(1)}% (
              {summary.safeEtfEval.toLocaleString()}원)
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-sky-700">
              현금성 대기자산 {summary.cashPct.toFixed(1)}% (
              {summary.cashEval.toLocaleString()}원)
            </span>
          </div>
        </div>
        <div className="h-3.5 w-full rounded-full bg-slate-200 overflow-hidden flex">
          <div
            className="h-full bg-rose-500 transition-all duration-300"
            style={{ width: `${summary.riskPct}%` }}
            title="위험자산"
          />
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${summary.safeEtfPct}%` }}
            title="안전자산 ETF"
          />
          <div
            className="h-full bg-sky-500 transition-all duration-300"
            style={{ width: `${summary.cashPct}%` }}
            title="현금성 대기자산"
          />
        </div>
      </div>

      {/* 종목 합산 테이블 */}
      {summary.rows.length > 0 && (
        <div className="space-y-2">
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs md:text-sm">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">종목명 (코드)</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">분산 계좌</th>
                  <th className="py-2.5 px-3.5 whitespace-nowrap">자산구분</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">합산 평가액</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">합산 손익</th>
                  <th className="py-2.5 px-3.5 text-right whitespace-nowrap">전체 비중</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {displayedRows.map((row) => (
                  <tr key={row.key} className="hover:bg-slate-50 transition">
                    <td className="py-2.5 px-3.5 font-semibold text-slate-900 min-w-[180px]">
                      <span>{row.productName}</span>
                      {row.ticker && (
                        <span className="ml-1.5 font-mono text-[11px] font-normal text-slate-500">
                          {row.ticker}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <div className="flex flex-wrap items-center gap-1">
                        {row.accounts.map((acc) => (
                          <span
                            key={acc}
                            className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700"
                          >
                            {acc}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                          row.assetType === '안전자산'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-rose-50 text-rose-700 border-rose-200'
                        }`}
                      >
                        {row.assetType}
                      </span>
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {row.totalEval.toLocaleString()}원
                    </td>
                    <td className="py-2.5 px-3.5 text-right tabular-nums whitespace-nowrap">
                      {row.totalCostBasis > 0 ? (
                        <span
                          className={`font-bold ${
                            row.profit >= 0
                              ? 'text-emerald-700'
                              : 'text-rose-600'
                          }`}
                        >
                          {row.returnPct >= 0 ? '+' : ''}
                          {row.returnPct.toFixed(1)}%
                        </span>
                      ) : (
                        <span className="text-slate-400 text-xs">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 text-right font-bold text-indigo-700 tabular-nums whitespace-nowrap">
                      {row.weightPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {summary.rows.length > 6 && (
            <button
              type="button"
              onClick={() => setShowAllRows((v) => !v)}
              className="w-full py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-bold text-slate-600 flex items-center justify-center gap-1 transition cursor-pointer"
            >
              {showAllRows ? (
                <>
                  <span>상위 6개 종목만 접기</span>
                  <ChevronUp className="w-3.5 h-3.5" />
                </>
              ) : (
                <>
                  <span>전체 {summary.rows.length}개 종목 모두 보기</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
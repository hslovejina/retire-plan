'use client';

import React, { useMemo } from 'react';
import { Coins, TrendingUp, Wallet } from 'lucide-react';
import { TransactionRow } from '@/types/pension';
import { formatTxDate } from '@/lib/dateUtils';
import { isDividendTx, isInterestTx } from '@/lib/txUtils';

interface DividendInterestReportProps {
  dcTransactions: TransactionRow[];
  personalTransactions: TransactionRow[];
  emergencyTransactions: TransactionRow[];
}

const ACCOUNT_META: Record<string, { label: string; barColor: string }> = {
  DC_SHINHAN: { label: '신한은행 DC', barColor: 'bg-blue-600' },
  PENSION_SAVINGS_1: { label: '미래에셋 연금저축1', barColor: 'bg-indigo-600' },
  IRP_PERSONAL: { label: '미래에셋 개인형 IRP', barColor: 'bg-emerald-600' },
  ISA_MIRAE: { label: '미래에셋 중개형 ISA', barColor: 'bg-amber-500' },
  PENSION_SAVINGS_2: { label: '미래에셋 연금저축2', barColor: 'bg-teal-600' },
};

export default function DividendInterestReport({
  dcTransactions,
  personalTransactions,
  emergencyTransactions,
}: DividendInterestReportProps) {
  const currentYear = String(new Date().getFullYear());

  const stats = useMemo(() => {
    const all = [
      ...dcTransactions,
      ...personalTransactions,
      ...emergencyTransactions,
    ];

    let totalDividend = 0;
    let totalInterest = 0;
    let currentYearTotal = 0;
    let currentYearDividend = 0;
    let currentYearInterest = 0;
    let txCount = 0;

    const byYear: Record<
      string,
      { dividend: number; interest: number; total: number; count: number }
    > = {};
    const byAccount: Record<
      string,
      { dividend: number; interest: number; total: number }
    > = {};

    for (const tx of all) {
      const div = isDividendTx(tx.tx_type);
      const intr = isInterestTx(tx.tx_type);
      if (!div && !intr) continue;

      const amt = Math.abs(Number(tx.amount_krw) || 0);
      if (amt <= 0) continue;

      const yr = formatTxDate(tx.tx_date).slice(0, 4);
      const code = tx.account_code;
      txCount += 1;

      if (div) totalDividend += amt;
      else totalInterest += amt;

      if (yr === currentYear) {
        currentYearTotal += amt;
        if (div) currentYearDividend += amt;
        else currentYearInterest += amt;
      }

      if (!byYear[yr]) {
        byYear[yr] = { dividend: 0, interest: 0, total: 0, count: 0 };
      }
      if (div) byYear[yr].dividend += amt;
      else byYear[yr].interest += amt;
      byYear[yr].total += amt;
      byYear[yr].count += 1;

      if (!byAccount[code]) {
        byAccount[code] = { dividend: 0, interest: 0, total: 0 };
      }
      if (div) byAccount[code].dividend += amt;
      else byAccount[code].interest += amt;
      byAccount[code].total += amt;
    }

    const grandTotal = totalDividend + totalInterest;
    const yearRows = Object.entries(byYear)
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([year, data]) => ({ year, ...data }));

    const accountRows = Object.entries(byAccount)
      .sort(([, a], [, b]) => b.total - a.total)
      .map(([code, data]) => ({
        code,
        label: ACCOUNT_META[code]?.label || code,
        barColor: ACCOUNT_META[code]?.barColor || 'bg-slate-600',
        ...data,
        sharePct: grandTotal > 0 ? (data.total / grandTotal) * 100 : 0,
      }));

    return {
      txCount,
      totalDividend,
      totalInterest,
      grandTotal,
      currentYearTotal,
      currentYearDividend,
      currentYearInterest,
      yearRows,
      accountRows,
    };
  }, [
    dcTransactions,
    personalTransactions,
    emergencyTransactions,
    currentYear,
  ]);

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3.5">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-violet-700">
            <Coins className="w-4 h-4" />
            <span>전 계좌 배당금 · 이자 연간 누적 리포트 (3·4·5번 원장 자동 집계)</span>
          </div>
          <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
            비과세·과세이연 계좌 분배금 & 예수금 이자 수령 실적
          </h3>
        </div>
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-violet-50 text-violet-800 border border-violet-200 tabular-nums">
          총 {stats.txCount}건 수령 · 누적 {stats.grandTotal.toLocaleString()}원
        </span>
      </div>

      {stats.txCount === 0 ? (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs md:text-sm text-slate-500">
          아직 원장에 등록된 배당(분배금) 또는 이자 내역이 없습니다. 3~5번 탭 원장에서 배당·이자 거래를 입력하면 연간 누적 현금흐름이 자동 집계됩니다.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="bg-violet-50/70 border border-violet-200 rounded-xl p-4">
              <div className="text-xs font-medium text-violet-700 flex items-center gap-1">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>{currentYear}년 누적 배당 · 이자</span>
              </div>
              <div className="text-lg font-bold text-violet-950 mt-1 tabular-nums">
                +{stats.currentYearTotal.toLocaleString()}원
              </div>
              <div className="text-[11px] text-slate-600 mt-1 tabular-nums">
                월 환산 약 {Math.round(stats.currentYearTotal / 12).toLocaleString()}원
                (배당 {stats.currentYearDividend.toLocaleString()} · 이자{' '}
                {stats.currentYearInterest.toLocaleString()})
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-600 flex items-center gap-1">
                <Wallet className="w-3.5 h-3.5 text-indigo-600" />
                <span>전체 누적 ETF 배당(분배금)</span>
              </div>
              <div className="text-lg font-bold text-indigo-900 mt-1 tabular-nums">
                +{stats.totalDividend.toLocaleString()}원
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                전체 현금수익 중{' '}
                {stats.grandTotal > 0
                  ? ((stats.totalDividend / stats.grandTotal) * 100).toFixed(1)
                  : '0.0'}
                %
              </div>
            </div>

            <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-4">
              <div className="text-xs font-medium text-sky-700">
                전체 누적 예수금 · 고유대 이자
              </div>
              <div className="text-lg font-bold text-sky-900 mt-1 tabular-nums">
                +{stats.totalInterest.toLocaleString()}원
              </div>
              <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                전체 현금수익 중{' '}
                {stats.grandTotal > 0
                  ? ((stats.totalInterest / stats.grandTotal) * 100).toFixed(1)
                  : '0.0'}
                %
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* 계좌별 배당·이자 비중 */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="text-xs font-bold text-slate-800">
                계좌별 누적 배당 · 이자 수령액
              </div>
              <div className="space-y-2.5">
                {stats.accountRows.map((row) => (
                  <div key={row.code} className="space-y-1">
                    <div className="flex items-center justify-between text-xs tabular-nums">
                      <span className="font-semibold text-slate-800">
                        {row.label}
                      </span>
                      <span className="font-bold text-slate-900">
                        +{row.total.toLocaleString()}원 ({row.sharePct.toFixed(1)}%)
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
                      <div
                        className={`h-full ${row.barColor}`}
                        style={{ width: `${row.sharePct}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 연도별 추이 테이블 */}
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">연도</th>
                    <th className="py-2.5 px-3 text-right">배당(분배금)</th>
                    <th className="py-2.5 px-3 text-right">이자</th>
                    <th className="py-2.5 px-3 text-right">연간 합계</th>
                    <th className="py-2.5 px-3 text-right">월 평균</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 bg-white">
                  {stats.yearRows.map((row) => (
                    <tr key={row.year} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                        {row.year}년 ({row.count}건)
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-violet-700 tabular-nums">
                        +{row.dividend.toLocaleString()}원
                      </td>
                      <td className="py-2.5 px-3 text-right font-semibold text-sky-700 tabular-nums">
                        +{row.interest.toLocaleString()}원
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-900 tabular-nums">
                        +{row.total.toLocaleString()}원
                      </td>
                      <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums">
                        월 {Math.round(row.total / 12).toLocaleString()}원
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
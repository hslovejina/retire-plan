'use client';

import React, { useState, useMemo } from 'react';
import {
  Scale,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
} from 'lucide-react';
import { usePersistentState } from '@/lib/usePersistentState';
import { parseNumericInput, formatKoreanWon } from '@/lib/txUtils';

export interface RebalanceItem {
  id: number;
  productName: string;
  ticker: string;
  priceNum: number;
  qtyNum: number;
  amount: number;
  weightPct: number;
  resolvedAssetType: '위험자산' | '안전자산';
}

interface RebalanceCalculatorProps {
  storageKeyPrefix: string;
  items: RebalanceItem[];
  cashAmount: number;
  totalEval: number;
  riskLimitPct?: number;
  theme: 'blue' | 'indigo' | 'amber';
}

const EMPTY_WEIGHTS: Record<string, number> = {};

const THEME_ACCENT = {
  blue: {
    btnBg: 'bg-blue-50 hover:bg-blue-100 text-blue-800 border-blue-200',
    activeMode: 'bg-blue-600 text-white border-blue-600',
    inputBorder: 'border-blue-300 focus:border-blue-600 text-blue-900',
  },
  indigo: {
    btnBg: 'bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border-indigo-200',
    activeMode: 'bg-indigo-600 text-white border-indigo-600',
    inputBorder: 'border-indigo-300 focus:border-indigo-600 text-indigo-900',
  },
  amber: {
    btnBg: 'bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-200',
    activeMode: 'bg-amber-600 text-white border-amber-600',
    inputBorder: 'border-amber-300 focus:border-amber-600 text-amber-900',
  },
} as const;

export default function RebalanceCalculator({
  storageKeyPrefix,
  items,
  cashAmount,
  totalEval,
  riskLimitPct,
  theme,
}: RebalanceCalculatorProps) {
  const styles = THEME_ACCENT[theme];
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<'buyOnly' | 'fullRebalance'>('buyOnly');
  const [addCashInput, setAddCashInput] = usePersistentState<string>(
    `${storageKeyPrefix}_add_cash`,
    '1000000'
  );
  const [targetWeights, setTargetWeights] = usePersistentState<
    Record<string, number>
  >(`${storageKeyPrefix}_weights`, EMPTY_WEIGHTS);

  const addCashKrw = Math.max(0, Math.round(parseNumericInput(addCashInput)));
  const addCashKoreanWon = formatKoreanWon(addCashInput);

  const calc = useMemo(() => {
    const postTotal = totalEval + addCashKrw;
    const cashWeight = Number(targetWeights['CASH'] ?? 0);

    const rows = items.map((item) => {
      const key = `H_${item.id}`;
      const targetPct = Number(targetWeights[key] ?? 0);
      const targetAmt = Math.round(postTotal * (targetPct / 100));
      const fullDiffAmt = targetAmt - item.amount;
      const deficitAmt = Math.max(0, targetAmt - item.amount);

      return {
        ...item,
        key,
        targetPct,
        targetAmt,
        fullDiffAmt,
        deficitAmt,
      };
    });

    const cashTargetAmt = Math.round(postTotal * (cashWeight / 100));
    const cashFullDiffAmt = cashTargetAmt - cashAmount;
    const cashDeficitAmt = Math.max(0, cashTargetAmt - cashAmount);

    const totalTargetPct =
      rows.reduce((s, r) => s + r.targetPct, 0) + cashWeight;
    const targetRiskPct = rows
      .filter((r) => r.resolvedAssetType === '위험자산')
      .reduce((s, r) => s + r.targetPct, 0);

    const sumDeficit =
      rows.reduce((s, r) => s + r.deficitAmt, 0) + cashDeficitAmt;

    const plannedRows = rows.map((r) => {
      let actionAmt = 0;
      if (mode === 'buyOnly') {
        if (addCashKrw > 0) {
          if (sumDeficit > 0) {
            actionAmt = Math.round(addCashKrw * (r.deficitAmt / sumDeficit));
          } else if (totalTargetPct > 0) {
            actionAmt = Math.round(addCashKrw * (r.targetPct / totalTargetPct));
          }
        }
      } else {
        actionAmt = r.fullDiffAmt;
      }

      const shares =
        r.priceNum > 0
          ? mode === 'buyOnly'
            ? Math.floor(actionAmt / r.priceNum)
            : Math.round(actionAmt / r.priceNum)
          : 0;
      const execAmt = r.priceNum > 0 ? shares * r.priceNum : actionAmt;
      const afterAmt = Math.max(0, r.amount + execAmt);
      const afterPct = postTotal > 0 ? (afterAmt / postTotal) * 100 : 0;

      return {
        ...r,
        actionAmt,
        shares,
        execAmt,
        afterAmt,
        afterPct,
      };
    });

    const stockNetSpend = plannedRows.reduce((s, r) => s + r.execAmt, 0);
    const afterCashAmt = Math.max(0, cashAmount + addCashKrw - stockNetSpend);
    const afterCashPct = postTotal > 0 ? (afterCashAmt / postTotal) * 100 : 0;
    const afterRiskAmt = plannedRows
      .filter((r) => r.resolvedAssetType === '위험자산')
      .reduce((s, r) => s + r.afterAmt, 0);
    const afterRiskPct = postTotal > 0 ? (afterRiskAmt / postTotal) * 100 : 0;

    return {
      postTotal,
      cashWeight,
      cashFullDiffAmt,
      totalTargetPct,
      targetRiskPct,
      plannedRows,
      stockNetSpend,
      afterCashAmt,
      afterCashPct,
      afterRiskPct,
    };
  }, [items, cashAmount, totalEval, addCashKrw, targetWeights, mode]);

  if (items.length === 0) return null;

  const handleWeightChange = (key: string, rawVal: string) => {
    const num = Math.max(0, Math.min(100, Number(rawVal) || 0));
    setTargetWeights((prev) => ({ ...prev, [key]: num }));
  };

  const handleFillCurrentWeights = () => {
    const next: Record<string, number> = {};
    let acc = 0;
    items.forEach((item) => {
      const rounded = Number(item.weightPct.toFixed(1));
      next[`H_${item.id}`] = rounded;
      acc += rounded;
    });
    next['CASH'] = Math.max(0, Number((100 - acc).toFixed(1)));
    setTargetWeights(next);
  };

  const handleFillEqualWeights = () => {
    const next: Record<string, number> = {};
    const perItem = Number((100 / items.length).toFixed(1));
    items.forEach((item, idx) => {
      next[`H_${item.id}`] =
        idx === items.length - 1
          ? Math.max(0, Number((100 - perItem * (items.length - 1)).toFixed(1)))
          : perItem;
    });
    next['CASH'] = 0;
    setTargetWeights(next);
  };

  const handleResetWeights = () => {
    setTargetWeights(EMPTY_WEIGHTS);
  };

  const isTargetSumValid = Math.abs(calc.totalTargetPct - 100) < 0.15;
  const isTargetRiskOver =
    riskLimitPct !== undefined && calc.targetRiskPct > riskLimitPct + 0.05;

  return (
    <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/70">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-100/80 transition cursor-pointer"
      >
        <div className="flex items-center gap-2 text-xs md:text-sm font-bold text-slate-800">
          <Scale className="w-4 h-4 text-slate-600" />
          <span>목표 비중 & 리밸런싱 · 무매도 추가매수 주수 계산기</span>
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
            목표 합계 {calc.totalTargetPct.toFixed(1)}%
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500">
          <span>{isOpen ? '접기' : '열기'}</span>
          {isOpen ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="p-4 border-t border-slate-200 bg-white space-y-4">
          {/* 상단 모드 선택 + 추가 납입금 + 퀵 버튼 */}
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  계산 모드
                </label>
                <div className="inline-flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200 text-xs">
                  <button
                    type="button"
                    onClick={() => setMode('buyOnly')}
                    className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                      mode === 'buyOnly'
                        ? styles.activeMode
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    무매도 추가매수
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('fullRebalance')}
                    className={`px-2.5 py-1 rounded-md font-bold transition cursor-pointer ${
                      mode === 'fullRebalance'
                        ? styles.activeMode
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    정기 리밸런싱 (매도+매수)
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-[11px] font-bold text-slate-600">
                    이번 추가 납입금 (원)
                  </label>
                  {addCashKoreanWon && (
                    <span className="text-[10px] font-bold text-blue-700 tabular-nums">
                      {addCashKoreanWon}
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  step={100000}
                  min={0}
                  value={addCashInput}
                  onChange={(e) => setAddCashInput(e.target.value)}
                  placeholder="예: 1000000"
                  className={`w-44 h-9 px-3 rounded-lg bg-white border-2 text-xs font-bold tabular-nums focus:outline-none ${styles.inputBorder}`}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleFillCurrentWeights}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${styles.btnBg}`}
              >
                <Sparkles className="w-3 h-3" />
                <span>현재 비중 복사</span>
              </button>
              <button
                type="button"
                onClick={handleFillEqualWeights}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold transition cursor-pointer"
              >
                종목 균등 배분
              </button>
              <button
                type="button"
                onClick={handleResetWeights}
                className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 text-slate-600 hover:text-rose-700 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>초기화</span>
              </button>
            </div>
          </div>

          {/* 합계 및 위험자산 한도 상태 배지 */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold border tabular-nums ${
                  isTargetSumValid
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {isTargetSumValid ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5" />
                )}
                <span>
                  목표 비중 합계: {calc.totalTargetPct.toFixed(1)}%
                  {!isTargetSumValid &&
                    ` (${
                      100 - calc.totalTargetPct > 0 ? '+' : ''
                    }${(100 - calc.totalTargetPct).toFixed(1)}% 조정 필요)`}
                </span>
              </span>

              {riskLimitPct !== undefined && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-bold border tabular-nums ${
                    isTargetRiskOver
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-blue-50 text-blue-800 border-blue-200'
                  }`}
                >
                  {isTargetRiskOver ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>
                    목표 위험자산: {calc.targetRiskPct.toFixed(1)}% (실행 후{' '}
                    {calc.afterRiskPct.toFixed(1)}% / 한도 {riskLimitPct}%)
                  </span>
                </span>
              )}
            </div>

            <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
              납입 후 예상 총 자산: {calc.postTotal.toLocaleString()}원
            </span>
          </div>

          {/* 리밸런싱 결과 테이블 */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                <tr>
                  <th className="py-2.5 px-3 whitespace-nowrap">종목명</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">현재 비중</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">목표 비중 (%)</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">
                    {mode === 'buyOnly' ? '추천 추가매수' : '매수 / 매도 주수'}
                  </th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">예상 거래금액</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">실행 후 비중</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 bg-white">
                {calc.plannedRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50 transition">
                    <td className="py-2.5 px-3 font-semibold text-slate-900 min-w-[160px]">
                      <span
                        className={`inline-block w-2 h-2 rounded-full mr-1.5 ${
                          row.resolvedAssetType === '안전자산'
                            ? 'bg-emerald-500'
                            : 'bg-rose-500'
                        }`}
                      />
                      {row.productName}
                      <span className="block text-[10px] font-normal text-slate-400 tabular-nums pl-3.5">
                        현재가 {row.priceNum.toLocaleString()}원 · 보유{' '}
                        {row.qtyNum.toLocaleString()}주
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {row.weightPct.toFixed(1)}%
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={1}
                          value={row.targetPct || ''}
                          onChange={(e) =>
                            handleWeightChange(row.key, e.target.value)
                          }
                          placeholder="0"
                          className="w-16 h-7 px-2 rounded-md bg-slate-50 border border-slate-300 text-right text-xs font-bold text-slate-900 tabular-nums focus:bg-white focus:border-blue-500 focus:outline-none"
                        />
                        <span className="text-slate-500">%</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap">
                      {row.shares > 0 ? (
                        <span className="text-emerald-700">
                          +{row.shares.toLocaleString()}주 매수
                        </span>
                      ) : row.shares < 0 ? (
                        <span className="text-rose-600">
                          {row.shares.toLocaleString()}주 매도
                        </span>
                      ) : (
                        <span className="text-slate-400">유지 (0주)</span>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                        row.execAmt > 0
                          ? 'text-emerald-700'
                          : row.execAmt < 0
                          ? 'text-rose-600'
                          : 'text-slate-400'
                      }`}
                    >
                      {row.execAmt > 0
                        ? `+${row.execAmt.toLocaleString()}원`
                        : row.execAmt < 0
                        ? `${row.execAmt.toLocaleString()}원`
                        : '0원'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-800 tabular-nums whitespace-nowrap">
                      {row.afterPct.toFixed(1)}%
                    </td>
                  </tr>
                ))}

                {/* 현금성 대기자산 행 */}
                <tr className="bg-emerald-50/50">
                  <td className="py-2.5 px-3 font-bold text-slate-800 whitespace-nowrap">
                    <span className="inline-block w-2 h-2 rounded-full mr-1.5 bg-emerald-500" />
                    현금성 대기자산
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                    {totalEval > 0
                      ? ((cashAmount / totalEval) * 100).toFixed(1)
                      : '0.0'}
                    %
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={1}
                        value={calc.cashWeight || ''}
                        onChange={(e) =>
                          handleWeightChange('CASH', e.target.value)
                        }
                        placeholder="0"
                        className="w-16 h-7 px-2 rounded-md bg-white border border-emerald-300 text-right text-xs font-bold text-slate-900 tabular-nums focus:border-emerald-600 focus:outline-none"
                      />
                      <span className="text-slate-500">%</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right text-slate-500 whitespace-nowrap">
                    잔여 예수금
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-emerald-800 tabular-nums whitespace-nowrap">
                    {calc.afterCashAmt.toLocaleString()}원
                  </td>
                  <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums whitespace-nowrap">
                    {calc.afterCashPct.toFixed(1)}%
                  </td>
                </tr>
              </tbody>
              <tfoot className="bg-slate-100 border-t border-slate-200 font-bold text-slate-800">
                <tr>
                  <td colSpan={4} className="py-2.5 px-3 text-xs">
                    {mode === 'buyOnly'
                      ? '종목 매수 합계 (단주 잔여금은 예수금에 유지)'
                      : '종목 순매매 금액 합계'}
                  </td>
                  <td className="py-2.5 px-3 text-right text-blue-900 tabular-nums whitespace-nowrap">
                    {calc.stockNetSpend >= 0 ? '+' : ''}
                    {calc.stockNetSpend.toLocaleString()}원
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                    100.0%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
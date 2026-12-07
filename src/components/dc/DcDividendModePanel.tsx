'use client';

import React, { useMemo } from 'react';
import {
  Repeat,
  TrendingUp,
  ShieldAlert,
  CheckCircle2,
  ArrowRight,
  Layers,
} from 'lucide-react';
import {
  DcPayoutMode,
  DC_TRANSFER_EXECUTION_STEPS,
  simulateDcDividendMode,
} from '@/lib/dcDividendUtils';
import { formatEokMan } from '@/lib/txUtils';

interface DcDividendModePanelProps {
  payoutMode: DcPayoutMode;
  onChangePayoutMode: (mode: DcPayoutMode) => void;
  divYieldPct: number;
  onChangeDivYieldPct: (val: number) => void;
  divGrowthPct: number;
  onChangeDivGrowthPct: (val: number) => void;
  projectedCorpusKrw: number;
  serviceYears: number;
  splitMonthlyNominalKrw: number;
  splitPayoutYears: number;
  pensionTax55to69Pct?: number;
  pensionTax70to79Pct?: number;
  pensionTax80PlusPct?: number;
}

const DIVIDEND_PRESETS = [
  {
    label: '순수 미국배당다우존스 100%',
    yieldPct: 3.2,
    growthPct: 4.5,
    desc: '원금 성장 · 물가 방어 최우선',
  },
  {
    label: '배당성장 75% + 타겟커버드콜 25%',
    yieldPct: 4.8,
    growthPct: 3.5,
    desc: '초기 월배당 보강 + 성장 균형',
  },
  {
    label: '배당성장 50% + 타겟커버드콜 50%',
    yieldPct: 6.5,
    growthPct: 2.0,
    desc: '초기 현금흐름 극대화형',
  },
];

export default function DcDividendModePanel({
  payoutMode,
  onChangePayoutMode,
  divYieldPct,
  onChangeDivYieldPct,
  divGrowthPct,
  onChangeDivGrowthPct,
  projectedCorpusKrw,
  serviceYears,
  splitMonthlyNominalKrw,
  splitPayoutYears,
  pensionTax55to69Pct = 5.5,
  pensionTax70to79Pct = 4.4,
  pensionTax80PlusPct = 3.3,
}: DcDividendModePanelProps) {
  const divSim = useMemo(
    () =>
      simulateDcDividendMode({
        projectedCorpusKrw,
        serviceYears,
        dividendYieldPct: divYieldPct,
        dividendGrowthPct: divGrowthPct,
        splitMonthlyNominalKrw,
        splitPayoutYears,
        pensionTax55to69Pct,
        pensionTax70to79Pct,
        pensionTax80PlusPct,
      }),
    [
      projectedCorpusKrw,
      serviceYears,
      divYieldPct,
      divGrowthPct,
      splitMonthlyNominalKrw,
      splitPayoutYears,
      pensionTax55to69Pct,
      pensionTax70to79Pct,
      pensionTax80PlusPct,
    ]
  );

  const firstSplitReal = divSim.milestones[0]?.splitMonthlyNetReal || 0;

  return (
    <div className="bg-white border-2 border-emerald-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
      {/* 상단 헤더 & 수령 방식 전환 토글 */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-emerald-700">
            <Repeat className="w-4 h-4" />
            <span>
              정년(2044.08) 이후 DC 퇴직금 수령 전략 선택 (1번 총연금 탭과 실시간 동기화)
            </span>
          </div>
          <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
            타 증권사 연금저축 이전 후 월배당 ETF 100% 수령 vs {splitPayoutYears}년 분할수령 비교
          </h3>
        </div>

        <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200 self-start lg:self-auto">
          <button
            type="button"
            onClick={() => onChangePayoutMode('dividend100')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              payoutMode === 'dividend100'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            연금저축 이전 · 100% 월배당 (권장)
          </button>
          <button
            type="button"
            onClick={() => onChangePayoutMode('split25')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap ${
              payoutMode === 'split25'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {splitPayoutYears}년 원리금 분할수령
          </button>
        </div>
      </div>

      {/* 월배당 설정 프리셋 및 슬라이더 */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-slate-600 mr-1">
            추천 ETF 조합 프리셋:
          </span>
          {DIVIDEND_PRESETS.map((p) => {
            const active =
              Math.abs(divYieldPct - p.yieldPct) < 0.05 &&
              Math.abs(divGrowthPct - p.growthPct) < 0.05;
            return (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  onChangeDivYieldPct(p.yieldPct);
                  onChangeDivGrowthPct(p.growthPct);
                }}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                  active
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                }`}
                title={p.desc}
              >
                {p.label} ({p.yieldPct}%)
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
              <span>초기 계좌 실유입 배당률 (미국 15% 차감 후)</span>
              <span className="text-emerald-700 tabular-nums">
                연 {divYieldPct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={2.5}
              max={10.0}
              step={0.1}
              value={divYieldPct}
              onChange={(e) => onChangeDivYieldPct(Number(e.target.value))}
              className="w-full accent-emerald-600 cursor-pointer"
            />
            <div className="text-[11px] text-slate-500 mt-0.5">
              순수 미국배당다우존스(KODEX·TIGER·SOL·ACE) 실유입 분배율은 약 3.1–3.3% 수준입니다.
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-bold text-slate-700 mb-1">
              <span>연평균 배당성장률 가정</span>
              <span className="text-indigo-700 tabular-nums">
                연 +{divGrowthPct.toFixed(1)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={8.0}
              step={0.5}
              value={divGrowthPct}
              onChange={(e) => onChangeDivGrowthPct(Number(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
            <div className="text-[11px] text-slate-500 mt-0.5">
              배당성장 ETF는 매년 분배금이 증액되어 후반부 물가상승률(연 2%)을 방어합니다.
            </div>
          </div>
        </div>
      </div>

      {/* 핵심 요약 KPI 4칸 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-emerald-800">
            만 65세 첫해 월배당 (실질)
          </div>
          <div className="text-lg font-bold text-emerald-950 mt-1 tabular-nums">
            월 {divSim.firstYearMonthlyNetReal.toLocaleString()}원
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
            2044 명목 월 {divSim.firstYearMonthlyNetNominal.toLocaleString()}원
          </div>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-slate-600">
            비교: {splitPayoutYears}년 분할수령 (만 65세)
          </div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">
            월 {firstSplitReal.toLocaleString()}원
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
            만 {65 + splitPayoutYears}세 시점 원금 0원 소진
          </div>
        </div>

        <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-blue-800">
            실질 월수령액 역전 시점
          </div>
          <div className="text-lg font-bold text-blue-950 mt-1 tabular-nums">
            {divSim.crossoverAge ? `만 ${divSim.crossoverAge}세부터 우위` : '-'}
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5">
            만 90세 이후에도 원금 보존·종신 수령
          </div>
        </div>

        <div className="bg-indigo-50/70 border border-indigo-200 rounded-xl p-3.5">
          <div className="text-[11px] font-bold text-indigo-800">
            연 1,500만 원 한도 미포함 기간
          </div>
          <div className="text-lg font-bold text-indigo-950 mt-1 tabular-nums">
            {divSim.principalExhaustAge
              ? `만 ${divSim.principalExhaustAge - 1}세까지 (${
                  (divSim.principalExhaustYearIndex || 1) - 1
                }년간)`
              : '35년 이상 전 기간 미포함'}
          </div>
          <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
            DC 재원 {formatEokMan(divSim.projectedCorpus)} 소진 전까지 분리
          </div>
        </div>
      </div>

      {/* 연령대별 실질 수령액 궤적 비교표 */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700">
          <span className="flex items-center gap-1.5">
            <TrendingUp className="w-3.5 h-3.5 text-emerald-600" />
            <span>생애 연령대별 DC 실질 월 수령액 비교 (2026년 현재가치 세후)</span>
          </span>
          <span className="text-[11px] font-semibold text-slate-500 tabular-nums">
            추정 퇴직소득세 실효세율 {divSim.effectiveRetireTaxRatePct.toFixed(2)}% · 30년 누적 감면 약{' '}
            {divSim.totalRetireTaxSaved30yr.toLocaleString()}원
          </span>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-2.5 px-3 whitespace-nowrap">시점 (만 나이)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  {splitPayoutYears}년 분할수령 (실질)
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  100% 월배당 (실질)
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  월배당 명목액
                </th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">
                  분할 대비 차이
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap">
                  적용 세율 · 1,500만 한도 여부
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {divSim.milestones.map((m) => {
                const diff = m.dividendMonthlyNetReal - m.splitMonthlyNetReal;
                return (
                  <tr
                    key={m.age}
                    className={
                      m.age >= 90 ? 'bg-emerald-50/40' : 'hover:bg-slate-50'
                    }
                  >
                    <td className="py-2.5 px-3 font-bold text-slate-900 whitespace-nowrap">
                      만 {m.age}세 ({m.calendarYear}년 · {m.yearIndex}년차)
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      {m.splitMonthlyNetReal > 0
                        ? `월 ${m.splitMonthlyNetReal.toLocaleString()}원`
                        : '0원 (소진 종료)'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-emerald-800 tabular-nums whitespace-nowrap">
                      월 {m.dividendMonthlyNetReal.toLocaleString()}원
                    </td>
                    <td className="py-2.5 px-3 text-right text-slate-600 tabular-nums whitespace-nowrap">
                      월 {m.dividendMonthlyNetNominal.toLocaleString()}원
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap">
                      <span
                        className={
                          diff >= 0 ? 'text-emerald-700' : 'text-amber-700'
                        }
                      >
                        {diff >= 0 ? '+' : ''}
                        {diff.toLocaleString()}원
                      </span>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                          m.isWithinDeferredPrincipal
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {m.appliedTaxLabel}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4단계 실행 방식 및 주의점 체크리스트 */}
      <div className="space-y-2.5 pt-2 border-t border-slate-200">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
          <Layers className="w-4 h-4 text-emerald-600" />
          <span>
            신한 DC → 타 증권사 IRP → 타 증권사 연금저축 4단계 실행 절차 & 핵심 주의사항
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {DC_TRANSFER_EXECUTION_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
                  <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px]">
                    {item.step}
                  </span>
                  <span>{item.title}</span>
                </span>
                <span className="text-[11px] font-semibold text-slate-500">
                  {item.timing}
                </span>
              </div>

              <div className="text-xs text-slate-700 leading-relaxed flex items-start gap-1.5">
                <ArrowRight className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-900">실행:</strong> {item.method}
                </span>
              </div>

              <div className="text-xs text-rose-800 bg-rose-50/80 border border-rose-200 rounded-lg px-2.5 py-1.5 leading-relaxed flex items-start gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                <span>
                  <strong>주의:</strong> {item.caution}
                </span>
              </div>

              <div className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>{item.taxBenefit}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
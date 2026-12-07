'use client';

import React, { useState, useMemo } from 'react';
import { BarChart3, CalendarRange } from 'lucide-react';
import {
  SpouseScenarioSimulation,
  ReinvestMode,
  formatYmDot,
} from '@/lib/spousePensionUtils';

interface CoupleCashflowChartProps {
  npsMonthlyReal: number;
  npsDelayYears: number;
  dcMonthlyReal: number;
  dcPayoutYears: number;
  personalMonthlyReal: number;
  activeSpouseSim: SpouseScenarioSimulation;
  spouseReinvestMode: ReinvestMode;
}

interface TimelinePoint {
  year: number;
  age: number;
  myNps: number;
  myDc: number;
  myPersonal: number;
  spouseTps: number;
  spouseKtc: number;
  spouseReinvest: number;
  myTotal: number;
  spouseTotal: number;
  grandTotal: number;
  eventTag?: string;
}

export default function CoupleCashflowChart({
  npsMonthlyReal,
  npsDelayYears,
  dcMonthlyReal,
  dcPayoutYears,
  personalMonthlyReal,
  activeSpouseSim,
  spouseReinvestMode,
}: CoupleCashflowChartProps) {
  const [selectedYear, setSelectedYear] = useState<number>(2044);

  const spouseRetireYear = Number(activeSpouseSim.meta.retireYm.slice(0, 4));
  const spouseKtcEndYear = Number(
    activeSpouseSim.meta.installmentEndYm.slice(0, 4)
  );
  const npsStartYear = 2044 + npsDelayYears;
  const dcEndYear = 2044 + dcPayoutYears;

  const timeline = useMemo<TimelinePoint[]>(() => {
    const spouseKtcMonthly =
      activeSpouseSim.ktcActualSchedule.installmentMonthlyNetKrw;
    const spouseReinvestMonthly =
      spouseReinvestMode === 'modeB2'
        ? activeSpouseSim.reinvestMonthlyDrawB2Krw
        : spouseReinvestMode === 'modeB1'
        ? activeSpouseSim.reinvestMonthlyDrawB1Krw
        : 0;

    const list: TimelinePoint[] = [];
    for (let year = 2029; year <= 2089; year += 1) {
      const age = year - 1979;
      const myNps = year >= npsStartYear ? npsMonthlyReal : 0;
      const myDc = year >= 2044 && year < dcEndYear ? dcMonthlyReal : 0;
      const myPersonal = year >= 2044 ? personalMonthlyReal : 0;

      const spouseTps = year >= 2041 ? activeSpouseSim.tpsMonthlyNetKrw : 0;
      const spouseKtc =
        spouseReinvestMode === 'modeA'
          ? year >= spouseRetireYear && year <= spouseKtcEndYear
            ? spouseKtcMonthly
            : 0
          : year >= 2041 && year <= spouseKtcEndYear
          ? spouseKtcMonthly
          : 0;
      const spouseReinvest = year >= 2041 ? spouseReinvestMonthly : 0;

      const myTotal = myNps + myDc + myPersonal;
      const spouseTotal = spouseTps + spouseKtc + spouseReinvest;

      const tags: string[] = [];
      if (year === 2030) tags.push('첫째 학자금');
      if (year === 2033) tags.push('둘째 학자금');
      if (year === spouseRetireYear) tags.push('배우자 퇴직');
      if (year === 2041) tags.push('사학연금 개시(만 62세)');
      if (year === 2044) tags.push('본인 정년·연금 개시(만 65세)');
      if (year === spouseKtcEndYear) tags.push('공제회 분할 종료');
      if (year === dcEndYear) tags.push('DC 분할 종료');

      list.push({
        year,
        age,
        myNps,
        myDc,
        myPersonal,
        spouseTps,
        spouseKtc,
        spouseReinvest,
        myTotal,
        spouseTotal,
        grandTotal: myTotal + spouseTotal,
        eventTag: tags.length > 0 ? tags.join(' · ') : undefined,
      });
    }
    return list;
  }, [
    npsMonthlyReal,
    npsStartYear,
    dcMonthlyReal,
    dcEndYear,
    personalMonthlyReal,
    activeSpouseSim,
    spouseReinvestMode,
    spouseRetireYear,
    spouseKtcEndYear,
  ]);

  const maxMonthly = useMemo(() => {
    const peak = timeline.reduce((m, p) => Math.max(m, p.grandTotal), 0);
    return Math.max(5000000, Math.ceil(peak / 1000000) * 1000000);
  }, [timeline]);

  const activePoint =
    timeline.find((p) => p.year === selectedYear) || timeline[15];

  // SVG 레이아웃 좌표 상수
  const svgW = 920;
  const svgH = 260;
  const padL = 54;
  const padR = 14;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const barStep = plotW / timeline.length;
  const barW = Math.max(6, barStep - 3);

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => ({
    val: Math.round(maxMonthly * ratio),
    y: padT + plotH * (1 - ratio),
  }));

  const milestoneButtons = [
    { year: spouseRetireYear, label: `배우자퇴직(${spouseRetireYear})` },
    { year: 2041, label: '사학개시(2041)' },
    { year: 2044, label: '정년황금기(2044)' },
    {
      year: Math.min(2089, spouseKtcEndYear + 1),
      label: `공제회종료후(${Math.min(2089, spouseKtcEndYear + 1)})`,
    },
    {
      year: Math.min(2089, dcEndYear),
      label: `DC종료(${Math.min(2089, dcEndYear)})`,
    },
    { year: 2079, label: '만 100세(2079)' },
  ];

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-indigo-700">
            <BarChart3 className="w-4 h-4" />
            <span>부부 통합 생애 연금 현금흐름 타임라인 (2029~2089 · 2026년 현재가치 세후)</span>
          </div>
          <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
            만 50세 ~ 만 110세 연령별 월 실수령액 & 절벽 구간 시각화
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {milestoneButtons.map((btn) => (
            <button
              key={`${btn.year}-${btn.label}`}
              type="button"
              onClick={() => setSelectedYear(btn.year)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                selectedYear === btn.year
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-slate-50 hover:bg-indigo-50 text-slate-700 border-slate-200'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* 선택 시점 상세 브리핑 바 */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-900 tabular-nums">
              <CalendarRange className="w-3.5 h-3.5" />
              {activePoint.year}년 (만 {activePoint.age}세)
            </span>
            {activePoint.eventTag && (
              <span className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                {activePoint.eventTag}
              </span>
            )}
          </div>
          <div className="text-xs text-slate-600 tabular-nums flex flex-wrap gap-x-3 gap-y-1">
            <span>
              본인:{' '}
              <strong className="text-blue-800">
                월 {activePoint.myTotal.toLocaleString()}원
              </strong>{' '}
              (국민 {Math.round(activePoint.myNps / 10000)}만 · DC{' '}
              {Math.round(activePoint.myDc / 10000)}만 · 개인{' '}
              {Math.round(activePoint.myPersonal / 10000)}만)
            </span>
            <span>
              배우자:{' '}
              <strong className="text-rose-800">
                월 {activePoint.spouseTotal.toLocaleString()}원
              </strong>{' '}
              (사학 {Math.round(activePoint.spouseTps / 10000)}만 · 공제회{' '}
              {Math.round(activePoint.spouseKtc / 10000)}만
              {activePoint.spouseReinvest > 0
                ? ` · 재투자 ${Math.round(activePoint.spouseReinvest / 10000)}만`
                : ''}
              )
            </span>
          </div>
        </div>
        <div className="text-left lg:text-right shrink-0 tabular-nums">
          <div className="text-[11px] font-semibold text-slate-500">
            선택 연도 부부 합산 월 실수령액
          </div>
          <div className="text-lg md:text-xl font-bold text-emerald-800">
            월 {activePoint.grandTotal.toLocaleString()}원
          </div>
        </div>
      </div>

      {/* 순수 SVG 누적 막대 차트 */}
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full min-w-[680px] h-auto select-none"
          role="img"
          aria-label="부부 통합 생애 연금 월 현금흐름 차트"
        >
          {/* 수평 눈금선 */}
          {yTicks.map((t) => (
            <g key={t.val}>
              <line
                x1={padL}
                x2={svgW - padR}
                y1={t.y}
                y2={t.y}
                stroke="#e2e8f0"
                strokeDasharray={t.val === 0 ? undefined : '3 3'}
              />
              <text
                x={padL - 8}
                y={t.y + 4}
                textAnchor="end"
                fontSize="10"
                fill="#64748b"
              >
                {t.val === 0 ? '0' : `${Math.round(t.val / 10000)}만`}
              </text>
            </g>
          ))}

          {/* 누적 막대 */}
          {timeline.map((p, idx) => {
            const x = padL + idx * barStep + (barStep - barW) / 2;
            const isSelected = p.year === selectedYear;

            const layers = [
              { val: p.myNps, color: '#2563eb' },
              { val: p.myDc, color: '#10b981' },
              { val: p.myPersonal, color: '#6366f1' },
              { val: p.spouseTps, color: '#e11d48' },
              { val: p.spouseKtc, color: '#f59e0b' },
              { val: p.spouseReinvest, color: '#14b8a6' },
            ];

            let currentY = padT + plotH;

            return (
              <g
                key={p.year}
                className="cursor-pointer"
                onMouseEnter={() => setSelectedYear(p.year)}
                onClick={() => setSelectedYear(p.year)}
              >
                {/* 선택 하이라이트 배경 */}
                {isSelected && (
                  <rect
                    x={padL + idx * barStep}
                    y={padT}
                    width={barStep}
                    height={plotH}
                    fill="#eff6ff"
                    stroke="#93c5fd"
                    strokeWidth={1}
                  />
                )}

                {layers.map((layer, lIdx) => {
                  if (layer.val <= 0) return null;
                  const h = (layer.val / maxMonthly) * plotH;
                  currentY -= h;
                  return (
                    <rect
                      key={lIdx}
                      x={x}
                      y={currentY}
                      width={barW}
                      height={Math.max(0.5, h)}
                      fill={layer.color}
                      opacity={isSelected ? 1 : 0.85}
                    />
                  );
                })}

                {/* 주요 이벤트 상단 점 */}
                {p.eventTag && (
                  <circle
                    cx={x + barW / 2}
                    cy={Math.max(padT + 4, currentY - 5)}
                    r={2.8}
                    fill="#b45309"
                  />
                )}

                {/* 5년 간격 X축 눈금 */}
                {(p.age % 5 === 0 || p.year === 2044) && (
                  <text
                    x={x + barW / 2}
                    y={svgH - 12}
                    textAnchor="middle"
                    fontSize="10"
                    fontWeight={p.year === 2044 ? '700' : '500'}
                    fill={p.year === 2044 ? '#1d4ed8' : '#64748b'}
                  >
                    {p.age}세
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* 범례 */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-600 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-blue-600" />
            본인 국민연금
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
            본인 DC({dcPayoutYears}년)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" />
            본인 개인연금
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-600" />
            배우자 사학연금
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-amber-500" />
            배우자 공제회(~{formatYmDot(activeSpouseSim.meta.installmentEndYm)})
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-xs bg-teal-500" />
            공백기 재투자
          </span>
        </div>
        <span className="text-slate-400">
          막대에 마우스를 올리거나 클릭하면 해당 연령의 세부 금액을 확인할 수 있습니다.
        </span>
      </div>
    </div>
  );
}
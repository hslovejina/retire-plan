'use client';

import React, { useMemo } from 'react';
import {
  HeartPulse,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Wallet,
} from 'lucide-react';
import { SpouseScenarioSimulation } from '@/lib/spousePensionUtils';
import { usePersistentState } from '@/lib/usePersistentState';
import { parseNumericInput, formatKoreanWon } from '@/lib/txUtils';

interface RetirementTaxHealthPanelProps {
  npsMonthlyReal: number;
  personalAnnualGross: number;
  separateTaxLimit: number;
  couplePhase2Real: number;
  activeSpouseSim: SpouseScenarioSimulation;
}

const DEPENDENT_INCOME_LIMIT_KRW = 20000000;
// 지역가입자 공적연금 평가율 50% × (건강보험료율 7.09% + 장기요양 12.95% 가산 ≈ 8.01%)
const PUBLIC_PENSION_HEALTH_EFFECTIVE_RATE = 0.5 * 0.0709 * 1.1295;

export default function RetirementTaxHealthPanel({
  npsMonthlyReal,
  personalAnnualGross,
  separateTaxLimit,
  couplePhase2Real,
  activeSpouseSim,
}: RetirementTaxHealthPanelProps) {
  const [propertyHealthFeeInput, setPropertyHealthFeeInput] =
    usePersistentState<string>('retire_sim_health_property_fee', '80000');

  const analysis = useMemo(() => {
    const myNpsAnnual = npsMonthlyReal * 12;
    const spouseTpsAnnualGross = activeSpouseSim.meta.tpsGrossMonthlyKrw * 12;

    const isMyNpsOverDependent = myNpsAnnual > DEPENDENT_INCOME_LIMIT_KRW;
    const isSpouseTpsOverDependent =
      spouseTpsAnnualGross > DEPENDENT_INCOME_LIMIT_KRW;

    const myIncomeHealthMonthly = Math.round(
      npsMonthlyReal * PUBLIC_PENSION_HEALTH_EFFECTIVE_RATE
    );
    const spouseIncomeHealthMonthly = Math.round(
      activeSpouseSim.meta.tpsGrossMonthlyKrw *
        PUBLIC_PENSION_HEALTH_EFFECTIVE_RATE
    );
    const propertyHealthMonthly = Math.max(
      0,
      Math.round(parseNumericInput(propertyHealthFeeInput))
    );
    const totalEstimatedHealthMonthly =
      myIncomeHealthMonthly + spouseIncomeHealthMonthly + propertyHealthMonthly;

    const isSeparateTaxSafe = personalAnnualGross <= separateTaxLimit;
    const separateTaxUsagePct =
      separateTaxLimit > 0
        ? Math.min(130, (personalAnnualGross / separateTaxLimit) * 100)
        : 0;

    const netDisposableCoupleMonthly = Math.max(
      0,
      couplePhase2Real - totalEstimatedHealthMonthly
    );

    return {
      myNpsAnnual,
      spouseTpsAnnualGross,
      isMyNpsOverDependent,
      isSpouseTpsOverDependent,
      myIncomeHealthMonthly,
      spouseIncomeHealthMonthly,
      propertyHealthMonthly,
      totalEstimatedHealthMonthly,
      isSeparateTaxSafe,
      separateTaxUsagePct,
      netDisposableCoupleMonthly,
    };
  }, [
    npsMonthlyReal,
    personalAnnualGross,
    separateTaxLimit,
    couplePhase2Real,
    activeSpouseSim.meta.tpsGrossMonthlyKrw,
    propertyHealthFeeInput,
  ]);

  const propertyFeeKoreanWon = formatKoreanWon(propertyHealthFeeInput);

  return (
    <div className="bg-white border-2 border-teal-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-teal-700">
            <HeartPulse className="w-4 h-4" />
            <span>은퇴 후 건강보험료 · 사적연금 분리과세 통합 점검 (만 65세 기준)</span>
          </div>
          <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
            피부양자 기준(2,000만) · 사적연금 분리과세(1,500만) · 예상 건보료 반영 실질 가처분 연금
          </h3>
        </div>

        <div className="bg-teal-50 border border-teal-200 rounded-xl px-4 py-2 text-right tabular-nums shrink-0">
          <div className="text-[11px] font-semibold text-teal-700 flex items-center justify-end gap-1">
            <Wallet className="w-3.5 h-3.5" />
            <span>예상 건보료 차감 후 부부 실질 월 가처분</span>
          </div>
          <div className="text-lg font-bold text-teal-950">
            월 {analysis.netDisposableCoupleMonthly.toLocaleString()}원
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* 1. 본인 공적연금 vs 건보 기준 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              ① 본인 국민연금 (건보 소득 기준)
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                analysis.isMyNpsOverDependent
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {analysis.isMyNpsOverDependent ? '2,000만 초과' : '2,000만 이내'}
            </span>
          </div>
          <div className="text-base font-bold text-slate-900 tabular-nums">
            연 {analysis.myNpsAnnual.toLocaleString()}원
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full ${
                analysis.isMyNpsOverDependent ? 'bg-amber-500' : 'bg-blue-600'
              }`}
              style={{
                width: `${Math.min(
                  100,
                  (analysis.myNpsAnnual / DEPENDENT_INCOME_LIMIT_KRW) * 100
                )}%`,
              }}
            />
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed tabular-nums">
            만 65세 퇴직 후 지역가입자 전환 시 국민연금 소득분 예상 건보료:{' '}
            <strong className="text-slate-900">
              월 약 {analysis.myIncomeHealthMonthly.toLocaleString()}원
            </strong>{' '}
            (연금 평가율 50% 적용)
          </p>
        </div>

        {/* 2. 배우자 사학연금 vs 피부양자 기준 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              ② 배우자 사학연금 (2041.08 개시)
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                analysis.isSpouseTpsOverDependent
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              {analysis.isSpouseTpsOverDependent
                ? '만 62세 지역전환'
                : '피부양자 가능'}
            </span>
          </div>
          <div className="text-base font-bold text-slate-900 tabular-nums">
            세전 연 {analysis.spouseTpsAnnualGross.toLocaleString()}원
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full ${
                analysis.isSpouseTpsOverDependent
                  ? 'bg-rose-500'
                  : 'bg-emerald-500'
              }`}
              style={{
                width: `${Math.min(
                  100,
                  (analysis.spouseTpsAnnualGross / DEPENDENT_INCOME_LIMIT_KRW) *
                    100
                )}%`,
              }}
            />
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed tabular-nums">
            공백기(만 61세까지)는 남편 피부양자 <strong>0원</strong> · 만 62세부터
            사학연금 소득분 건보료:{' '}
            <strong className="text-rose-800">
              월 약 {analysis.spouseIncomeHealthMonthly.toLocaleString()}원
            </strong>
          </p>
        </div>

        {/* 3. 본인 사적연금 분리과세 한도 */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              ③ 사적연금 분리과세 (연금1+IRP)
            </span>
            <span
              className={`inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                analysis.isSeparateTaxSafe
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              }`}
            >
              {analysis.isSeparateTaxSafe ? (
                <>
                  <CheckCircle2 className="w-3 h-3" /> 안전
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3 h-3" /> 한도 초과
                </>
              )}
            </span>
          </div>
          <div className="text-base font-bold text-slate-900 tabular-nums">
            연 {personalAnnualGross.toLocaleString()}원{' '}
            <span className="text-xs font-medium text-slate-500">
              / {(separateTaxLimit / 10000).toLocaleString()}만
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className={`h-full ${
                analysis.isSeparateTaxSafe ? 'bg-indigo-600' : 'bg-rose-600'
              }`}
              style={{ width: `${Math.min(100, analysis.separateTaxUsagePct)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            사적연금·DC 퇴직금·공제회 분할급여는 <strong>건보료 부과 제외</strong> ·
            사적연금만 연 {(separateTaxLimit / 10000).toLocaleString()}만 원 한도 관리
          </p>
        </div>
      </div>

      {/* 부부 지역가입자 세대 합산 건보료 요약 바 */}
      <div className="bg-teal-50/60 border border-teal-200 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-1 text-xs text-teal-950">
          <div className="font-bold flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-teal-600" />
            <span>만 65세 은퇴 후 부부 지역가입자 월 예상 건보료 합산 (장기요양 포함)</span>
          </div>
          <div className="text-[11px] text-teal-900/90 tabular-nums">
            소득분 본인 {analysis.myIncomeHealthMonthly.toLocaleString()}원 + 배우자{' '}
            {analysis.spouseIncomeHealthMonthly.toLocaleString()}원 + 재산분{' '}
            {analysis.propertyHealthMonthly.toLocaleString()}원 ={' '}
            <strong className="text-rose-700">
              총 월 {analysis.totalEstimatedHealthMonthly.toLocaleString()}원
            </strong>{' '}
            (부부 세후 월 {couplePhase2Real.toLocaleString()}원 대비{' '}
            {couplePhase2Real > 0
              ? (
                  (analysis.totalEstimatedHealthMonthly / couplePhase2Real) *
                  100
                ).toFixed(1)
              : '0.0'}
            %)
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div>
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <label className="text-[10px] font-bold text-teal-800">
                주택 재산분 건보료(월)
              </label>
              {propertyFeeKoreanWon && (
                <span className="text-[10px] font-bold text-teal-700 tabular-nums">
                  {propertyFeeKoreanWon}
                </span>
              )}
            </div>
            <input
              type="number"
              step={10000}
              min={0}
              value={propertyHealthFeeInput}
              onChange={(e) => setPropertyHealthFeeInput(e.target.value)}
              className="w-36 h-8 px-2.5 rounded-lg bg-white border border-teal-300 text-xs font-bold text-teal-950 tabular-nums"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
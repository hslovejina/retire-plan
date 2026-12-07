'use client';

import React, { useMemo } from 'react';
import {
  Activity,
  ShieldCheck,
  AlertTriangle,
  Calculator,
} from 'lucide-react';
import { simulateDcRetirement, DcTaxPolicyRates } from '@/lib/dcTaxUtils';
import { simulatePersonalPension } from '@/lib/personalPensionUtils';
import { NOMINAL_FACTOR_2044 } from '@/lib/npsUtils';

interface StressTestPanelProps {
  npsMonthlyReal: number;
  dcPurePrincipal: number;
  dcEval: number;
  dcBaseAnnualDeposit: number;
  dcWageGrowthPct: number;
  dcAccumReturnPct: number;
  dcPayoutReturnPct: number;
  dcPayoutYears: number;
  dcServiceYears: number;
  dcCurrentYearDeposited: number;
  personalPrincipal: number;
  personalEval: number;
  personalMonthlyAdd: number;
  personalIsaTransfer: number;
  personalAccumReturnPct: number;
  personalDivYieldPct: number;
  separateTaxLimit: number;
  taxPolicyRates: DcTaxPolicyRates;
  currentYear: number;
  currentMonth: number;
  targetMonthlyRealKrw?: number;
}

export default function StressTestPanel({
  npsMonthlyReal,
  dcPurePrincipal,
  dcEval,
  dcBaseAnnualDeposit,
  dcWageGrowthPct,
  dcAccumReturnPct,
  dcPayoutReturnPct,
  dcPayoutYears,
  dcServiceYears,
  dcCurrentYearDeposited,
  personalPrincipal,
  personalEval,
  personalMonthlyAdd,
  personalIsaTransfer,
  personalAccumReturnPct,
  personalDivYieldPct,
  separateTaxLimit,
  taxPolicyRates,
  currentYear,
  currentMonth,
  targetMonthlyRealKrw = 3000000,
}: StressTestPanelProps) {
  const scenarios = useMemo(() => {
    const defs = [
      {
        key: 'conservative',
        label: '보수적 (스트레스)',
        desc: '수익률 -2.0%p · 물가 연 2.5%',
        returnDelta: -2.0,
        inflationRate: 0.025,
        badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      },
      {
        key: 'base',
        label: '기본 (현재 설정)',
        desc: '현재 수익률 유지 · 물가 연 2.0%',
        returnDelta: 0,
        inflationRate: 0.02,
        badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
      },
      {
        key: 'optimistic',
        label: '낙관적 (상방)',
        desc: '수익률 +1.5%p · 물가 연 1.5%',
        returnDelta: 1.5,
        inflationRate: 0.015,
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      },
    ] as const;

    const monthsToRetire = Math.max(
      1,
      (2044 - currentYear) * 12 + (8 - currentMonth)
    );

    return defs.map((def) => {
      const dcAccum = Math.max(1.0, dcAccumReturnPct + def.returnDelta);
      const dcPayout = Math.max(0.5, dcPayoutReturnPct + def.returnDelta * 0.5);
      const psAccum = Math.max(1.5, personalAccumReturnPct + def.returnDelta);

      const inflationFactor =
        def.inflationRate === 0.02
          ? NOMINAL_FACTOR_2044
          : Math.pow(1 + def.inflationRate, 18);

      const dcSim = simulateDcRetirement({
        currentPrincipalKrw: dcPurePrincipal,
        currentBalanceKrw: dcEval,
        baseAnnualDepositKrw: dcBaseAnnualDeposit,
        wageGrowthPct: dcWageGrowthPct,
        accumReturnPct: dcAccum,
        payoutReturnPct: dcPayout,
        payoutYears: dcPayoutYears,
        serviceYears: dcServiceYears,
        policyRates: taxPolicyRates,
        currentYear,
        currentMonth,
        currentYearDepositedKrw: dcCurrentYearDeposited,
      });

      const personalSim = simulatePersonalPension({
        currentPrincipalKrw: personalPrincipal,
        currentEvalKrw: personalEval,
        monthlyDepositKrw: personalMonthlyAdd,
        isaTransferKrw: personalIsaTransfer,
        accumReturnPct: psAccum,
        dividendYieldPct: personalDivYieldPct,
        separateTaxLimitKrw: separateTaxLimit,
        taxRates: taxPolicyRates,
        currentYear,
        currentMonth,
      });

      // 국민연금은 물가연동이므로 실질가치 유지
      const npsReal = npsMonthlyReal;
      const dcReal = Math.round(dcSim.avgMonthlyNet / inflationFactor);
      const personalReal = Math.round(
        personalSim.firstPhaseMonthlyNet / inflationFactor
      );
      const totalReal = npsReal + dcReal + personalReal;
      const gapReal = totalReal - targetMonthlyRealKrw;

      // 목표 미달 시 개인연금 월 추가 적립액 역산 (1만 원 단위 올림)
      let extraMonthlyNeeded = 0;
      if (gapReal < 0 && personalDivYieldPct > 0) {
        const shortfallNominal = Math.abs(gapReal) * inflationFactor;
        const afterTaxRatio = Math.max(
          0.1,
          1 - taxPolicyRates.pensionTax55to69Pct / 100
        );
        const neededMonthlyGross = shortfallNominal / afterTaxRatio;
        const neededCorpus =
          (neededMonthlyGross * 12) / (personalDivYieldPct / 100);
        const mRate = psAccum / 100 / 12;
        const fvFactor =
          mRate > 0
            ? (Math.pow(1 + mRate, monthsToRetire) - 1) / mRate
            : monthsToRetire;
        if (fvFactor > 0) {
          extraMonthlyNeeded =
            Math.ceil(neededCorpus / fvFactor / 10000) * 10000;
        }
      }

      return {
        ...def,
        dcAccum,
        psAccum,
        npsReal,
        dcReal,
        personalReal,
        totalReal,
        gapReal,
        extraMonthlyNeeded,
      };
    });
  }, [
    npsMonthlyReal,
    dcPurePrincipal,
    dcEval,
    dcBaseAnnualDeposit,
    dcWageGrowthPct,
    dcAccumReturnPct,
    dcPayoutReturnPct,
    dcPayoutYears,
    dcServiceYears,
    dcCurrentYearDeposited,
    personalPrincipal,
    personalEval,
    personalMonthlyAdd,
    personalIsaTransfer,
    personalAccumReturnPct,
    personalDivYieldPct,
    separateTaxLimit,
    taxPolicyRates,
    currentYear,
    currentMonth,
    targetMonthlyRealKrw,
  ]);

  const conservative = scenarios[0];

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
            <Activity className="w-4 h-4 text-rose-600" />
            <span>수익률 · 물가상승률 스트레스 테스트 & 월 300만 원 추가납입 역산</span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            저성장·고물가(수익률 -2%p · 물가 2.5%) 상황에서도 만 65세 현재가치 월 300만 원을 방어할 수 있는지 점검합니다.
          </p>
        </div>

        <span
          className={`self-start md:self-auto px-3 py-1 rounded-full text-xs font-bold border inline-flex items-center gap-1.5 tabular-nums ${
            conservative.gapReal >= 0
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-900 border-amber-200'
          }`}
        >
          {conservative.gapReal >= 0 ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>
                보수적 시나리오도 목표 달성 (+
                {conservative.gapReal.toLocaleString()}원)
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
              <span>
                보수적 방어 필요: 개인연금 월 +
                {conservative.extraMonthlyNeeded.toLocaleString()}원 증액
              </span>
            </>
          )}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs md:text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
            <tr>
              <th className="py-2.5 px-3.5 whitespace-nowrap">시나리오 (조건)</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">DC / 개인 수익률</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">국민연금</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">DC + 개인</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">합산 월 연금 (실질)</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">월 300만 대비 / 역산</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 bg-white">
            {scenarios.map((sc) => (
              <tr
                key={sc.key}
                className={
                  sc.key === 'base' ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                }
              >
                <td className="py-3 px-3.5 whitespace-nowrap">
                  <span
                    className={`inline-block text-[11px] font-bold px-2 py-0.5 rounded-full border ${sc.badgeClass}`}
                  >
                    {sc.label}
                  </span>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {sc.desc}
                  </div>
                </td>
                <td className="py-3 px-3.5 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                  {sc.dcAccum.toFixed(1)}% / {sc.psAccum.toFixed(1)}%
                </td>
                <td className="py-3 px-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                  월 {sc.npsReal.toLocaleString()}원
                </td>
                <td className="py-3 px-3.5 text-right text-slate-700 tabular-nums whitespace-nowrap">
                  월 {(sc.dcReal + sc.personalReal).toLocaleString()}원
                </td>
                <td className="py-3 px-3.5 text-right font-bold text-slate-900 text-sm md:text-base tabular-nums whitespace-nowrap">
                  월 {sc.totalReal.toLocaleString()}원
                </td>
                <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                  {sc.gapReal >= 0 ? (
                    <span className="font-bold text-emerald-700">
                      +{sc.gapReal.toLocaleString()}원 여유
                    </span>
                  ) : (
                    <div>
                      <span className="font-bold text-rose-600">
                        {sc.gapReal.toLocaleString()}원 부족
                      </span>
                      {sc.extraMonthlyNeeded > 0 && (
                        <div className="text-[11px] font-bold text-indigo-700 flex items-center justify-end gap-0.5">
                          <Calculator className="w-3 h-3" />
                          <span>
                            월 +{sc.extraMonthlyNeeded.toLocaleString()}원 적립 시 달성
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
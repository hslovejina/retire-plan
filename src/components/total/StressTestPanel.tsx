'use client';

import React, { useMemo } from 'react';
import { Activity, AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';
import { simulateDcRetirement, getDcTaxPolicyRates } from '@/lib/dcTaxUtils';
import { simulatePersonalPension } from '@/lib/personalPensionUtils';
import { NOMINAL_FACTOR_2044, ANNUAL_INFLATION_RATE } from '@/lib/npsUtils';
import { DcPayoutMode, simulateDcDividendMode } from '@/lib/dcDividendUtils';
import { formatEokMan } from '@/lib/txUtils';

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
  taxPolicyRates: ReturnType<typeof getDcTaxPolicyRates>;
  currentYear: number;
  currentMonth: number;
  dcPayoutMode?: DcPayoutMode;
  dcDivYieldPct?: number;
  dcDivGrowthPct?: number;
  targetMonthlyRealKrw?: number;
}

interface ScenarioDef {
  key: string;
  label: string;
  desc: string;
  returnDeltaPct: number;
  inflationRate: number;
  badgeClass: string;
}

const SCENARIO_DEFS: ScenarioDef[] = [
  {
    key: 'bear',
    label: '보수적 (저수익·고물가)',
    desc: '수익률 -2.0%p · 물가 연 2.5%',
    returnDeltaPct: -2.0,
    inflationRate: 0.025,
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  {
    key: 'highInflation',
    label: '고물가 스트레스',
    desc: '현재 수익률 · 물가 연 3.0%',
    returnDeltaPct: 0,
    inflationRate: 0.03,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  {
    key: 'base',
    label: '기준 시나리오 (현재 설정)',
    desc: '현재 수익률 · 물가 연 2.0%',
    returnDeltaPct: 0,
    inflationRate: ANNUAL_INFLATION_RATE,
    badgeClass: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  {
    key: 'bull',
    label: '낙관적 (성장장)',
    desc: '수익률 +1.5%p · 물가 연 2.0%',
    returnDeltaPct: 1.5,
    inflationRate: ANNUAL_INFLATION_RATE,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
];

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
  dcPayoutMode = 'dividend100',
  dcDivYieldPct = 3.2,
  dcDivGrowthPct = 4.5,
  targetMonthlyRealKrw = 3000000,
}: StressTestPanelProps) {
  const scenarios = useMemo(() => {
    const yearsRemaining = Math.max(1, 2044 - currentYear);

    return SCENARIO_DEFS.map((def) => {
      const effDcReturn = Math.max(0.5, dcAccumReturnPct + def.returnDeltaPct);
      const effPersonalReturn = Math.max(
        0.5,
        personalAccumReturnPct + def.returnDeltaPct
      );

      const inflationFactor =
        Math.abs(def.inflationRate - ANNUAL_INFLATION_RATE) < 0.0001
          ? NOMINAL_FACTOR_2044
          : NOMINAL_FACTOR_2044 *
            Math.pow(
              (1 + def.inflationRate) / (1 + ANNUAL_INFLATION_RATE),
              yearsRemaining
            );

      const dcSim = simulateDcRetirement({
        currentPrincipalKrw: dcPurePrincipal,
        currentBalanceKrw: dcEval,
        baseAnnualDepositKrw: dcBaseAnnualDeposit,
        wageGrowthPct: dcWageGrowthPct,
        accumReturnPct: effDcReturn,
        payoutReturnPct: dcPayoutReturnPct,
        payoutYears: dcPayoutYears,
        serviceYears: dcServiceYears,
        policyRates: taxPolicyRates,
        currentYear,
        currentMonth,
        currentYearDepositedKrw: dcCurrentYearDeposited,
      });

      const dcDivSim =
        dcPayoutMode === 'dividend100'
          ? simulateDcDividendMode({
              projectedCorpusKrw: dcSim.projectedCorpus,
              serviceYears: dcServiceYears,
              dividendYieldPct: dcDivYieldPct,
              dividendGrowthPct: dcDivGrowthPct,
              splitMonthlyNominalKrw: dcSim.avgMonthlyNet,
              splitPayoutYears: dcPayoutYears,
              inflationRate: def.inflationRate,
              baseNominalFactor2044: inflationFactor,
            })
          : null;

      const calcPersonalReal = (monthlyAddKrw: number) => {
        const pSim = simulatePersonalPension({
          currentPrincipalKrw: personalPrincipal,
          currentEvalKrw: personalEval,
          monthlyDepositKrw: monthlyAddKrw,
          isaTransferKrw: personalIsaTransfer,
          accumReturnPct: effPersonalReturn,
          dividendYieldPct: personalDivYieldPct,
          separateTaxLimitKrw: separateTaxLimit,
          taxRates: taxPolicyRates,
          currentYear,
          currentMonth,
        });
        return {
          corpus: pSim.projectedCorpus,
          monthlyReal: Math.round(pSim.firstPhaseMonthlyNet / inflationFactor),
        };
      };

      const personalBase = calcPersonalReal(personalMonthlyAdd);

      // 국민연금은 물가연동이므로 실질가치 유지
      const npsReal = npsMonthlyReal;
      const dcReal =
        dcPayoutMode === 'dividend100' && dcDivSim
          ? dcDivSim.firstYearMonthlyNetReal
          : Math.round(dcSim.avgMonthlyNet / inflationFactor);
      const personalReal = personalBase.monthlyReal;
      const totalReal = npsReal + dcReal + personalReal;
      const gapReal = totalReal - targetMonthlyRealKrw;

      // 목표 미달 시 월 추가 납입금 역산 (1만 원 단위 이진탐색)
      let extraMonthlyNeeded = 0;
      if (gapReal < 0) {
        let low = 0;
        let high = 5000000;
        for (let i = 0; i < 20; i++) {
          const mid = Math.round((low + high) / 2);
          const testPersonal = calcPersonalReal(personalMonthlyAdd + mid);
          if (npsReal + dcReal + testPersonal.monthlyReal >= targetMonthlyRealKrw) {
            high = mid;
          } else {
            low = mid;
          }
        }
        extraMonthlyNeeded = Math.ceil(high / 10000) * 10000;
      }

      return {
        ...def,
        effDcReturn,
        effPersonalReturn,
        totalCorpus2044: dcSim.projectedCorpus + personalBase.corpus,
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
    dcPayoutMode,
    dcDivYieldPct,
    dcDivGrowthPct,
    targetMonthlyRealKrw,
  ]);

  const bearScenario = scenarios[0];

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-indigo-700">
            <Activity className="w-4 h-4" />
            <span>
              수익률 · 물가 스트레스 테스트 & 월 {(targetMonthlyRealKrw / 10000).toLocaleString()}만 원 추가납입 역산
            </span>
          </div>
          <h3 className="text-base font-bold text-slate-900 mt-1">
            DC 수령방식 ({dcPayoutMode === 'dividend100' ? `연금저축 100% 월배당 · 초기 ${dcDivYieldPct.toFixed(1)}%` : `${dcPayoutYears}년 분할수령`}) 기준 민감도 점검
          </h3>
        </div>

        <span
          className={`self-start md:self-auto px-3 py-1 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${
            bearScenario.gapReal >= 0
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {bearScenario.gapReal >= 0 ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>보수적 침체장에서도 월 300만 원 달성</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                보수적 침체장 대비 월 +{Math.round(bearScenario.extraMonthlyNeeded / 10000).toLocaleString()}만 원 추가 적립 권장
              </span>
            </>
          )}
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-xs md:text-sm">
          <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
            <tr>
              <th className="py-2.5 px-3.5 whitespace-nowrap">시나리오</th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                2044년 금융 재원
              </th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                2층 DC (실질)
              </th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                3층 개인 (실질)
              </th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                만 65세 합산 (실질)
              </th>
              <th className="py-2.5 px-3.5 text-right whitespace-nowrap">
                목표 대비 / 월 추가납입 역산
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 bg-white">
            {scenarios.map((s) => (
              <tr
                key={s.key}
                className={
                  s.key === 'base'
                    ? 'bg-blue-50/40 font-semibold'
                    : 'hover:bg-slate-50'
                }
              >
                <td className="py-3 px-3.5 whitespace-nowrap">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-bold border ${s.badgeClass}`}
                  >
                    {s.label}
                  </span>
                  <div className="text-[11px] text-slate-500 mt-1">
                    {s.desc} (DC {s.effDcReturn.toFixed(1)}% / 개인{' '}
                    {s.effPersonalReturn.toFixed(1)}%)
                  </div>
                </td>
                <td className="py-3 px-3.5 text-right font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                  {formatEokMan(s.totalCorpus2044)}
                </td>
                <td className="py-3 px-3.5 text-right font-semibold text-emerald-700 tabular-nums whitespace-nowrap">
                  월 {s.dcReal.toLocaleString()}원
                </td>
                <td className="py-3 px-3.5 text-right font-semibold text-indigo-700 tabular-nums whitespace-nowrap">
                  월 {s.personalReal.toLocaleString()}원
                </td>
                <td className="py-3 px-3.5 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                  월 {s.totalReal.toLocaleString()}원
                </td>
                <td className="py-3 px-3.5 text-right tabular-nums whitespace-nowrap">
                  {s.gapReal >= 0 ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                      <TrendingUp className="w-3.5 h-3.5" />
                      +{s.gapReal.toLocaleString()}원 여유
                    </span>
                  ) : (
                    <div>
                      <div className="text-xs font-bold text-rose-700">
                        {s.gapReal.toLocaleString()}원 부족
                      </div>
                      <div className="text-[11px] font-semibold text-amber-800">
                        개인연금 월 +{(s.extraMonthlyNeeded / 10000).toLocaleString()}만 원 추가 시 달성
                      </div>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dcPayoutMode === 'dividend100' && (
        <div className="text-[11px] text-slate-600 bg-emerald-50/70 border border-emerald-200 rounded-xl px-3.5 py-2.5 leading-relaxed">
          <strong className="text-emerald-800">월배당 모드 참고:</strong> 위 합산액은 만 65세 첫해 배당 기준입니다. 배당성장률(연 +{dcDivGrowthPct.toFixed(1)}%)이 누적되면 만 75–80세 구간부터 실질 월수령액이 분할수령을 역전하고 만 90세 이후에도 원금 소진 없이 종신 지급됩니다.
        </div>
      )}
    </div>
  );
}
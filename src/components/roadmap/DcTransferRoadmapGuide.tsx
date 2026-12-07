'use client';

import React from 'react';
import {
  Landmark,
  ArrowRight,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import { DC_TRANSFER_EXECUTION_STEPS } from '@/lib/dcDividendUtils';

export default function DcTransferRoadmapGuide() {
  return (
    <div className="bg-white border-2 border-emerald-200 rounded-2xl p-5 md:p-6 shadow-xs space-y-4">
      <div className="border-b border-slate-200 pb-3.5">
        <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
          <Landmark className="w-4 h-4" />
          <span>확정 퇴직연금(DC) 이전 및 100% 월배당 전환 실행 마스터 플랜</span>
        </div>
        <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
          신한은행 DC → 타 증권사 IRP(전액) → 타 증권사 연금저축펀드(전액) 단계별 주의사항
        </h3>
        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
          소득세법 시행령 제40조의4(만 55세 이상 · 전액 이체) 요건을 지켜 퇴직소득세 30–50% 감면과 연 1,500만 원 분리과세 한도 제외 혜택을 그대로 승계하면서 IRP 위험자산 70% 규제를 해제하는 정석 경로입니다.
        </p>
      </div>

      <div className="space-y-3">
        {DC_TRANSFER_EXECUTION_STEPS.map((item) => (
          <div
            key={item.step}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-xs font-bold">
                  {item.step}
                </span>
                <span className="text-sm font-bold text-slate-900">
                  {item.title}
                </span>
              </div>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white border border-slate-200 text-slate-700">
                {item.timing}
              </span>
            </div>

            <div className="text-xs md:text-sm text-slate-700 leading-relaxed flex items-start gap-2">
              <ArrowRight className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                <strong className="text-slate-900">실행 방식:</strong>{' '}
                {item.method}
              </span>
            </div>

            <div className="text-xs md:text-sm text-rose-900 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>
                <strong>핵심 주의점:</strong> {item.caution}
              </span>
            </div>

            <div className="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>세무·운용 이점: {item.taxBenefit}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
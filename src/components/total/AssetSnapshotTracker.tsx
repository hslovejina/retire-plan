'use client';

import React, { useState, useMemo } from 'react';
import {
  Camera,
  TrendingUp,
  Trash2,
  Calendar,
} from 'lucide-react';
import { AssetSnapshotRow } from '@/types/pension';
import {
  captureAssetSnapshotAction,
  deleteAssetSnapshotAction,
} from '@/app/actions/snapshot';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';
import { formatEokMan } from '@/lib/txUtils';

interface AssetSnapshotTrackerProps {
  snapshots: AssetSnapshotRow[];
  currentGrandTotal: number;
  currentInvestEval: number;
  projected2044InvestCorpus: number;
}

export default function AssetSnapshotTracker({
  snapshots,
  currentGrandTotal,
  currentInvestEval,
  projected2044InvestCorpus,
}: AssetSnapshotTrackerProps) {
  const { showToast, confirmDelete } = useUiFeedback();
  const [noteInput, setNoteInput] = useState('');
  const [isBusy, setIsBusy] = useState(false);

  const chronological = useMemo(
    () =>
      [...snapshots].sort((a, b) =>
        a.snapshot_ym.localeCompare(b.snapshot_ym)
      ),
    [snapshots]
  );

  const [selectedYm, setSelectedYm] = useState<string | null>(null);

  const targetProgressPct =
    projected2044InvestCorpus > 0
      ? Math.min(100, (currentInvestEval / projected2044InvestCorpus) * 100)
      : 0;

  const handleCaptureNow = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      const res = await captureAssetSnapshotAction(noteInput);
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) setNoteInput('');
    } catch {
      showToast('스냅샷 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDelete = async (row: AssetSnapshotRow) => {
    if (isBusy) return;
    const confirmed = await confirmDelete({
      title: '월별 자산 스냅샷을 삭제할까요?',
      description: `${row.snapshot_ym} 기록 (총 자산 ${Number(
        row.grand_total_krw
      ).toLocaleString()}원)을 DB에서 영구 삭제합니다.`,
      confirmLabel: '스냅샷 삭제',
    });
    if (!confirmed) return;

    setIsBusy(true);
    try {
      const res = await deleteAssetSnapshotAction(row.id);
      showToast(res.message, res.success ? 'success' : 'error');
    } catch {
      showToast('스냅샷 삭제 중 오류가 발생했습니다.', 'error');
    } finally {
      setIsBusy(false);
    }
  };

  // SVG 추이 차트 좌표 계산 (2건 이상 기록 시 렌더링)
  const chart = useMemo(() => {
    if (chronological.length < 2) return null;

    const svgW = 860;
    const svgH = 220;
    const padL = 62;
    const padR = 24;
    const padT = 18;
    const padB = 30;
    const plotW = svgW - padL - padR;
    const plotH = svgH - padT - padB;

    const maxValRaw = chronological.reduce(
      (m, r) => Math.max(m, Number(r.grand_total_krw || 0)),
      0
    );
    const maxVal = Math.max(
      10000000,
      Math.ceil((maxValRaw * 1.1) / 10000000) * 10000000
    );

    const stepX = plotW / (chronological.length - 1);
    const toY = (val: number) => padT + plotH * (1 - val / maxVal);

    const points = chronological.map((row, idx) => {
      const grand = Number(row.grand_total_krw || 0);
      const investEval = Number(row.invest_eval_krw || 0);
      const investPrincipal = Number(row.invest_principal_krw || 0);
      const x = padL + idx * stepX;
      return {
        row,
        x,
        grand,
        investEval,
        investPrincipal,
        yGrand: toY(grand),
        yInvest: toY(investEval),
        yPrincipal: toY(investPrincipal),
      };
    });

    const grandPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.yGrand}`)
      .join(' ');
    const investPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.yInvest}`)
      .join(' ');
    const principalPath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.yPrincipal}`)
      .join(' ');

    const areaPath = `${grandPath} L ${points[points.length - 1].x} ${
      padT + plotH
    } L ${points[0].x} ${padT + plotH} Z`;

    const yTicks = [0, 0.5, 1].map((r) => ({
      val: Math.round(maxVal * r),
      y: padT + plotH * (1 - r),
    }));

    return {
      svgW,
      svgH,
      padL,
      padR,
      points,
      grandPath,
      investPath,
      principalPath,
      areaPath,
      yTicks,
    };
  }, [chronological]);

  const activePoint =
    chart?.points.find((p) => p.row.snapshot_ym === selectedYm) ||
    chart?.points[chart.points.length - 1] ||
    null;

  return (
    <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-blue-700">
            <TrendingUp className="w-4 h-4" />
            <span>월별 순자산 스냅샷 & 2044년 목표 궤적 추적 (매월 1일 Cron 자동 기록)</span>
          </div>
          <h3 className="text-base md:text-lg font-bold text-slate-900 mt-1">
            누적 노후·비상 자산 성장 곡선 ({snapshots.length}개월 기록됨)
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
            placeholder="스냅샷 메모 (선택)"
            className="h-9 w-44 px-3 rounded-xl bg-slate-50 border border-slate-300 text-xs text-slate-800 focus:bg-white focus:border-blue-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleCaptureNow}
            disabled={isBusy}
            className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer whitespace-nowrap"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>
              {isBusy ? '저장 중...' : '이번 달 스냅샷 저장'}
            </span>
          </button>
        </div>
      </div>

      {/* 2044 목표 금융자산 대비 현재 궤적 바 */}
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold tabular-nums">
          <span className="text-slate-700">
            2044년 정년 예상 금융자산(DC+개인연금) 대비 현재 금융자산 달성률
          </span>
          <span className="text-blue-800">
            {formatEokMan(currentInvestEval)} /{' '}
            {formatEokMan(projected2044InvestCorpus)} (
            {targetProgressPct.toFixed(1)}%)
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-200 overflow-hidden">
          <div
            className="h-full bg-blue-600 transition-all duration-300"
            style={{ width: `${targetProgressPct}%` }}
          />
        </div>
        <div className="text-[11px] text-slate-500 tabular-nums">
          현재 실시간 총 자산(국민연금 포함):{' '}
          <strong className="text-slate-800">
            {currentGrandTotal.toLocaleString()}원
          </strong>{' '}
          · 같은 달에 다시 저장하면 해당 월 기록이 최신 시세로 덮어쓰기 됩니다.
        </div>
      </div>

      {/* SVG 성장 곡선 차트 (2개월 이상 쌓이면 표시) */}
      {chart && activePoint ? (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-blue-50/60 border border-blue-200 rounded-xl px-3.5 py-2 tabular-nums">
            <span className="font-bold text-blue-900 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              {activePoint.row.snapshot_ym} 기준
            </span>
            <div className="flex flex-wrap items-center gap-3 text-slate-700">
              <span>
                총 자산:{' '}
                <strong className="text-blue-900">
                  {activePoint.grand.toLocaleString()}원
                </strong>
              </span>
              <span>
                금융 평가액:{' '}
                <strong className="text-emerald-700">
                  {activePoint.investEval.toLocaleString()}원
                </strong>
              </span>
              <span>
                금융 원금:{' '}
                <strong className="text-slate-800">
                  {activePoint.investPrincipal.toLocaleString()}원
                </strong>
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <svg
              viewBox={`0 0 ${chart.svgW} ${chart.svgH}`}
              className="w-full min-w-[600px] h-auto select-none"
              role="img"
              aria-label="월별 순자산 성장 곡선"
            >
              {chart.yTicks.map((t) => (
                <g key={t.val}>
                  <line
                    x1={chart.padL}
                    x2={chart.svgW - chart.padR}
                    y1={t.y}
                    y2={t.y}
                    stroke="#e2e8f0"
                    strokeDasharray={t.val === 0 ? undefined : '3 3'}
                  />
                  <text
                    x={chart.padL - 8}
                    y={t.y + 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="#64748b"
                  >
                    {t.val === 0 ? '0' : formatEokMan(t.val)}
                  </text>
                </g>
              ))}

              <path d={chart.areaPath} fill="#dbeafe" opacity={0.45} />
              <path
                d={chart.grandPath}
                fill="none"
                stroke="#2563eb"
                strokeWidth={2.5}
              />
              <path
                d={chart.investPath}
                fill="none"
                stroke="#10b981"
                strokeWidth={2}
              />
              <path
                d={chart.principalPath}
                fill="none"
                stroke="#64748b"
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />

              {chart.points.map((p, idx) => {
                const isActive = p.row.snapshot_ym === activePoint.row.snapshot_ym;
                const showLabel =
                  chart.points.length <= 12 ||
                  idx === 0 ||
                  idx === chart.points.length - 1 ||
                  idx % Math.ceil(chart.points.length / 8) === 0;
                return (
                  <g
                    key={p.row.snapshot_ym}
                    className="cursor-pointer"
                    onMouseEnter={() => setSelectedYm(p.row.snapshot_ym)}
                    onClick={() => setSelectedYm(p.row.snapshot_ym)}
                  >
                    <circle
                      cx={p.x}
                      cy={p.yGrand}
                      r={isActive ? 5 : 3.5}
                      fill={isActive ? '#1d4ed8' : '#2563eb'}
                      stroke="#ffffff"
                      strokeWidth={1.5}
                    />
                    <circle
                      cx={p.x}
                      cy={p.yInvest}
                      r={isActive ? 4 : 2.8}
                      fill="#10b981"
                    />
                    {showLabel && (
                      <text
                        x={p.x}
                        y={chart.svgH - 8}
                        textAnchor="middle"
                        fontSize="10"
                        fill={isActive ? '#1d4ed8' : '#64748b'}
                        fontWeight={isActive ? '700' : '500'}
                      >
                        {p.row.snapshot_ym.slice(2)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] font-semibold text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-blue-600 inline-block" />총 누적 자산
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 bg-emerald-500 inline-block" />
              금융자산 평가액
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-slate-500 inline-block" />
              금융자산 납입원금
            </span>
          </div>
        </div>
      ) : (
        <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-5 text-center text-xs text-slate-600">
          {snapshots.length === 0
            ? '아직 저장된 월별 스냅샷이 없습니다. 우측 상단 [이번 달 스냅샷 저장]을 눌러 첫 번째 기준점을 기록해 보세요.'
            : '1개월 스냅샷이 기록되었습니다. 다음 달 기록이 추가(2개월 이상)되면 순자산 성장 곡선 차트가 자동으로 표시됩니다.'}
        </div>
      )}

      {/* 저장된 월별 스냅샷 이력 테이블 */}
      {snapshots.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
              <tr>
                <th className="py-2.5 px-3 whitespace-nowrap">기준 연월</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">총 누적 자산</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">전월 대비</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">금융 평가액 (수익률)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">DC / 개인 / 비상</th>
                <th className="py-2.5 px-3 whitespace-nowrap">메모</th>
                <th className="py-2.5 px-3 text-center whitespace-nowrap">삭제</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 bg-white">
              {snapshots.slice(0, 12).map((row, idx) => {
                const grand = Number(row.grand_total_krw || 0);
                const investEval = Number(row.invest_eval_krw || 0);
                const investPrin = Number(row.invest_principal_krw || 0);
                const retPct =
                  investPrin > 0
                    ? ((investEval - investPrin) / investPrin) * 100
                    : 0;
                const prevRow = snapshots[idx + 1];
                const momDiff = prevRow
                  ? grand - Number(prevRow.grand_total_krw || 0)
                  : null;

                return (
                  <tr key={row.id} className="hover:bg-slate-50 transition">
                    <td className="py-2.5 px-3 font-mono font-bold text-blue-800 whitespace-nowrap">
                      {row.snapshot_ym}
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      {grand.toLocaleString()}원
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums whitespace-nowrap">
                      {momDiff !== null ? (
                        <span
                          className={
                            momDiff >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }
                        >
                          {momDiff >= 0 ? '+' : ''}
                          {momDiff.toLocaleString()}원
                        </span>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-slate-800">
                        {investEval.toLocaleString()}원
                      </span>
                      {investPrin > 0 && (
                        <span
                          className={`ml-1.5 font-bold ${
                            retPct >= 0 ? 'text-emerald-700' : 'text-rose-600'
                          }`}
                        >
                          ({retPct >= 0 ? '+' : ''}
                          {retPct.toFixed(1)}%)
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                      {Math.round(Number(row.dc_eval_krw || 0) / 10000)}만 /{' '}
                      {Math.round(Number(row.personal_eval_krw || 0) / 10000)}만 /{' '}
                      {Math.round(Number(row.emergency_eval_krw || 0) / 10000)}만
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 min-w-[140px]">
                      {row.note || '-'}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => handleDelete(row)}
                        disabled={isBusy}
                        className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 transition cursor-pointer disabled:opacity-50"
                        title="스냅샷 삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
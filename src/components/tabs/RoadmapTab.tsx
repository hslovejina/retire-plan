'use client';

import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  Circle,
  Clock,
  Pencil,
  Save,
  X,
  AlertTriangle,
  FileCheck2,
  ShieldCheck,
} from 'lucide-react';
import { MilestoneRow } from '@/types/pension';
import { getTodayDateStr } from '@/lib/dateUtils';
import { parseNumericInput, formatKoreanWon } from '@/lib/txUtils';
import {
  toggleMilestoneCompletedAction,
  saveMilestoneRecordAction,
} from '@/app/actions/roadmap';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';
import DcTransferRoadmapGuide from '@/components/roadmap/DcTransferRoadmapGuide';

interface RoadmapTabProps {
  milestones: MilestoneRow[];
}

export default function RoadmapTab({ milestones }: RoadmapTabProps) {
  const { showToast } = useUiFeedback();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editCompleted, setEditCompleted] = useState<boolean>(false);
  const [editCompletedAt, setEditCompletedAt] = useState<string>('');
  const [editActualAmount, setEditActualAmount] = useState<string>('');
  const [editNote, setEditNote] = useState<string>('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const progressStats = useMemo(() => {
    const total = milestones.length;
    const completed = milestones.filter((m) => m.is_completed).length;
    const pct = total > 0 ? (completed / total) * 100 : 0;
    const nextStep = milestones.find((m) => !m.is_completed);
    return { total, completed, pct, nextStep };
  }, [milestones]);

  const editActualKoreanWon = formatKoreanWon(editActualAmount);

  const handleToggle = async (m: MilestoneRow) => {
    if (busyId !== null) return;
    setBusyId(m.id);
    try {
      const res = await toggleMilestoneCompletedAction({
        id: m.id,
        isCompleted: !m.is_completed,
      });
      showToast(res.message, res.success ? 'success' : 'error');
    } catch {
      showToast('완료 상태 변경 중 오류가 발생했습니다.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleStartEdit = (m: MilestoneRow) => {
    setEditingId(m.id);
    setEditCompleted(Boolean(m.is_completed));
    setEditCompletedAt(m.completed_at || (m.is_completed ? getTodayDateStr() : ''));
    setEditActualAmount(
      Number(m.actual_amount_krw || 0) > 0
        ? String(Number(m.actual_amount_krw))
        : Number(m.target_amount_krw || 0) > 0
        ? String(Number(m.target_amount_krw))
        : ''
    );
    setEditNote(m.actual_note || '');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
  };

  const handleSaveRecord = async (id: number) => {
    if (busyId !== null) return;
    setBusyId(id);
    try {
      const res = await saveMilestoneRecordAction({
        id,
        isCompleted: editCompleted,
        completedAt: editCompletedAt || (editCompleted ? getTodayDateStr() : null),
        actualAmountKrw: Math.max(0, Math.round(parseNumericInput(editActualAmount))),
        actualNote: editNote,
      });
      showToast(res.message, res.success ? 'success' : 'error');
      if (res.success) setEditingId(null);
    } catch {
      showToast('실적 저장 중 오류가 발생했습니다.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. 상단 로드맵 요약 & 진행률 바 */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 md:p-6 shadow-xs space-y-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 text-indigo-700 text-xs font-bold">
              <span>6. 2027–2044년 마스터 실행 로드맵 (DB 완료 체크 · 실적 연동)</span>
            </div>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 tabular-nums">
              진행률: {progressStats.completed} / {progressStats.total}단계 완료 (
              {progressStats.pct.toFixed(0)}%)
            </span>
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-900">
            추납 · 적립 · ISA 전환 · 학자금 인출 · DC 이전 및 정년 배당 전환{' '}
            {progressStats.total}단계 일정
          </h2>
          <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
            각 단계의 완료 버튼을 눌러 진행 상태를 바로 체크하고, 실제 실행일·실행 금액·메모를 기록해 두세요.
          </p>
        </div>

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-800">
              {progressStats.nextStep
                ? `다음 예정 단계: STEP ${progressStats.nextStep.step_no} (${progressStats.nextStep.target_period}) · ${progressStats.nextStep.title}`
                : `모든 ${progressStats.total}단계 마스터 로드맵 실행을 완료했습니다!`}
            </span>
            <span className="font-bold text-indigo-700 tabular-nums">
              {progressStats.pct.toFixed(1)}%
            </span>
          </div>
          <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden">
            <div
              className="h-full bg-indigo-600 transition-all duration-300"
              style={{ width: `${progressStats.pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* 2. 마일스톤 체크리스트 카드 */}
      <div className="grid grid-cols-1 gap-3.5">
        {milestones.map((m) => {
          const isEditing = editingId === m.id;
          const isBusy = busyId === m.id;
          const actualAmt = Number(m.actual_amount_krw || 0);
          const targetAmt = Number(m.target_amount_krw || 0);

          return (
            <div
              key={m.id}
              className={`rounded-2xl p-5 shadow-xs transition border-2 ${
                isEditing
                  ? 'bg-amber-50/40 border-amber-400'
                  : m.is_completed
                  ? 'bg-emerald-50/35 border-emerald-200'
                  : 'bg-white border-slate-200/90 hover:border-blue-300'
              }`}
            >
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="flex items-start gap-3.5 flex-1">
                  <button
                    type="button"
                    onClick={() => handleToggle(m)}
                    disabled={isBusy}
                    className={`mt-0.5 shrink-0 p-1 rounded-full transition cursor-pointer disabled:opacity-50 ${
                      m.is_completed
                        ? 'text-emerald-600 hover:bg-emerald-100'
                        : 'text-slate-300 hover:text-indigo-600 hover:bg-indigo-50'
                    }`}
                    title={m.is_completed ? '완료 해제' : '완료 체크'}
                  >
                    {m.is_completed ? (
                      <CheckCircle2 className="w-6 h-6" />
                    ) : (
                      <Circle className="w-6 h-6" />
                    )}
                  </button>

                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                          m.is_completed
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                        }`}
                      >
                        STEP {m.step_no}
                      </span>
                      <span className="text-xs font-bold text-amber-800 flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-600" />
                        {m.target_period}
                      </span>
                      {m.is_completed && (
                        <span className="text-xs font-bold text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          완료됨{m.completed_at ? ` (${m.completed_at})` : ''}
                        </span>
                      )}
                      {isEditing && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">
                          실적 편집 중
                        </span>
                      )}
                    </div>

                    <h3
                      className={`text-base font-bold ${
                        m.is_completed
                          ? 'text-slate-700 line-through decoration-emerald-400/70'
                          : 'text-slate-900'
                      }`}
                    >
                      {m.title}
                    </h3>
                    <p className="text-xs md:text-sm text-slate-600 leading-relaxed">
                      {m.detail}
                    </p>

                    {(actualAmt > 0 || m.actual_note) && !isEditing && (
                      <div className="mt-2 bg-white/90 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-700 flex flex-wrap items-center gap-x-3 gap-y-1">
                        {actualAmt > 0 && (
                          <span className="font-bold text-indigo-800 tabular-nums">
                            실제 실행 금액: {actualAmt.toLocaleString()}원
                          </span>
                        )}
                        {m.actual_note && (
                          <span className="text-slate-600">메모: {m.actual_note}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
                  {targetAmt > 0 && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl px-4 py-2 text-right">
                      <div className="text-[11px] font-medium text-emerald-700">
                        기준 실행 금액
                      </div>
                      <div className="text-sm font-bold text-emerald-900 tabular-nums mt-0.5">
                        {targetAmt.toLocaleString()}원
                      </div>
                    </div>
                  )}

                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => handleStartEdit(m)}
                      className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-blue-100 text-slate-700 hover:text-blue-800 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>실적 기록·수정</span>
                    </button>
                  )}
                </div>
              </div>

              {isEditing && (
                <div className="mt-4 pt-4 border-t border-amber-200 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      완료 상태
                    </label>
                    <select
                      value={editCompleted ? 'DONE' : 'TODO'}
                      onChange={(e) => {
                        const done = e.target.value === 'DONE';
                        setEditCompleted(done);
                        if (done && !editCompletedAt) {
                          setEditCompletedAt(getTodayDateStr());
                        }
                      }}
                      className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-800"
                    >
                      <option value="TODO">진행 예정</option>
                      <option value="DONE">실행 완료</option>
                    </select>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      실제 완료일
                    </label>
                    <input
                      type="date"
                      value={editCompletedAt}
                      onChange={(e) => setEditCompletedAt(e.target.value)}
                      className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-mono font-semibold text-slate-900"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="block text-[11px] font-bold text-slate-700">
                        실제 금액 (원)
                      </label>
                      {editActualKoreanWon && (
                        <span className="text-[10px] font-bold text-indigo-700 tabular-nums truncate">
                          {editActualKoreanWon}
                        </span>
                      )}
                    </div>
                    <input
                      type="number"
                      step={1000}
                      min={0}
                      value={editActualAmount}
                      onChange={(e) => setEditActualAmount(e.target.value)}
                      placeholder="예: 3622920"
                      className="w-full h-10 px-2.5 rounded-xl bg-white border border-slate-300 text-xs font-bold text-indigo-800 tabular-nums"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      실적 메모
                    </label>
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="예: 2027.03 국민연금 추납 7개월 완납"
                      className="w-full h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
                    />
                  </div>

                  <div className="md:col-span-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleSaveRecord(m.id)}
                      disabled={isBusy}
                      className="flex-1 h-10 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isBusy ? '저장 중...' : '실적 저장'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={isBusy}
                      className="h-10 px-3 rounded-xl bg-white hover:bg-slate-100 border-2 border-slate-300 text-slate-700 text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>수정 취소</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 3. DC 퇴직연금 타 증권사 이전 & 100% 월배당 전환 4단계 실행 가이드 */}
      <DcTransferRoadmapGuide />

      {/* 4. 하단 고정 주의사항 (연금저축 1번 / 2번 분리 운용 가이드) */}
      <div className="bg-amber-50/70 border-2 border-amber-300 rounded-2xl p-5 md:p-6 shadow-xs space-y-4">
        <div className="flex items-start gap-3">
          <div className="p-2 rounded-xl bg-amber-100 text-amber-800 shrink-0 mt-0.5">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-bold text-amber-800">
              실전 세무 필수 주의사항 · 연금저축 1번 / 2번 계좌 분리 운용 가이드
            </div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 mt-0.5">
              연금저축1에서만 세액공제를 받고, 연금저축2를 세금 0원 학자금·비상금으로 지키는 4단계 절차
            </h3>
            <p className="text-xs md:text-sm text-slate-700 mt-1 leading-relaxed">
              증권사 개설 단계에는 &apos;세액공제용 / 비공제용&apos; 구분 설정이 따로 없으며,{' '}
              <strong>매년 연말정산 선택 제출</strong>과{' '}
              <strong>인출 전 국세청 확인서 제출</strong>로 두 계좌의 성격을 완벽히 분리합니다.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="bg-white border border-amber-200/90 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-700">
              <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200">
                1단계 · 평소 납입
              </span>
              <span>계좌별 납입 한도 분리</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              <strong>연금저축1</strong>에는 연간 세액공제 한도인{' '}
              <strong>600만 원(월 50만 원)</strong>을 적립하고,{' '}
              <strong>연금저축2</strong>에는 학자금·비상금 목적 자금을 별도 납입합니다.
            </p>
          </div>

          <div className="bg-white border border-amber-200/90 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-800">
              <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200">
                2단계 · 매년 1–2월
              </span>
              <span>연말정산 간소화에서 연금저축2 체크 해제</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              국세청 홈택스 연말정산 간소화 <strong>[연금저축]</strong> 조회 시 두 계좌가 모두 뜹니다. 이때{' '}
              <strong>연금저축1만 체크</strong>하고,{' '}
              <strong>연금저축2는 반드시 체크 해제</strong>한 뒤 자료를 내려받아 회사에 제출합니다.
            </p>
          </div>

          <div className="bg-white border border-amber-200/90 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-700">
              <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200">
                3단계 · 다음 해 7월 이후
              </span>
              <span>공제 미적용(비공제) 전산 확정</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              연말정산 내역이 국세청 전산에 최종 반영되는 다음 해 7월 이후부터{' '}
              <strong>연금저축1 = 공제 적용</strong>,{' '}
              <strong>연금저축2 = 세액공제 미적용(0원)</strong>으로 공식 서류 발급이 가능해집니다.
            </p>
          </div>

          <div className="bg-white border border-amber-200/90 rounded-xl p-4 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-teal-800">
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>4단계 · 학자금 인출 전 필수 증빙 제출</span>
            </div>
            <p className="text-xs text-slate-700 leading-relaxed">
              증권사는 공제 여부를 자동 파악하지 못하므로, 인출 전 홈택스(민원증명) 또는 정부24에서{' '}
              <strong>『연금보험료 등 소득·세액공제 확인서』</strong>를 발급해 미래에셋증권에 제출하면 비공제 원금 범위 내에서{' '}
              <strong>세금 0원</strong>으로 인출됩니다.
            </p>
          </div>
        </div>

        <div className="bg-white/90 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-slate-700 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <div>
            <strong className="text-slate-900">
              ISA 만기 자금을 연금저축2로 전환할 때 주의사항:
            </strong>{' '}
            만기 60일 내 전환 시 전환액의 10%(최대 300만 원) 추가 세액공제는 연금저축2에서도 동일하게 적용됩니다. 단,{' '}
            <strong>전환한 당해 연도에는 절대 인출하지 말고</strong> 다음 해 7월 이후 인출해야 하며,{' '}
            <strong>공제받은 금액(최대 300만 원)과 운용수익은 만 65세까지 계좌에 남겨두어야</strong> 16.5% 기타소득세를 피할 수 있습니다.
          </div>
        </div>
      </div>
    </div>
  );
}
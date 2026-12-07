'use client';

import React, { useState } from 'react';
import {
  X,
  BellRing,
  SearchCheck,
  CheckCircle2,
  XCircle,
  RotateCcw,
  ExternalLink,
  PlusCircle,
  ShieldCheck,
  AlertTriangle,
  Trash2,
} from 'lucide-react';
import { PolicyRuleRow, PolicyProposalRow } from '@/types/pension';
import { formatPolicyNumber } from '@/lib/policyUtils';
import {
  checkPolicyUpdatesAction,
  approvePolicyProposalAction,
  rejectPolicyProposalAction,
  rollbackPolicyProposalAction,
  createManualPolicyProposalAction,
  deletePolicyProposalAction,
} from '@/app/actions/policy';
import { useUiFeedback } from '@/components/common/UiFeedbackProvider';

interface PolicyUpdateDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  policyRules: PolicyRuleRow[];
  policyProposals: PolicyProposalRow[];
}

export default function PolicyUpdateDrawer({
  isOpen,
  onClose,
  policyRules,
  policyProposals,
}: PolicyUpdateDrawerProps) {
  const { showToast, confirmDelete } = useUiFeedback();
  const [innerTab, setInnerTab] = useState<'pending' | 'active' | 'history'>(
    'pending'
  );
  const [isScanning, setIsScanning] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [noticeMsg, setNoticeMsg] = useState('');
  const [editValues, setEditValues] = useState<Record<number, string>>({});

  const [showManualForm, setShowManualForm] = useState(false);
  const [manualRuleKey, setManualRuleKey] = useState('NPS_A_VALUE');
  const [manualYear, setManualYear] = useState(2027);
  const [manualValue, setManualValue] = useState('3289316');
  const [manualSummary, setManualSummary] = useState(
    '2027년 국민연금 전체 가입자 평균소득월액(A값) 3% 인상 고시 반영'
  );

  if (!isOpen) return null;

  const pendingList = policyProposals.filter((p) => p.status === 'PENDING');
  const historyList = policyProposals.filter((p) => p.status !== 'PENDING');
  const uniqueRules = Array.from(
    new Map(policyRules.map((r) => [r.rule_key, r])).values()
  );

  const handleScanNow = async () => {
    setIsScanning(true);
    setNoticeMsg('');
    try {
      const res = await checkPolicyUpdatesAction();
      setNoticeMsg(res.message);
      showToast(res.message, res.success ? 'info' : 'error');
      if (res.insertedCount > 0) setInnerTab('pending');
    } catch {
      const msg = '정책 점검 중 오류가 발생했습니다.';
      setNoticeMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsScanning(false);
    }
  };

  const handleApprove = async (proposal: PolicyProposalRow) => {
    setBusyId(proposal.id);
    setNoticeMsg('');
    try {
      const editedStr = editValues[proposal.id];
      const overrideNum =
        editedStr !== undefined && editedStr.trim() !== ''
          ? Number(editedStr.replace(/,/g, ''))
          : undefined;
      const res = await approvePolicyProposalAction(proposal.id, overrideNum);
      setNoticeMsg(res.message);
      showToast(res.message, res.success ? 'success' : 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReject = async (id: number) => {
    setBusyId(id);
    setNoticeMsg('');
    try {
      const res = await rejectPolicyProposalAction(id);
      setNoticeMsg(res.message);
      showToast(res.message, res.success ? 'info' : 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleRollback = async (id: number) => {
    setBusyId(id);
    setNoticeMsg('');
    try {
      const res = await rollbackPolicyProposalAction(id);
      setNoticeMsg(res.message);
      showToast(res.message, res.success ? 'info' : 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteHistory = async (item: PolicyProposalRow) => {
    const confirmed = await confirmDelete({
      title: '정책 이력을 삭제할까요?',
      description: `[${item.effective_year}년] ${item.label} (${formatPolicyNumber(
        item.proposed_value_num,
        item.unit
      )}) 처리 이력을 목록에서 영구 삭제합니다.`,
      confirmLabel: '이력 삭제',
    });
    if (!confirmed) return;

    setBusyId(item.id);
    setNoticeMsg('');
    try {
      const res = await deletePolicyProposalAction(item.id);
      setNoticeMsg(res.message);
      showToast(res.message, res.success ? 'success' : 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleManualSubmit = async () => {
    const val = Number(manualValue.replace(/,/g, ''));
    if (Number.isNaN(val)) return;
    setIsScanning(true);
    try {
      const res = await createManualPolicyProposalAction({
        ruleKey: manualRuleKey,
        effectiveYear: manualYear,
        proposedValueNum: val,
        summary: manualSummary,
        lawBasis: `${manualYear}년 공식 고시 기준`,
      });
      setNoticeMsg(res.message);
      showToast(res.message, res.success ? 'success' : 'error');
      setShowManualForm(false);
      setInnerTab('pending');
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 md:p-6">
      <div className="bg-white border border-slate-200 rounded-3xl w-full max-w-4xl max-h-[88vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base md:text-lg font-bold text-slate-900">
                정부 연금·세법 정책 자동 감지 & 원클릭 승인센터
              </h2>
              <p className="text-xs text-slate-500">
                변경된 법령을 감지하면 변경 전·후 수치와 출처를 확인한 뒤 버튼 한 번으로 앱 전체에 반영합니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-200/70 text-slate-500 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-semibold">
            <button
              type="button"
              onClick={() => setInnerTab('pending')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                innerTab === 'pending'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              승인 대기함 ({pendingList.length})
            </button>
            <button
              type="button"
              onClick={() => setInnerTab('active')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                innerTab === 'active'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              적용 중인 정책 ({policyRules.length})
            </button>
            <button
              type="button"
              onClick={() => setInnerTab('history')}
              className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                innerTab === 'history'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              승인·거절 이력 ({historyList.length})
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>직접 등록/테스트</span>
            </button>
            <button
              type="button"
              onClick={handleScanNow}
              disabled={isScanning}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
            >
              <SearchCheck className="w-4 h-4" />
              <span>
                {isScanning ? '정부 정책 검색 중...' : '최신 정부 정책 지금 점검'}
              </span>
            </button>
          </div>
        </div>

        {noticeMsg && (
          <div className="mx-5 mt-3 px-4 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <span>{noticeMsg}</span>
          </div>
        )}

        {showManualForm && (
          <div className="mx-5 mt-3 p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-xs font-bold text-slate-800">
              정책 변경안 수동 등록 (원클릭 승인·롤백 기능 테스트용)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                value={manualRuleKey}
                onChange={(e) => setManualRuleKey(e.target.value)}
                className="h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800"
              >
                {uniqueRules.map((r) => (
                  <option key={r.rule_key} value={r.rule_key}>
                    [{r.category}] {r.label} ({r.unit})
                  </option>
                ))}
              </select>
              <input
                type="number"
                value={manualYear}
                onChange={(e) => setManualYear(Number(e.target.value))}
                placeholder="시행 연도 (예: 2027)"
                className="h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-semibold text-slate-800"
              />
              <input
                type="text"
                value={manualValue}
                onChange={(e) => setManualValue(e.target.value)}
                placeholder="변경할 수치"
                className="h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-blue-700"
              />
            </div>
            <div className="flex flex-col md:flex-row gap-2">
              <input
                type="text"
                value={manualSummary}
                onChange={(e) => setManualSummary(e.target.value)}
                placeholder="변경 사유 및 요약"
                className="flex-1 h-10 px-3 rounded-xl bg-white border border-slate-300 text-xs text-slate-800"
              />
              <button
                type="button"
                onClick={handleManualSubmit}
                disabled={isScanning}
                className="px-4 h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
              >
                승인 대기함에 올리기
              </button>
            </div>
          </div>
        )}

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {innerTab === 'pending' && (
            <>
              {pendingList.length === 0 ? (
                <div className="bg-slate-50 border border-dashed border-slate-300 rounded-2xl p-10 text-center space-y-2">
                  <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                  <div className="text-sm font-bold text-slate-800">
                    현재 승인 대기 중인 정부 정책 변경안이 없습니다.
                  </div>
                  <p className="text-xs text-slate-500">
                    상단의 [최신 정부 정책 지금 점검]을 눌러 확인하거나, [직접 등록/테스트]로 승인 흐름을 바로 체험해 보세요.
                  </p>
                </div>
              ) : (
                pendingList.map((p) => {
                  const editedVal =
                    editValues[p.id] !== undefined
                      ? editValues[p.id]
                      : String(p.proposed_value_num);
                  return (
                    <div
                      key={p.id}
                      className="bg-white border-2 border-amber-200 rounded-2xl p-4 md:p-5 space-y-3 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                            {p.category} · {p.effective_year}년 시행
                          </span>
                          <span
                            className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                              p.confidence_status === '시행확정'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border-amber-200'
                            }`}
                          >
                            {p.confidence_status}
                          </span>
                          {p.change_type === 'LOGIC_NOTICE' && (
                            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 flex items-center gap-1">
                              <AlertTriangle className="w-3 h-3" /> 공식 구조 변경 참고
                            </span>
                          )}
                        </div>
                        {p.source_url && (
                          <a
                            href={p.source_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-semibold text-blue-600 hover:underline flex items-center gap-1"
                          >
                            <span>출처 확인</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>

                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {p.label}
                        </h3>
                        <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                          {p.summary}
                        </p>
                        {p.law_basis && (
                          <div className="text-[11px] font-medium text-slate-500 mt-1">
                            근거 법령/고시: {p.law_basis}
                          </div>
                        )}
                      </div>

                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 text-sm tabular-nums">
                          <div>
                            <div className="text-[11px] text-slate-500">
                              현재 적용값
                            </div>
                            <div className="font-bold text-slate-600">
                              {formatPolicyNumber(p.current_value_num, p.unit)}
                            </div>
                          </div>
                          <span className="text-slate-400 font-bold">→</span>
                          <div>
                            <div className="text-[11px] text-blue-700 font-semibold">
                              감지된 변경값 (수정 가능, 단위: {p.unit})
                            </div>
                            <input
                              type="text"
                              value={editedVal}
                              onChange={(e) =>
                                setEditValues((prev) => ({
                                  ...prev,
                                  [p.id]: e.target.value,
                                }))
                              }
                              className="mt-0.5 h-9 w-40 px-2.5 rounded-lg bg-white border-2 border-blue-400 font-bold text-blue-800 text-sm tabular-nums"
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleReject(p.id)}
                            disabled={busyId === p.id}
                            className="px-3.5 py-2 rounded-xl bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-slate-700 hover:text-rose-700 text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                          >
                            <XCircle className="w-4 h-4" />
                            <span>무시</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleApprove(p)}
                            disabled={busyId === p.id}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            <span>
                              {busyId === p.id
                                ? '적용 중...'
                                : '원클릭 승인 및 DB 적용'}
                            </span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {innerTab === 'active' && (
            <div className="overflow-x-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">분류</th>
                    <th className="py-2.5 px-3">시행 연도</th>
                    <th className="py-2.5 px-3">정책 항목</th>
                    <th className="py-2.5 px-3 text-right">적용 수치</th>
                    <th className="py-2.5 px-3">근거 법령</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 bg-white">
                  {policyRules.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-bold text-blue-700">
                        {r.category}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold text-slate-700">
                        {r.effective_year}년
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {r.label}
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-emerald-700 tabular-nums">
                        {formatPolicyNumber(r.value_num, r.unit)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">
                        {r.law_basis}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {innerTab === 'history' && (
            <div className="space-y-3">
              {historyList.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  아직 처리된 정책 승인·거절 이력이 없습니다.
                </div>
              ) : (
                historyList.map((h) => (
                  <div
                    key={h.id}
                    className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            h.status === 'APPROVED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {h.status === 'APPROVED' ? '승인 적용됨' : '무시됨'}
                        </span>
                        <span className="text-xs font-bold text-slate-900">
                          [{h.effective_year}년] {h.label}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 tabular-nums">
                        {formatPolicyNumber(h.current_value_num, h.unit)} →{' '}
                        <strong>
                          {formatPolicyNumber(h.proposed_value_num, h.unit)}
                        </strong>{' '}
                        ({h.summary})
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {h.status === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => handleRollback(h.id)}
                          disabled={busyId === h.id}
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-300 text-xs font-bold text-amber-800 flex items-center gap-1 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>이전 값으로 되돌리기</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteHistory(h)}
                        disabled={busyId === h.id}
                        className="p-2 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-slate-500 hover:text-rose-600 transition cursor-pointer"
                        title="이력 삭제"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
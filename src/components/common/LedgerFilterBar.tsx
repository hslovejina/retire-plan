'use client';

import React from 'react';
import { Calendar, ListFilter } from 'lucide-react';

interface LedgerFilterBarProps {
  years: string[];
  selectedYear: string;
  onYearChange: (nextYear: string) => void;
  showRecentOnly: boolean;
  onToggleRecentOnly: (next: boolean) => void;
  totalCount: number;
  visibleCount: number;
  recentLimit?: number;
  accent?: 'blue' | 'indigo' | 'amber';
}

const ACCENT_CLASSES = {
  blue: {
    selectBorder: 'border-blue-200 focus:border-blue-500 text-blue-900',
    activeBtn: 'bg-blue-600 text-white border-blue-600',
    badgeText: 'text-blue-700',
  },
  indigo: {
    selectBorder: 'border-indigo-200 focus:border-indigo-500 text-indigo-900',
    activeBtn: 'bg-indigo-600 text-white border-indigo-600',
    badgeText: 'text-indigo-700',
  },
  amber: {
    selectBorder: 'border-amber-200 focus:border-amber-500 text-amber-900',
    activeBtn: 'bg-amber-600 text-white border-amber-600',
    badgeText: 'text-amber-800',
  },
} as const;

export default function LedgerFilterBar({
  years,
  selectedYear,
  onYearChange,
  showRecentOnly,
  onToggleRecentOnly,
  totalCount,
  visibleCount,
  recentLimit = 12,
  accent = 'blue',
}: LedgerFilterBarProps) {
  if (years.length === 0 && totalCount === 0) return null;

  const styles = ACCENT_CLASSES[accent];
  const hasMoreThanLimit = totalCount > recentLimit;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50/90 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 font-bold text-slate-600">
          <Calendar className="w-3.5 h-3.5 text-slate-500" />
          <span>연도 필터</span>
        </div>

        <select
          value={selectedYear}
          onChange={(e) => onYearChange(e.target.value)}
          className={`h-8 px-2.5 rounded-lg bg-white border font-bold text-xs cursor-pointer focus:outline-none ${styles.selectBorder}`}
        >
          <option value="ALL">전체 연도</option>
          {years.map((yr) => (
            <option key={yr} value={yr}>
              {yr}년
            </option>
          ))}
        </select>

        {hasMoreThanLimit && (
          <div className="inline-flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => onToggleRecentOnly(true)}
              className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition cursor-pointer ${
                showRecentOnly
                  ? styles.activeBtn
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              최근 {recentLimit}건
            </button>
            <button
              type="button"
              onClick={() => onToggleRecentOnly(false)}
              className={`px-2.5 py-1 rounded-md font-bold text-[11px] transition cursor-pointer ${
                !showRecentOnly
                  ? styles.activeBtn
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              전체 {totalCount}건
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 tabular-nums">
        <ListFilter className="w-3.5 h-3.5 text-slate-400" />
        <span>
          {selectedYear === 'ALL' ? '전체' : `${selectedYear}년`} 총{' '}
          <strong className={styles.badgeText}>{totalCount}건</strong>
          {showRecentOnly && totalCount > visibleCount
            ? ` (최신 ${visibleCount}건 표시 중)`
            : ' 표시 중'}
        </span>
      </div>
    </div>
  );
}
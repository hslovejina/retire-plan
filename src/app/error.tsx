'use client';

import React, { useEffect } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('retire-plan runtime error:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-[#f4f6f9] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-lg p-6 md:p-7 space-y-5 text-center">
        <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
          <AlertTriangle className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-lg font-bold text-slate-900">
            일시적인 연결 오류가 발생했습니다
          </h1>
          <p className="text-xs md:text-sm text-slate-600 leading-relaxed">
            데이터베이스(Neon) 절전 해제 지연이나 일시적인 네트워크 오류일 수 있습니다. 잠시 후 다시 시도해 주세요.
          </p>
          {error.digest && (
            <p className="text-[11px] font-mono text-slate-400 pt-1">
              오류 코드: {error.digest}
            </p>
          )}
        </div>

        <div className="flex items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="px-4 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>다시 시도</span>
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 h-10 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>전체 새로고침</span>
          </button>
        </div>
      </div>
    </div>
  );
}
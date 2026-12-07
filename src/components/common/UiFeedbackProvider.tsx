'use client';

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
} from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Info,
  X,
  Trash2,
} from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'error';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

export interface ConfirmDeleteOptions {
  title: string;
  description: string;
  confirmLabel?: string;
}

interface UiFeedbackContextValue {
  showToast: (message: string, tone?: ToastTone) => void;
  confirmDelete: (options: ConfirmDeleteOptions) => Promise<boolean>;
}

type TimeoutHandle = ReturnType<typeof setTimeout>;
type TimerRegistry = Record<number, TimeoutHandle>;

const UiFeedbackContext = createContext<UiFeedbackContextValue | null>(null);

export function useUiFeedback(): UiFeedbackContextValue {
  const ctx = useContext(UiFeedbackContext);
  if (!ctx) {
    throw new Error('useUiFeedback은 UiFeedbackProvider 내부에서 사용해야 합니다.');
  }
  return ctx;
}

export default function UiFeedbackProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmDeleteOptions | null>(
    null
  );

  const nextToastIdRef = useRef(1);
  const timersRef = useRef<TimerRegistry>({});
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const dismissToast = useCallback((id: number) => {
    const timer = timersRef.current[id];
    if (timer) {
      clearTimeout(timer);
      delete timersRef.current[id];
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      if (!message.trim()) return;
      const id = nextToastIdRef.current++;
      setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);

      const timer = setTimeout(() => {
        delete timersRef.current[id];
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3400);
      timersRef.current[id] = timer;
    },
    []
  );

  const resolveConfirm = useCallback((confirmed: boolean) => {
    if (resolverRef.current) {
      resolverRef.current(confirmed);
      resolverRef.current = null;
    }
    setConfirmState(null);
  }, []);

  const confirmDelete = useCallback((options: ConfirmDeleteOptions) => {
    if (resolverRef.current) {
      resolverRef.current(false);
      resolverRef.current = null;
    }
    setConfirmState(options);
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  useEffect(() => {
    if (!confirmState) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resolveConfirm(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmState, resolveConfirm]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((timer) => clearTimeout(timer));
    };
  }, []);

  const value = useMemo(
    () => ({ showToast, confirmDelete }),
    [showToast, confirmDelete]
  );

  return (
    <UiFeedbackContext.Provider value={value}>
      {children}

      {/* 플로팅 토스트 알림 */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-22 md:bottom-24 left-4 right-4 md:left-auto md:right-6 z-[60] flex flex-col gap-2 md:max-w-md pointer-events-none"
        >
          {toasts.map((toast) => {
            const toneClasses =
              toast.tone === 'error'
                ? 'bg-rose-950/95 text-rose-50 border-rose-700'
                : toast.tone === 'info'
                ? 'bg-slate-900/95 text-blue-50 border-blue-700/80'
                : 'bg-slate-900/95 text-emerald-50 border-emerald-700/80';

            return (
              <div
                key={toast.id}
                className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg backdrop-blur text-xs md:text-sm font-medium ${toneClasses}`}
              >
                {toast.tone === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                ) : toast.tone === 'info' ? (
                  <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                )}
                <span className="flex-1 leading-snug">{toast.message}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  className="text-slate-400 hover:text-white transition cursor-pointer p-0.5"
                  aria-label="알림 닫기"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* 2단계 삭제 확인 모달 */}
      {confirmState && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={() => resolveConfirm(false)}
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-rose-100 text-rose-600 shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">
                  {confirmState.title}
                </h3>
                <p className="text-xs md:text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                  {confirmState.description}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => resolveConfirm(false)}
                className="px-4 h-10 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold transition cursor-pointer"
              >
                취소
              </button>
              <button
                type="button"
                onClick={() => resolveConfirm(true)}
                className="px-4 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmState.confirmLabel || '삭제 확인'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </UiFeedbackContext.Provider>
  );
}
'use client';

import React, { useState, useEffect, useCallback, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, Delete } from 'lucide-react';
import { verifyPinAction } from '@/app/actions/auth';

interface PinGateProps {
  initialUnlocked: boolean;
  children: React.ReactNode;
}

export default function PinGate({ initialUnlocked, children }: PinGateProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pin, setPin] = useState<string>('');
  const [rememberDevice, setRememberDevice] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const isBusy = isSubmitting || isPending;

  const handleVerify = useCallback(
    async (targetPin: string) => {
      if (targetPin.length !== 6 || isSubmitting) return;
      setIsSubmitting(true);
      setErrorMsg('');
      try {
        const result = await verifyPinAction(targetPin, rememberDevice);
        if (result.success) {
          setPin('');
          startTransition(() => {
            router.refresh();
          });
        } else {
          setErrorMsg(result.message || 'PIN 번호가 올바르지 않습니다.');
          setPin('');
        }
      } catch {
        setErrorMsg('인증 중 오류가 발생했습니다. 다시 시도해 주세요.');
        setPin('');
      } finally {
        setIsSubmitting(false);
      }
    },
    [rememberDevice, isSubmitting, router]
  );

  const handleDigit = useCallback(
    (digit: string) => {
      if (isBusy || pin.length >= 6) return;
      setErrorMsg('');
      const nextPin = pin + digit;
      setPin(nextPin);
      if (nextPin.length === 6) {
        setTimeout(() => handleVerify(nextPin), 80);
      }
    },
    [handleVerify, isBusy, pin]
  );

  const handleBackspace = useCallback(() => {
    if (isBusy) return;
    setErrorMsg('');
    setPin((prev) => prev.slice(0, -1));
  }, [isBusy]);

  const handleClear = useCallback(() => {
    if (isBusy) return;
    setErrorMsg('');
    setPin('');
  }, [isBusy]);

  useEffect(() => {
    if (initialUnlocked) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [initialUnlocked, handleDigit, handleBackspace, handleClear]);

  if (initialUnlocked) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-screen bg-[#f4f6f9] text-slate-900 flex items-center justify-center p-4 select-none">
      <div className="w-full max-w-sm bg-white border border-slate-200/90 rounded-3xl p-6 md:p-8 shadow-xl shadow-slate-200/60 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center mx-auto text-blue-600">
            <Lock className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            연금 & 학자금 마스터플랜
          </h1>
          <p className="text-xs text-slate-500">
            6자리 보안 PIN 번호를 입력해 주세요
          </p>
        </div>

        <div className="flex justify-center gap-3 py-2">
          {[0, 1, 2, 3, 4, 5].map((idx) => {
            const isFilled = idx < pin.length || isPending;
            return (
              <div
                key={idx}
                className={`w-4 h-4 rounded-full transition-all duration-150 ${
                  isFilled
                    ? 'bg-blue-600 scale-110 shadow-sm'
                    : 'bg-slate-100 border-2 border-slate-300'
                }`}
              />
            );
          })}
        </div>

        <div className="h-5 text-center">
          {errorMsg ? (
            <p className="text-xs font-semibold text-rose-600 animate-pulse">
              {errorMsg}
            </p>
          ) : isPending ? (
            <p className="text-xs font-semibold text-emerald-700">
              인증 완료! 자산 데이터를 불러오는 중...
            </p>
          ) : isSubmitting ? (
            <p className="text-xs font-medium text-blue-600">
              PIN 번호 확인 중...
            </p>
          ) : (
            <p className="text-xs text-slate-400">
              키보드 숫자키 또는 아래 버튼을 눌러주세요
            </p>
          )}
        </div>

        <label className="flex items-center justify-center gap-2 text-xs font-medium text-slate-700 cursor-pointer py-1">
          <input
            type="checkbox"
            checked={rememberDevice}
            onChange={(e) => setRememberDevice(e.target.checked)}
            className="w-4 h-4 rounded accent-blue-600 cursor-pointer"
          />
          <span>이 기기에서 자동 로그인 유지 (1년)</span>
        </label>

        <div className="grid grid-cols-3 gap-2.5">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
            <button
              key={num}
              type="button"
              onClick={() => handleDigit(num)}
              disabled={isBusy}
              className="h-14 rounded-2xl bg-slate-50 hover:bg-slate-100 active:bg-blue-50 active:text-blue-700 border border-slate-200 text-lg font-bold text-slate-800 transition cursor-pointer"
            >
              {num}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            disabled={isBusy}
            className="h-14 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-500 transition cursor-pointer"
          >
            초기화
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            disabled={isBusy}
            className="h-14 rounded-2xl bg-slate-50 hover:bg-slate-100 active:bg-blue-50 active:text-blue-700 border border-slate-200 text-lg font-bold text-slate-800 transition cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            disabled={isBusy}
            className="h-14 rounded-2xl bg-white hover:bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 transition cursor-pointer"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
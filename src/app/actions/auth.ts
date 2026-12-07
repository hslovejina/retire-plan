'use server';

import crypto from 'crypto';
import { cookies } from 'next/headers';

const AUTH_COOKIE_NAME = 'retire_plan_auth_v2';
const LEGACY_COOKIE_NAME = 'retire_plan_auth_v1';
const LOCKOUT_COOKIE_NAME = 'retire_plan_pin_lock_v1';

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5분 잠금

function getPinConfig(): { validPin: string | null; signingSecret: string } {
  const envPin = process.env.APP_PIN_CODE?.trim();
  const isProd = process.env.NODE_ENV === 'production';

  // 프로덕션 배포 환경에서는 하드코딩 기본 PIN 사용 차단 (환경변수 필수)
  const validPin = envPin || (isProd ? null : '790602');
  const signingSecret =
    process.env.AUTH_SESSION_SECRET?.trim() ||
    process.env.CRON_SECRET?.trim() ||
    `retire-plan-fallback-secret:${validPin || 'unset'}`;

  return { validPin, signingSecret };
}

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createAuthToken(validPin: string, signingSecret: string): string {
  return crypto
    .createHmac('sha256', signingSecret)
    .update(`retire-plan-session-v2:${validPin}`)
    .digest('hex');
}

function signLockState(
  fails: number,
  lockedUntil: number,
  signingSecret: string
): string {
  const payload = `${fails}.${lockedUntil}`;
  const sig = crypto
    .createHmac('sha256', signingSecret)
    .update(`retire-plan-lock:${payload}`)
    .digest('hex')
    .slice(0, 24);
  return `${payload}.${sig}`;
}

function parseLockState(
  raw: string | undefined,
  signingSecret: string
): { fails: number; lockedUntil: number } {
  if (!raw) return { fails: 0, lockedUntil: 0 };
  const parts = raw.split('.');
  if (parts.length !== 3) return { fails: 0, lockedUntil: 0 };

  const fails = Number(parts[0]);
  const lockedUntil = Number(parts[1]);
  const sig = parts[2];

  if (!Number.isFinite(fails) || !Number.isFinite(lockedUntil)) {
    return { fails: 0, lockedUntil: 0 };
  }

  const expectedSig = crypto
    .createHmac('sha256', signingSecret)
    .update(`retire-plan-lock:${fails}.${lockedUntil}`)
    .digest('hex')
    .slice(0, 24);

  if (!timingSafeCompare(sig, expectedSig)) {
    return { fails: 0, lockedUntil: 0 };
  }

  return { fails, lockedUntil };
}

export async function isAuthenticated(): Promise<boolean> {
  const { validPin, signingSecret } = getPinConfig();
  if (!validPin) return false;

  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  if (!token) return false;

  const expectedToken = createAuthToken(validPin, signingSecret);
  return timingSafeCompare(token, expectedToken);
}

export async function verifyPinAction(
  inputPin: string,
  rememberDevice: boolean
) {
  const { validPin, signingSecret } = getPinConfig();

  if (!validPin) {
    return {
      success: false,
      message:
        '서버에 APP_PIN_CODE 환경변수가 설정되지 않았습니다. Vercel 설정을 확인해 주세요.',
    };
  }

  const cookieStore = await cookies();
  const now = Date.now();
  const lockState = parseLockState(
    cookieStore.get(LOCKOUT_COOKIE_NAME)?.value,
    signingSecret
  );

  // 5회 실패 잠금 시간 확인
  if (lockState.lockedUntil > now) {
    const remainMin = Math.ceil((lockState.lockedUntil - now) / 60000);
    return {
      success: false,
      message: `PIN 입력 ${MAX_FAILED_ATTEMPTS}회 실패로 일시 잠금되었습니다. 약 ${remainMin}분 후 다시 시도해 주세요.`,
    };
  }

  const cleanInput = String(inputPin || '').trim();
  const isMatched = timingSafeCompare(cleanInput, validPin);

  if (isMatched) {
    const token = createAuthToken(validPin, signingSecret);

    cookieStore.set(AUTH_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      sameSite: 'lax',
      ...(rememberDevice ? { maxAge: 60 * 60 * 24 * 365 } : {}),
    });

    cookieStore.delete(LEGACY_COOKIE_NAME);
    cookieStore.delete(LOCKOUT_COOKIE_NAME);
    return { success: true };
  }

  // 실패 시 무차별 대입 지연(400ms) 및 실패 횟수 기록
  await new Promise((resolve) => setTimeout(resolve, 400));

  const baseFails = lockState.lockedUntil > 0 ? 0 : lockState.fails;
  const nextFails = baseFails + 1;
  const isNowLocked = nextFails >= MAX_FAILED_ATTEMPTS;
  const nextLockedUntil = isNowLocked ? now + LOCKOUT_DURATION_MS : 0;

  cookieStore.set(
    LOCKOUT_COOKIE_NAME,
    signLockState(nextFails, nextLockedUntil, signingSecret),
    {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      sameSite: 'lax',
      maxAge: 60 * 15,
    }
  );

  if (isNowLocked) {
    return {
      success: false,
      message: `PIN 입력 ${MAX_FAILED_ATTEMPTS}회 연속 실패로 5분간 잠금되었습니다.`,
    };
  }

  const leftAttempts = MAX_FAILED_ATTEMPTS - nextFails;
  return {
    success: false,
    message: `PIN 번호 6자리가 일치하지 않습니다. (남은 시도 ${leftAttempts}회)`,
  };
}

export async function lockScreenAction() {
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE_NAME);
  cookieStore.delete(LEGACY_COOKIE_NAME);
}
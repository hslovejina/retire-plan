import { NextResponse } from 'next/server';
import { runPolicyDetection } from '@/lib/policyDetector';
import { captureCurrentAssetSnapshot } from '@/lib/snapshotUtils';

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get('authorization');

  if (!cronSecret) {
    return NextResponse.json(
      { error: 'CRON_SECRET 환경변수가 설정되지 않았습니다.' },
      { status: 500 }
    );
  }

  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const [policyResult, snapshotResult] = await Promise.all([
    runPolicyDetection(),
    captureCurrentAssetSnapshot({ source: 'cron' })
      .then((data) => ({ success: true, ...data }))
      .catch(() => ({
        success: false,
        message: '월별 스냅샷 자동 저장 실패',
      })),
  ]);

  return NextResponse.json({
    ...policyResult,
    snapshot: snapshotResult,
  });
}
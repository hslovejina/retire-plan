'use server';

import { revalidatePath } from 'next/cache';
import { sql } from '@/lib/db';
import { isAuthenticated } from '@/app/actions/auth';
import { captureCurrentAssetSnapshot } from '@/lib/snapshotUtils';

const UNAUTH_MSG =
  '보안 인증이 필요합니다. 화면을 새로고침해 PIN을 다시 입력해 주세요.';

export async function captureAssetSnapshotAction(note?: string) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  try {
    const saved = await captureCurrentAssetSnapshot({
      note,
      source: 'manual',
    });
    revalidatePath('/');
    return {
      success: true,
      message: `${saved.snapshotYm} 순자산 스냅샷(총 ${saved.grandTotal.toLocaleString()}원)이 DB에 저장되었습니다.`,
    };
  } catch {
    return {
      success: false,
      message:
        '스냅샷 저장 중 오류가 발생했습니다. asset_snapshots 테이블 생성 여부를 확인해 주세요.',
    };
  }
}

export async function deleteAssetSnapshotAction(snapshotId: number) {
  if (!(await isAuthenticated())) {
    return { success: false, message: UNAUTH_MSG };
  }

  await sql`
    DELETE FROM asset_snapshots
    WHERE id = ${snapshotId}
  `;
  revalidatePath('/');
  return {
    success: true,
    message: '선택한 월별 자산 스냅샷 기록을 삭제했습니다.',
  };
}
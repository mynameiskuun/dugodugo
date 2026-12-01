/**
 * SHARE-02 "URL과 이미지가 함께 오면 둘 다 하나의 아이템", SHOT-05 이미지만 공유 → 스크린샷 아이템,
 * PRD 12장 "이미지 11장 이상 공유 → 앞 10장만 저장, '10장까지 저장돼요' 안내".
 * 보관함(share inbox)에서 이미지를 꺼내 아이템에 붙이고 보관분을 지운다. 의존성을 주입받아 테스트한다.
 */
import type { AddShotsResult } from '@/features/shots/shot-writer';

import type { ShareInbox } from './share-inbox-types';

export type ShareNote = 'shot_limit' | 'shot_failed';

export const SHARE_NOTE_TEXT: Record<ShareNote, string> = {
  shot_limit: '10장까지 저장돼요',
  shot_failed: '열지 못한 이미지가 있어요',
};

export function parseShareNote(v: string | string[] | undefined): ShareNote | null {
  const s = Array.isArray(v) ? v[0] : v;
  return s === 'shot_limit' || s === 'shot_failed' ? s : null;
}

/** 붙인 결과 → S-INPUT 안내 (10장 초과가 우선) */
export function noteFor(result: { skipped: number; failed: number }): ShareNote | null {
  if (result.skipped > 0) return 'shot_limit';
  if (result.failed > 0) return 'shot_failed';
  return null;
}

/**
 * 보관함의 이미지를 아이템에 붙인다. 보관분이 없으면(이미 처리됨·다른 기기) 아무것도 안 하고 null.
 * skipped = 보관함이 버린 몫(10장 초과로 공유된 장) + 아이템 10장 제한으로 못 붙인 몫
 */
export async function attachSharedImages(
  deps: { inbox: ShareInbox; addShots: (files: readonly Blob[]) => Promise<AddShotsResult> },
  filesId: string,
): Promise<AddShotsResult | null> {
  const shared = await deps.inbox.take(filesId);
  if (!shared) return null;
  const result = await deps.addShots(shared.files);
  await deps.inbox.remove(filesId).catch(() => {});
  return {
    ...result,
    skipped: result.skipped + Math.max(0, shared.total - shared.files.length),
    failed: result.failed + shared.rejected,
  };
}

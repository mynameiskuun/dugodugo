/**
 * PREVIEW-01: og 값이 없는 개방형 아이템을 순서대로 서버에 물어 og 이미지·제목 제안을 채운다.
 * 결과는 오프라인 대기열 update로 저장한다 → 아직 업로드 전인 새 아이템이면 생성 요청에 합쳐진다 (SHARE-07).
 * 공유 직후 S-INPUT이 열려 있으면, 도착한 제목 제안이 제목 칸에 채워진다.
 * 루프 자체는 backfill.ts(runBackfill, 단위 테스트).
 */
import { useEffect, useMemo } from 'react';

import { updateItem } from '@/features/items/items-api';
import type { Item } from '@/features/items/types';
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';
import { supabase } from '@/lib/supabase/client';

import { runBackfill } from './backfill';
import { requestOpenMetadata } from './metadata-api';
import { parseAttempts, pickMetadataTargets } from './open-metadata';

export const ATTEMPTS_KEY = 'moa.ogAttempts';
/** 같은 아이템을 동시에 두 번 묻지 않는다 (목록이 바뀌어 효과가 다시 돌 때) */
const inFlight = new Set<string>();

export function useOpenMetadataBackfill(userId: string | undefined, items: readonly Item[], ready: boolean) {
  // ready = 서버 목록을 받은 뒤 (그 전에는 og 값이 있는지 모른다)
  const targets = useMemo(
    () => (userId && ready ? pickMetadataTargets(items, parseAttempts(kvGetSync(ATTEMPTS_KEY)), new Date()) : []),
    [userId, ready, items],
  );
  const key = targets.map((t) => t.id).join(',');

  useEffect(() => {
    if (!userId || targets.length === 0) return;
    let cancelled = false;
    void runBackfill(targets, {
      request: (url) => requestOpenMetadata(supabase, url),
      save: (id, patch) => updateItem(userId, id, patch),
      readAttempts: () => kvGetSync(ATTEMPTS_KEY),
      writeAttempts: (raw) => kvSetSync(ATTEMPTS_KEY, raw),
      now: () => new Date(),
      isCancelled: () => cancelled,
      inFlight,
      onError: (e) => {
        if (__DEV__) console.warn('[preview] og 값 채우기 실패', e);
      },
    });
    return () => {
      cancelled = true;
    };
    // 대상 id 목록·사용자가 같으면 다시 돌지 않는다 (대기열 반영으로 items 배열이 자주 바뀜)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, key]);
}

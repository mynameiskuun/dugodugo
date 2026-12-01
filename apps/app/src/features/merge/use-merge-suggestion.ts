/**
 * CLIP-03 보관함 병합 제안: 대상 쌍 찾기 + [하나로 합치기] + [아니요].
 * [아니요]는 기기(사용자별)에 먼저 기록해 바로 숨기고, 서버(dismissed_merges)에도 남긴다 — 오프라인이면 다음에 보낸다.
 * 동기화 계획은 merge-candidates.ts planDismissSync (서버에 있거나 사라진 아이템의 기록은 기기에서 지움).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';

import type { Item } from '@/features/items/types';
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';
import type { DisplayShot } from '@/lib/offline-queue/queue';
import { useOfflineQueue } from '@/lib/offline-queue/sync';
import { supabase } from '@/lib/supabase/client';

import { dismissMerge, fetchDismissedMerges, mergeItems } from './merge-api';
import { findMergeCandidate, mergeErrorMessage, pairKey, planDismissSync, type MergePair } from './merge-candidates';

const localKey = (userId: string) => `moa.dismissedMerges.${userId}`;

export function readLocalDismissed(userId: string | undefined): string[] {
  if (!userId) return [];
  try {
    const v: unknown = JSON.parse(kvGetSync(localKey(userId)) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeLocalDismissed(userId: string, keys: readonly string[]) {
  kvSetSync(localKey(userId), keys.length ? JSON.stringify(keys.slice(-200)) : null);
}

export function useMergeSuggestion(userId: string | undefined, items: readonly Item[], shots: readonly DisplayShot[], ready: boolean) {
  const qc = useQueryClient();
  const server = useQuery({
    queryKey: ['dismissed-merges', userId],
    enabled: !!userId && ready,
    queryFn: () => fetchDismissedMerges(supabase),
  });
  // 사용자가 바뀌면 그 사용자의 기록을 다시 읽는다 (계정 전환)
  const [local, setLocal] = useState<{ userId: string | undefined; keys: string[] }>(() => ({ userId, keys: readLocalDismissed(userId) }));
  const localKeys = local.userId === userId ? local.keys : readLocalDismissed(userId);

  const ops = useOfflineQueue((s) => s.ops);
  const pendingItemIds = useMemo(() => new Set(ops.filter((o) => o.userId === userId).map((o) => o.id)), [ops, userId]);
  const dismissed = useMemo(() => new Set([...(server.data ?? []), ...localKeys]), [server.data, localKeys]);

  // 서버 기록을 받은 뒤에만 제안한다 (이미 [아니요]한 쌍을 잠깐 보여 주지 않게)
  const pair = useMemo<MergePair | null>(
    () => (userId && ready && server.isFetched ? findMergeCandidate({ items, shots, dismissed, pendingItemIds }) : null),
    [userId, ready, server.isFetched, items, shots, dismissed, pendingItemIds],
  );

  // 기기에만 있는 기록을 서버로 보내고, 필요 없어진 기록은 지운다 (서버 목록·아이템 목록이 준비된 뒤 한 번씩)
  const liveIds = useMemo(() => new Set(items.map((i) => i.id)), [items]);
  const serverKeys = server.data;
  useEffect(() => {
    if (!userId || !serverKeys || !ready) return;
    const current = readLocalDismissed(userId);
    const { toSend, keep } = planDismissSync(current, serverKeys, liveIds);
    if (keep.length !== current.length) writeLocalDismissed(userId, keep);
    for (const k of toSend) {
      const [linkId, shotId] = k.split('|');
      void dismissMerge(supabase, userId, linkId, shotId).catch(() => {});
    }
    // 아이템 목록이 바뀔 때마다 다시 보내지 않도록 서버 목록이 바뀔 때만
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, serverKeys, ready]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function merge() {
    if (!pair || !userId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await mergeItems(supabase, userId, pair.link.id, pair.shot.id);
      await Promise.all([qc.invalidateQueries({ queryKey: ['items', userId] }), qc.invalidateQueries({ queryKey: ['shots', userId] })]);
    } catch (e) {
      setError(mergeErrorMessage(e instanceof Error ? e.message : undefined));
    } finally {
      setBusy(false);
    }
  }

  function dismiss() {
    if (!pair || !userId) return;
    const key = pairKey(pair.link.id, pair.shot.id);
    const next = [...readLocalDismissed(userId).filter((k) => k !== key), key];
    writeLocalDismissed(userId, next);
    setLocal({ userId, keys: next });
    setError(null);
    void dismissMerge(supabase, userId, pair.link.id, pair.shot.id)
      .then(() => qc.invalidateQueries({ queryKey: ['dismissed-merges', userId] }))
      .catch(() => {});
  }

  return { pair, merge, dismiss, busy, error };
}

/**
 * RESURF-01 홈 "다시 볼 때가 됐어요": 미완료, pending 아님, last_viewed_at이 21일 이상 전. 최대 3개, 오래 안 본 순.
 *           카테고리 "전체"·상태 "전체"일 때만 표시.
 * RESURF-02 상세를 열면 last_viewed_at 갱신 → 다시 보기 목록에서 빠진다.
 * (RESURF-03 다가오는 알림은 알림 기능과 함께 M8 — 2026-12-01 결정)
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { QueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

import type { Database } from '@/lib/supabase/database.types';

import type { StatusFilter } from './item-filters';
import type { Item } from './types';

export const RESURF_DAYS = 21;
export const RESURF_MAX = 3;
const DAY_MS = 86_400_000;

type Resurfaceable = Pick<Item, 'id' | 'is_done' | 'status'> & { last_viewed_at?: string | null };

/** 안 본 지 며칠 (내림) */
export function daysUnseen(lastViewedAt: string, now: Date): number {
  return Math.floor((now.getTime() - new Date(lastViewedAt).getTime()) / DAY_MS);
}

/** 다시 볼 항목. last_viewed_at이 없는 항목(기기에만 있는 새 항목)은 방금 본 것으로 친다 */
export function resurfaceItems<T extends Resurfaceable>(items: readonly T[], now: Date): T[] {
  return items
    .filter((i) => !i.is_done && i.status === 'ready' && !!i.last_viewed_at && daysUnseen(i.last_viewed_at, now) >= RESURF_DAYS)
    .sort((a, b) => a.last_viewed_at!.localeCompare(b.last_viewed_at!) || a.id.localeCompare(b.id))
    .slice(0, RESURF_MAX);
}

/** 카테고리 "전체"·상태 "전체"일 때만 */
export function showResurface(category: string, status: StatusFilter): boolean {
  return category === 'all' && status === 'all';
}

/**
 * RESURF-02 본 시각 기록: 화면 목록(React Query 캐시)에서 먼저 바꿔 바로 빠지게 하고 서버에 보낸다.
 * 실패(오프라인 등)는 버린다 — 조회 기록은 대기열에 쌓지 않는다("업로드 대기"에 보이지 않게). 다음 목록 갱신 때 서버 값으로 돌아온다.
 * 반환: 서버에 실제로 기록됐는지 (오프라인·남의 항목(RLS로 0행)·없는 항목이면 false)
 *
 * 경합: 진행 중인 목록 읽기(상세가 열리며 시작된 것, 업로드 직후의 다시 읽기 등)가 갱신 전 값을 가져와 캐시를 되돌릴 수 있다.
 * → 먼저 취소하고(캐시는 이전 값 유지), 저장이 끝나면 목록을 다시 읽게 한다(취소한 읽기의 내용도 함께 회복).
 */
export async function markItemViewed(client: SupabaseClient<Database>, qc: QueryClient, userId: string, id: string, now: Date): Promise<boolean> {
  const at = now.toISOString();
  const key = ['items', userId];
  await qc.cancelQueries({ queryKey: key });
  qc.setQueryData<Item[]>(key, (rows) => rows?.map((r) => (r.id === id ? { ...r, last_viewed_at: at } : r)));
  try {
    const { data, error } = await client.from('items').update({ last_viewed_at: at }).eq('id', id).select('id');
    return !error && (data?.length ?? 0) > 0;
  } catch {
    return false;
  } finally {
    // 취소한 읽기를 다시 — 저장이 끝난 뒤라 새 본 시각과 그 사이 서버 변경(업로드된 항목 등)을 함께 받는다
    void qc.invalidateQueries({ queryKey: key });
  }
}

/** 상세 화면: 항목이 화면에 뜨면 한 번 기록 (항목이 바뀌면 다시) */
export function useMarkViewedOnOpen(userId: string | undefined, id: string | undefined, loaded: boolean, mark: (userId: string, id: string) => unknown) {
  const markRef = useRef(mark);
  useEffect(() => {
    markRef.current = mark;
  });
  useEffect(() => {
    if (userId && id && loaded) void markRef.current(userId, id);
  }, [userId, id, loaded]);
}

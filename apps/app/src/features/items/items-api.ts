/**
 * 아이템 읽기·쓰기. 읽기 = 서버 목록 + 대기열 반영(SHARE-07), 쓰기 = 대기열에 먼저 쓰고 자동 업로드.
 * 권한은 서버 RLS(items_own)가 강제한다.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useEffect, useMemo } from 'react';

import { deletingIdsOf, findSavedByUrl, pickDuplicate } from '@/features/share/duplicate';
import { cleanupShotBlobs, dropOcrJobsOf } from '@/features/shots/shots-api';
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';
import { applyOps } from '@/lib/offline-queue/queue';
import { addOp, startSync, useOfflineQueue } from '@/lib/offline-queue/sync';
import { supabase } from '@/lib/supabase/client';

import { categoriesCacheKey, parseCachedCategories } from './category-cache';
import { sendOp } from './item-remote';
import { toggleDone } from './item-rules';
import { ITEM_COLUMNS, type Category, type Item, type ItemCreate, type ItemPatch, type LinkPatch, type MetaPatch } from './types';

const itemsKey = (userId: string | undefined) => ['items', userId] as const;
const categoriesKey = (userId: string | undefined) => ['categories', userId] as const;

/** 로그인 동안 대기열 업로드를 돌리고, 업로드되면 서버 목록을 다시 읽는다 */
export function useItemSync(userId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!userId) return;
    return startSync({
      userId,
      send: (op) => sendOp(supabase, op),
      // 다시 읽기가 끝날 때까지 반영된 작업을 화면에 유지한다 (깜빡임 방지)
      onSynced: async () => {
        await Promise.all([qc.invalidateQueries({ queryKey: itemsKey(userId) }), qc.invalidateQueries({ queryKey: ['shots', userId] })]);
        void cleanupShotBlobs(); // 업로드가 끝난 장의 기기 이미지 정리 (OCR 대기 중이면 남긴다)
      },
    });
  }, [userId, qc]);
}

function useServerItems(userId: string | undefined) {
  return useQuery({
    queryKey: itemsKey(userId),
    enabled: !!userId,
    queryFn: async (): Promise<Item[]> => {
      const { data, error } = await supabase.from('items').select(ITEM_COLUMNS).order('created_at', { ascending: false });
      if (error) throw error;
      return data as Item[];
    },
  });
}

/** 화면에 보일 목록: 서버 목록 위에 업로드 전 변경을 반영 */
export function useItems(userId: string | undefined) {
  const server = useServerItems(userId);
  const ops = useOfflineQueue((s) => s.ops);
  const confirmed = useOfflineQueue((s) => s.confirmed);
  const items = useMemo(
    () => (userId ? applyOps(server.data ?? [], [...confirmed, ...ops], userId) : []),
    [server.data, confirmed, ops, userId],
  );
  return {
    items,
    isLoading: server.isLoading && !items.length,
    /** 서버 목록 조회가 한 번 끝났는지(성공·실패 모두). 게이트(ITEM-03)·배지(ITEM-05) 판정 시점 */
    fetched: server.isFetched,
    error: server.error,
    refetch: server.refetch,
  };
}

export function useItem(userId: string | undefined, id: string | undefined) {
  const { items, isLoading } = useItems(userId);
  return { item: items.find((i) => i.id === id), isLoading };
}

export function useCategories(userId: string | undefined) {
  return useQuery({
    queryKey: categoriesKey(userId),
    enabled: !!userId,
    staleTime: 5 * 60_000,
    initialData: () => (userId ? parseCachedCategories(kvGetSync(categoriesCacheKey(userId))) : undefined),
    initialDataUpdatedAt: 0,
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase.from('categories').select('id, name, sort_order').order('sort_order');
      if (error) throw error;
      kvSetSync(categoriesCacheKey(userId!), JSON.stringify(data));
      return data;
    },
  });
}

const now = () => new Date().toISOString();

/** 새 아이템 (클라이언트 UUID → 재전송해도 중복 없음). 생성된 id를 돌려준다 */
export async function createItem(userId: string, data: Omit<ItemCreate, 'id'>): Promise<string> {
  const id = randomUUID();
  await addOp({ opId: randomUUID(), kind: 'create', id, userId, at: now(), data: { id, ...data } });
  return id;
}

export function updateItem(userId: string, id: string, data: ItemPatch & MetaPatch & LinkPatch) {
  return addOp({ opId: randomUUID(), kind: 'update', id, userId, at: now(), data });
}

export async function deleteItem(userId: string, id: string) {
  dropOcrJobsOf(id); // 지울 아이템의 장을 OCR할 필요 없다
  await addOp({ opId: randomUUID(), kind: 'delete', id, userId, at: now() });
  void cleanupShotBlobs();
}

/** SHARE-09: 같은 정규화 URL의 내 기존 항목 id (서버 + 업로드 대기 작업). 오프라인이면 기기 목록만 본다 */
export async function findExistingItem(userId: string, url: string, localItems: readonly Item[]): Promise<string | null> {
  const deletingIds = deletingIdsOf(useOfflineQueue.getState().ops, userId);
  const serverRows = await findSavedByUrl(supabase, url);
  return pickDuplicate({ url, serverRows, localItems, deletingIds });
}

/** RECORD-01 */
export function toggleItemDone(userId: string, item: Pick<Item, 'id' | 'is_done'>) {
  return updateItem(userId, item.id, toggleDone(item, new Date()));
}

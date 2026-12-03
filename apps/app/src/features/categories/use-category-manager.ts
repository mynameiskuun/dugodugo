/**
 * CAT-02 카테고리 관리 화면 상태: 서버에 바로 반영(온라인 전용)하고, 끝나면 카테고리·아이템 목록을 다시 읽는다
 * (삭제하면 그 카테고리의 아이템이 미분류가 되므로 아이템 목록도).
 * 실행 부분(useCategoryActions)은 API를 주입받아 테스트한다 — 서버 동작 자체는 실제 Supabase 통합 테스트가 맡는다.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';

import type { Category } from '@/features/items/types';
import { useCategories, useItems } from '@/features/items/items-api';
import { supabase } from '@/lib/supabase/client';

import { addCategory, CategoryActionError, deleteCategory, renameCategory, reorderCategories } from './categories-api';
import { moveCategory, type CategoryError } from './category-rules';

export type CategoryApi = {
  add: (userId: string, name: string) => Promise<unknown>;
  rename: (id: string, name: string) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
  reorder: (ids: readonly string[]) => Promise<unknown>;
};

const liveApi: CategoryApi = {
  add: (userId, name) => addCategory(supabase, userId, name),
  rename: (id, name) => renameCategory(supabase, id, name),
  remove: (id) => deleteCategory(supabase, id),
  reorder: (ids) => reorderCategories(supabase, ids),
};

export function useCategoryActions(userId: string | undefined, categories: readonly Category[], api: CategoryApi = liveApi) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<CategoryError | null>(null);
  // 다시 그려지기 전에 두 번 눌러도 요청은 한 번만 (렌더 시점의 busy만으로는 못 막는다)
  const running = useRef(false);

  /** 성공하면 true. 실패 이유는 error로 보여 준다 */
  async function run(task: () => Promise<unknown>, refreshItems = false): Promise<boolean> {
    if (!userId || running.current) return false;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await task();
      return true;
    } catch (e) {
      setError(e instanceof CategoryActionError ? e.reason : 'failed');
      return false;
    } finally {
      // 실패해도 다시 읽는다 — 다른 기기에서 바뀐 목록(changed)을 바로 보여 주게
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['categories', userId] }),
        refreshItems ? qc.invalidateQueries({ queryKey: ['items', userId] }) : null,
      ]);
      running.current = false;
      setBusy(false);
    }
  }

  return {
    busy,
    error,
    onAdd: (name: string) => run(() => api.add(userId!, name)),
    onRename: (id: string, name: string) => run(() => api.rename(id, name)),
    onDelete: (id: string) => void run(() => api.remove(id), true),
    /** 화면 낭독기의 "위로/아래로 이동" — 한 칸 */
    onMove: (id: string, dir: -1 | 1) => {
      const ids = moveCategory(categories, id, dir);
      if (ids) void run(() => api.reorder(ids));
    },
    /** 드래그로 놓은 순서 전체. 끝나면(목록을 다시 읽은 뒤) 성공 여부 */
    onReorder: (ids: readonly string[]) => run(() => api.reorder(ids)),
  };
}

export function useCategoryManager(userId: string | undefined) {
  const { data: categories = [] } = useCategories(userId);
  const { items } = useItems(userId);
  const actions = useCategoryActions(userId, categories);

  const itemCounts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) if (i.category_id) m.set(i.category_id, (m.get(i.category_id) ?? 0) + 1);
    return m;
  }, [items]);

  return { categories, itemCounts, ...actions };
}

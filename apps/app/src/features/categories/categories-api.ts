/**
 * CAT-02 카테고리 추가·이름 변경·순서 변경·삭제 — 온라인에서만 (서버 결과를 바로 확인해야 하는 관리 작업).
 * 권한은 서버 RLS(categories_own)가, 30개·이름 규칙은 서버 트리거·제약이 강제한다.
 * 클라이언트를 주입받아 실제 로컬 Supabase로 통합 테스트한다 (__integration__/categories.int.test.ts).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import { categoryErrorOf, type CategoryError } from './category-rules';

type Client = SupabaseClient<Database>;

export class CategoryActionError extends Error {
  constructor(readonly reason: CategoryError) {
    super(reason);
    this.name = 'CategoryActionError';
  }
}

function check(error: { code?: string; message?: string } | null) {
  if (error) throw new CategoryActionError(categoryErrorOf(error));
}

/** 추가 — 순서는 서버가 맨 뒤로 정한다 */
export async function addCategory(client: Client, userId: string, name: string): Promise<string> {
  // sort_order는 비워 보낸다 — 서버 트리거(categories_before_insert)가 맨 뒤 번호를 채운다. 생성 타입은 not null이라 필수로 보여 캐스트
  const row = { user_id: userId, name } as Database['public']['Tables']['categories']['Insert'];
  const { data, error } = await client.from('categories').insert(row).select('id').single();
  check(error);
  return (data as { id: string }).id;
}

export async function renameCategory(client: Client, id: string, name: string): Promise<void> {
  const { data, error } = await client.from('categories').update({ name }).eq('id', id).select('id');
  check(error);
  if (!data?.length) throw new CategoryActionError('changed'); // 그 사이 다른 기기에서 지움 (또는 남의 것 — RLS로 0행)
}

/** 삭제 — 이 카테고리의 아이템은 서버 FK가 미분류(category_id null)로 바꾼다 */
export async function deleteCategory(client: Client, id: string): Promise<void> {
  const { error } = await client.from('categories').delete().eq('id', id);
  check(error);
}

/** 순서 변경 — 내 카테고리 전체 id를 원하는 순서로 */
export async function reorderCategories(client: Client, ids: readonly string[]): Promise<void> {
  const { error } = await client.rpc('reorder_categories', { ids: [...ids] });
  check(error);
}

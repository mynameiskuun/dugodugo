/**
 * SHARE-09 이미 저장한 URL 재공유 확인. 정규화 URL이 같은 내 아이템을 찾는다.
 * 중복은 안내일 뿐 차단이 아니다 — [그래도 저장]이면 별도 아이템을 만든다 (PRD 8장: (user_id, url) unique 아님).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Item } from '@/features/items/types';
import type { QueueOp } from '@/lib/offline-queue/queue';
import type { Database } from '@/lib/supabase/database.types';

type Client = SupabaseClient<Database>;
export type SavedRow = Pick<Item, 'id' | 'created_at'>;

/** 서버에서 같은 URL의 내 아이템 (최근 저장순). RLS가 내 것만 돌려준다. 연결이 안 되면 null */
export async function findSavedByUrl(client: Client, url: string): Promise<SavedRow[] | null> {
  const { data, error } = await client
    .from('items')
    .select('id, created_at')
    .eq('url', url)
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) return null;
  return data;
}

/** 이 사용자의 업로드 대기 작업 중 삭제 대상 id (수정·생성 대기 항목은 중복 후보로 남는다) */
export function deletingIdsOf(ops: readonly QueueOp[], userId: string): Set<string> {
  return new Set(ops.filter((o) => o.userId === userId && o.kind === 'delete').map((o) => o.id));
}

type Local = Pick<Item, 'id' | 'url' | 'created_at'>;

/**
 * 서버 조회 결과 + 기기 목록(서버 캐시 + 업로드 대기 작업 반영)을 합쳐 가장 최근 항목을 고른다.
 * - 기기에서 삭제 대기 중인 항목은 제외한다.
 * - 서버 조회가 실패(오프라인)하면 기기 목록만으로 판단한다.
 */
export function pickDuplicate({
  url,
  serverRows,
  localItems,
  deletingIds,
}: {
  url: string;
  serverRows: readonly SavedRow[] | null;
  localItems: readonly Local[];
  deletingIds: ReadonlySet<string>;
}): string | null {
  const candidates = [...(serverRows ?? []), ...localItems.filter((i) => i.url === url)].filter((r) => !deletingIds.has(r.id));
  candidates.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
  return candidates[0]?.id ?? null;
}

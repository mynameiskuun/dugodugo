/**
 * M6 검색 요청 — 서버 RPC `search` (온라인 전용). 클라이언트를 주입받아 실제 로컬 Supabase로 통합 테스트한다.
 * (앱 클라이언트를 import하지 않는다 — 화면용 훅은 search-api.ts)
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import { SEARCH_PAGE_SIZE, type SearchFilters, type SearchRow } from './search-rules';

export async function searchPage(client: SupabaseClient<Database>, q: string, f: SearchFilters, offset: number): Promise<SearchRow[]> {
  const { data, error } = await client.rpc('search', {
    q,
    category_id: f.categoryId ?? undefined,
    has_reminder: f.hasReminder,
    done_only: f.doneOnly,
    limit: SEARCH_PAGE_SIZE,
    offset,
  });
  if (error) throw error;
  return (data ?? []) as SearchRow[];
}

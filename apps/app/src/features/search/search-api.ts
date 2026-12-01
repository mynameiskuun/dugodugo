/** M6 검색 화면 훅 — 다음 쪽은 offset으로 이어 받는다 (무한 스크롤) */
import { useInfiniteQuery } from '@tanstack/react-query';

import { supabase } from '@/lib/supabase/client';

import { searchPage } from './search-request';
import { SEARCH_PAGE_SIZE, type SearchFilters } from './search-rules';

/** q가 null이면 요청하지 않는다 (SEARCH-01 1글자 이상) */
export function useSearch(userId: string | undefined, q: string | null, f: SearchFilters) {
  return useInfiniteQuery({
    queryKey: ['search', userId, q, f.categoryId, f.hasReminder, f.doneOnly],
    enabled: !!userId && q !== null,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => searchPage(supabase, q!, f, pageParam),
    getNextPageParam: (last, pages) => (last.length < SEARCH_PAGE_SIZE ? undefined : pages.length * SEARCH_PAGE_SIZE),
    retry: false,
    staleTime: 30_000,
  });
}

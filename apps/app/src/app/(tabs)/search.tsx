import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { pendingCount } from '@/features/items/item-filters';
import { useCategories, useItems } from '@/features/items/items-api';
import { SearchView, type SearchStatus } from '@/features/search/components/search-view';
import { useSearch } from '@/features/search/search-api';
import { NO_FILTERS, SEARCH_DEBOUNCE_MS, searchQueryOf, type SearchFilters, type SearchRow } from '@/features/search/search-rules';
import { useDebouncedValue } from '@/hooks/use-debounced-value';

/** S-SEARCH 통합 검색 (SEARCH-01~04). 서버 RPC로만 찾는다 — 오프라인이면 안내, 업로드 대기 중인 항목은 올라간 뒤 검색된다 */
export default function SearchScreen() {
  const userId = useSession((s) => s.session?.user.id);
  const { data: categories = [] } = useCategories(userId);
  const { items } = useItems(userId);
  const [input, setInput] = useState('');
  const [filters, setFilters] = useState<SearchFilters>(NO_FILTERS);
  const q = searchQueryOf(useDebouncedValue(input, SEARCH_DEBOUNCE_MS));
  const search = useSearch(userId, q, filters);
  const rows = useMemo(() => search.data?.pages.flat() ?? [], [search.data]);

  const status: SearchStatus = q === null ? 'idle' : search.isError ? 'error' : search.isPending ? 'loading' : 'done';

  function open(row: SearchRow) {
    if (row.kind === 'item') router.push({ pathname: '/items/[id]', params: { id: row.id } });
    else if (row.kind === 'note_item' && row.note_id) router.push({ pathname: '/notes/[id]/items/[itemId]', params: { id: row.note_id, itemId: row.id } });
    else if (row.note_id) router.push({ pathname: '/notes/[id]', params: { id: row.note_id } });
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.inner}>
        <ThemedText type="subtitle" style={styles.title}>
          검색
        </ThemedText>
        <SearchView
          query={input}
          onQuery={setInput}
          filters={filters}
          onFilters={setFilters}
          categories={categories}
          status={status}
          rows={rows}
          pendingCount={pendingCount(items)}
          onOpen={open}
          onEndReached={() => search.hasNextPage && !search.isFetchingNextPage && void search.fetchNextPage()}
          loadingMore={search.isFetchingNextPage}
          onRetry={() => void search.refetch()}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  title: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.two },
});

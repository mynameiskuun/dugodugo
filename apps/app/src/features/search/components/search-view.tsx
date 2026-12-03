import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, Spacing, WebFont } from '@/constants/theme';
import { Chip } from '@/features/items/components/chip';
import type { Category } from '@/features/items/types';
import { useTheme } from '@/hooks/use-theme';

import { filtersExcludeNotes, matchLabel, type SearchFilters, type SearchRow } from '../search-rules';

export type SearchStatus = 'idle' | 'loading' | 'error' | 'done';

export type SearchViewProps = {
  query: string;
  onQuery: (q: string) => void;
  filters: SearchFilters;
  onFilters: (f: SearchFilters) => void;
  categories: readonly Category[];
  status: SearchStatus;
  rows: readonly SearchRow[];
  /** 제목이 없어 검색되지 않는 항목 수 (ITEM-02·04 안내) */
  pendingCount: number;
  onOpen: (row: SearchRow) => void;
  onEndReached?: () => void;
  loadingMore?: boolean;
  onRetry: () => void;
};

/** S-SEARCH: 검색어 + 필터(SEARCH-03) + 결과(일치 필드 표시, SEARCH-02) */
export function SearchView(p: SearchViewProps) {
  const theme = useTheme();
  const { filters } = p;
  const set = (patch: Partial<SearchFilters>) => p.onFilters({ ...filters, ...patch });

  return (
    <View style={styles.wrap}>
      <TextInput
        value={p.query}
        onChangeText={p.onQuery}
        placeholder="제목·메모·카테고리·스크린샷 글자로 찾기"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="검색어"
        returnKeyType="search"
        autoCorrect={false}
        style={[styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }]}
      />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips}>
        {/* 2026-12-02: 알림 있음·완료만 칩은 뺐다. [전체] + 카테고리만 (web-mvp 2-14) */}
        <Chip label="전체" accessibilityLabel="카테고리 전체" selected={filters.categoryId === null} onPress={() => set({ categoryId: null })} />
        {p.categories.map((c) => (
          <Chip
            key={c.id}
            label={c.name}
            accessibilityLabel={`카테고리 ${c.name}`}
            selected={filters.categoryId === c.id}
            onPress={() => set({ categoryId: filters.categoryId === c.id ? null : c.id })}
          />
        ))}
      </ScrollView>
      {filtersExcludeNotes(filters) ? (
        <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
          필터를 켜면 내 항목에서만 찾아요 (공유 노트 제외)
        </ThemedText>
      ) : null}

      {p.status === 'idle' ? (
        <Empty text="찾을 말을 입력해 주세요" />
      ) : p.status === 'loading' ? (
        <ActivityIndicator style={styles.empty} accessibilityLabel="검색 중" />
      ) : p.status === 'error' ? (
        <View style={styles.empty}>
          <ThemedText themeColor="textSecondary">검색하지 못했어요. 연결을 확인해 주세요</ThemedText>
          <Pressable accessibilityRole="button" onPress={p.onRetry} style={styles.retry}>
            <ThemedText type="linkPrimary">다시 시도</ThemedText>
          </Pressable>
        </View>
      ) : (
        <FlatList
          style={styles.list}
          contentContainerStyle={styles.listContent}
          data={p.rows}
          keyExtractor={(r) => `${r.kind}:${r.id}`}
          onEndReached={p.onEndReached}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item: r }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${r.title}, ${matchLabel(r)}`}
              onPress={() => p.onOpen(r)}
              style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText numberOfLines={1}>{r.title}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                {matchLabel(r)}
              </ThemedText>
            </Pressable>
          )}
          ListEmptyComponent={<Empty text={`'${p.query.trim()}'에 맞는 항목이 없어요`} />}
          ListFooterComponent={
            <>
              {p.loadingMore ? <ActivityIndicator style={styles.more} /> : null}
              {p.pendingCount > 0 ? (
                <ThemedText type="small" themeColor="textSecondary" style={styles.hint}>
                  제목을 입력하지 않은 항목 {p.pendingCount}개는 검색되지 않아요
                </ThemedText>
              ) : null}
            </>
          }
        />
      )}
    </View>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <ThemedText themeColor="textSecondary">{text}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  input: { marginHorizontal: Spacing.four, marginTop: Spacing.three, minHeight: 48, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 16 },
  chipsScroll: { flexGrow: 0, flexShrink: 0, marginTop: Spacing.three },
  chips: { paddingHorizontal: Spacing.four, gap: Spacing.two },
  hint: { paddingHorizontal: Spacing.four, marginTop: Spacing.two },
  list: { flex: 1 },
  listContent: { padding: Spacing.four, gap: Spacing.two, paddingBottom: BottomTabInset + Spacing.four },
  row: { padding: Spacing.three, borderRadius: 12, gap: Spacing.one },
  empty: { alignItems: 'center', paddingTop: Spacing.six, gap: Spacing.two },
  retry: { minHeight: 44, justifyContent: 'center' },
  more: { marginVertical: Spacing.three },
});

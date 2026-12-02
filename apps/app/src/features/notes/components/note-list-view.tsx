import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Icon } from '@/components/icon';
import { BottomTabInset, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { activityText, NOTE_ERROR, type NoteError } from '../note-rules';
import type { NoteSummary } from '../notes-request';
import { Avatar } from './avatar';
import { NoteCreateForm } from './note-create-form';

export type NoteListViewProps = {
  notes: readonly NoteSummary[];
  loading: boolean;
  loadError: boolean;
  busy: boolean;
  error: NoteError | null;
  onCreate: (title: string) => Promise<boolean>;
  onOpen: (noteId: string) => void;
  onRetry: () => void;
};

/** S-NOTES: NOTE-01 노트 만들기([＋ 새 공유 노트]를 누르면 이름 칸) + NOTE-09 카드(이름·멤버 아바타·멤버 수·항목 수·마지막 활동) */
export function NoteListView(p: NoteListViewProps) {
  const theme = useTheme();
  const [creating, setCreating] = useState(false);

  async function create(title: string) {
    const ok = await p.onCreate(title);
    if (ok) setCreating(false);
    return ok;
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <ThemedText type="smallBold" accessibilityRole="header" style={styles.flex}>
          내 공유 노트 {p.notes.length ? p.notes.length : ''}
        </ThemedText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={creating ? '새 노트 만들기 닫기' : '새 공유 노트'}
          onPress={() => setCreating(!creating)}
          style={styles.headButton}>
          <Icon name={creating ? 'x' : 'plus'} size={18} color={theme.link} />
          <ThemedText type="linkPrimary">{creating ? '닫기' : '새 공유 노트'}</ThemedText>
        </Pressable>
      </View>
      {creating ? (
        <View style={styles.createRow}>
          <NoteCreateForm busy={p.busy} error={p.error} onCreate={create} autoFocus />
        </View>
      ) : p.error ? (
        <ThemedText accessibilityRole="alert" style={styles.error}>
          {NOTE_ERROR[p.error]}
        </ThemedText>
      ) : null}

      {p.loading ? (
        <ActivityIndicator style={styles.empty} />
      ) : (
        <FlatList
          style={styles.list}
          contentContainerStyle={styles.listContent}
          data={p.notes}
          keyExtractor={(n) => n.id}
          renderItem={({ item: n }) => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${n.title}, 멤버 ${n.member_count}명, 항목 ${n.item_count}개`}
              onPress={() => p.onOpen(n.id)}
              style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
              <View style={styles.cardTop}>
                <ThemedText type="smallBold" numberOfLines={1} style={styles.flex}>
                  {n.title}
                </ThemedText>
                {n.my_role === 'owner' ? (
                  <ThemedText type="small" themeColor="textSecondary">
                    소유자
                  </ThemedText>
                ) : null}
              </View>
              <View style={styles.cardRow}>
                <View style={styles.avatars}>
                  {n.members.map((m, i) => (
                    <View key={m.user_id} style={i ? styles.overlap : undefined}>
                      <Avatar name={m.display_name} color={m.avatar_color} size={24} />
                    </View>
                  ))}
                </View>
                <ThemedText type="small" themeColor="textSecondary">
                  멤버 {n.member_count}명 · 항목 {n.item_count}개
                </ThemedText>
              </View>
              {n.last_activity ? (
                <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                  {activityText(n.last_activity)}
                </ThemedText>
              ) : null}
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              {p.loadError ? (
                <>
                  <ThemedText themeColor="textSecondary">노트를 불러오지 못했어요</ThemedText>
                  <Pressable accessibilityRole="button" onPress={p.onRetry} style={styles.retry}>
                    <ThemedText type="linkPrimary">다시 시도</ThemedText>
                  </Pressable>
                </>
              ) : (
                <>
                  <ThemedText themeColor="textSecondary">함께 고를 노트를 만들고 친구를 초대해 보세요</ThemedText>
                  {!creating ? (
                    <Pressable accessibilityRole="button" onPress={() => setCreating(true)} style={styles.cta}>
                      <Icon name="plus" size={20} color="#fff" />
                      <ThemedText style={styles.primaryText}>첫 공유 노트 만들기</ThemedText>
                    </Pressable>
                  ) : null}
                </>
              )}
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.four, paddingRight: Spacing.two, paddingTop: Spacing.two, flexShrink: 0 },
  headButton: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 44, paddingHorizontal: Spacing.two },
  createRow: { paddingHorizontal: Spacing.four, flexShrink: 0 },
  primaryText: { color: '#fff', fontWeight: 700 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 48, paddingHorizontal: Spacing.four, borderRadius: 12, backgroundColor: '#0B68CB' },
  error: { color: '#E5484D', paddingHorizontal: Spacing.four, marginTop: Spacing.two },
  list: { flex: 1 },
  listContent: { padding: Spacing.four, gap: Spacing.two, paddingBottom: BottomTabInset + Spacing.four },
  card: { padding: Spacing.three, borderRadius: 12, gap: Spacing.two },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  avatars: { flexDirection: 'row' },
  overlap: { marginLeft: -8 },
  flex: { flex: 1 },
  empty: { alignItems: 'center', paddingTop: Spacing.six, gap: Spacing.two, paddingHorizontal: Spacing.four },
  retry: { minHeight: 44, justifyContent: 'center' },
});

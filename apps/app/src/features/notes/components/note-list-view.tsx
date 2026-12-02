import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BottomTabInset, Spacing, WebFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { activityText, checkNoteTitle, NOTE_ERROR, NOTE_TITLE_MAX, type NoteError } from '../note-rules';
import type { NoteSummary } from '../notes-request';
import { Avatar } from './avatar';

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

/** S-NOTES: NOTE-01 노트 만들기 + NOTE-09 카드(이름·멤버 아바타·멤버 수·항목 수·마지막 활동) */
export function NoteListView(p: NoteListViewProps) {
  const theme = useTheme();
  const [title, setTitle] = useState('');
  const [localError, setLocalError] = useState<NoteError | null>(null);
  const shown = localError ?? p.error;

  async function create() {
    const r = checkNoteTitle(title);
    if (!r.ok) return setLocalError(r.reason);
    setLocalError(null);
    if (await p.onCreate(r.value)) setTitle('');
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.createRow}>
        <TextInput
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={create}
          placeholder={`새 노트 이름 (${NOTE_TITLE_MAX}자까지)`}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="새 노트 이름"
          style={[styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="노트 만들기"
          accessibilityState={{ disabled: p.busy }}
          disabled={p.busy}
          onPress={create}
          style={[styles.primary, p.busy && styles.disabled]}>
          <ThemedText style={styles.primaryText}>만들기</ThemedText>
        </Pressable>
      </View>
      {shown ? (
        <ThemedText accessibilityRole="alert" style={styles.error}>
          {NOTE_ERROR[shown]}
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
                <ThemedText themeColor="textSecondary">함께 고를 노트를 만들고 친구를 초대해 보세요</ThemedText>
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
  createRow: { flexDirection: 'row', gap: Spacing.two, paddingHorizontal: Spacing.four, flexShrink: 0 },
  input: { flex: 1, minHeight: 48, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 16 },
  primary: { minHeight: 48, paddingHorizontal: Spacing.four, borderRadius: 12, backgroundColor: '#0B68CB', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 700 },
  disabled: { opacity: 0.4 },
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

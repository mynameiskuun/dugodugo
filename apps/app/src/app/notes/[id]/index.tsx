import { Link, router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useMyProfile } from '@/features/auth/profile-api';
import { useSession } from '@/features/auth/session';
import { formatDate } from '@/features/items/format-date';
import { AddItemForm } from '@/features/notes/components/add-item-form';
import { Avatar } from '@/features/notes/components/avatar';
import { MemoEditor } from '@/features/notes/components/memo-editor';
import { NoteItemRow } from '@/features/notes/components/note-item-row';
import { activityText, NOTE_ERROR } from '@/features/notes/note-rules';
import { useNote, useNoteAction, useNoteActivities, useNoteItems } from '@/features/notes/notes-api';
import { addDirectItem, removeNoteItem, saveMemo, setLike, type NoteItem } from '@/features/notes/notes-request';
import { useNoteRealtime } from '@/features/notes/use-note-realtime';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase/client';

/** S-NOTE 공유 노트 상세: 멤버, NOTE-04 메모, NOTE-05·06·07 항목·좋아요·빼기, NOTE-08 활동(최근 20개), NOTE-06 실시간 */
export default function NoteDetailScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession((s) => s.session?.user.id);
  const timeZone = useMyProfile(userId).data?.timezone;
  const note = useNote(id);
  const items = useNoteItems(id);
  const activities = useNoteActivities(id);
  const action = useNoteAction(id, userId);
  const [removing, setRemoving] = useState<NoteItem | null>(null);
  useNoteRealtime(id, userId);

  if (note.isLoading) return <Center><ActivityIndicator /></Center>;
  const n = note.data;
  if (!n || !userId) {
    return (
      <Center>
        <ThemedText themeColor="textSecondary">{note.isError ? '노트를 불러오지 못했어요' : '노트를 찾을 수 없어요 (나갔거나 삭제됐어요)'}</ThemedText>
      </Center>
    );
  }
  const removedName = (uid?: string) => n.members.find((m) => m.user_id === uid)?.display_name ?? null;

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: n.title }} />
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
        <Link href={{ pathname: '/notes/[id]/members', params: { id: n.id } }} asChild>
          <Pressable accessibilityRole="link" accessibilityLabel={`멤버 ${n.members.length}명, 멤버·초대·설정`} style={StyleSheet.flatten([styles.members, { backgroundColor: theme.backgroundElement }])}>
            <View style={styles.avatars}>
              {n.members.slice(0, 6).map((m, i) => (
                <View key={m.user_id} style={i ? styles.overlap : undefined}>
                  <Avatar name={m.display_name} color={m.avatar_color} />
                </View>
              ))}
            </View>
            <ThemedText type="small" style={styles.flex}>
              멤버 {n.members.length}명
            </ThemedText>
            <ThemedText type="linkPrimary">초대·설정 ›</ThemedText>
          </Pressable>
        </Link>

        <MemoEditor
          memo={n.memo}
          latest={{ updatedAt: n.memo_updated_at, updatedBy: n.memo_updated_by, updatedByName: n.memo_updated_by_name }}
          myId={userId}
          busy={action.busy}
          timeZone={timeZone}
          onSave={async (memo, base) => {
            const r = await action.run(() => saveMemo(supabase, n.id, memo, base));
            return r.ok ? r.value : undefined;
          }}
        />

        {action.error ? (
          <ThemedText accessibilityRole="alert" style={styles.error}>
            {NOTE_ERROR[action.error]}
          </ThemedText>
        ) : null}

        <View style={styles.section}>
          <ThemedText type="smallBold">항목 {items.data?.length ?? 0}</ThemedText>
          <AddItemForm busy={action.busy} onAdd={async (item) => (await action.run(() => addDirectItem(supabase, userId, n.id, item))).ok} />
          {(items.data ?? []).map((it) => (
            <NoteItemRow
              key={it.id}
              item={it}
              myId={userId}
              busy={action.busy}
              onOpen={() => router.push({ pathname: '/notes/[id]/items/[itemId]', params: { id: n.id, itemId: it.id } })}
              onToggleLike={(liked) => void action.run(() => setLike(supabase, userId, it.id, liked))}
              onRemove={() => setRemoving(it)}
            />
          ))}
          {items.data && !items.data.length ? (
            <ThemedText type="small" themeColor="textSecondary">
              보관함 항목 상세의 [공유 노트에 담기]나 위의 직접 추가로 항목을 모아 보세요
            </ThemedText>
          ) : null}
        </View>

        <View style={styles.section}>
          <ThemedText type="smallBold">활동</ThemedText>
          {(activities.data ?? []).map((a) => (
            <View key={a.id} style={styles.activity}>
              <ThemedText type="small" style={styles.flex}>
                {activityText(a, removedName(a.payload?.removed_user_id))}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {formatDate(a.created_at, timeZone)}
              </ThemedText>
            </View>
          ))}
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={!!removing}
        title={`'${removing?.title ?? ''}'을(를) 노트에서 뺄까요?`}
        message="모든 멤버의 노트에서 빠지고 활동에 남아요. 보관함의 원본은 그대로예요"
        confirmLabel="빼기"
        destructive
        onConfirm={() => {
          const target = removing;
          setRemoving(null);
          if (target) void action.run(() => removeNoteItem(supabase, target.id));
        }}
        onCancel={() => setRemoving(null)}
      />
    </ThemedView>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <ThemedView style={styles.center}>{children}</ThemedView>;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  inner: { padding: Spacing.four, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  members: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.three, borderRadius: 12 },
  avatars: { flexDirection: 'row' },
  overlap: { marginLeft: -8 },
  flex: { flex: 1 },
  section: { gap: Spacing.two },
  activity: { flexDirection: 'row', gap: Spacing.two },
  error: { color: '#E5484D' },
});

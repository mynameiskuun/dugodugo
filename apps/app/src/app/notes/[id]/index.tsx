import { Link, router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { Icon } from '@/components/icon';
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
import { useNote, useNoteAction, useNoteActivities, useNoteItems, useNoteShotUris } from '@/features/notes/notes-api';
import { addDirectItem, removeNoteItem, saveMemo, setLike, type NoteItem } from '@/features/notes/notes-request';
import { useNoteRealtime } from '@/features/notes/use-note-realtime';
import { useTheme } from '@/hooks/use-theme';
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';
import { supabase } from '@/lib/supabase/client';

/** 활동 영역 펼침 여부 (기기에 기억, 기본 접힘) */
const ACTIVITY_OPEN_KEY = 'moa.note-activity-open';

/**
 * S-NOTE 공유 노트 상세: 멤버, NOTE-05·06·07 항목·좋아요·빼기, NOTE-04 메모, NOTE-08 활동(최근 20개, 접기·펼치기), NOTE-06 실시간.
 * 2026-12-02 개편: 항목을 먼저, 직접 추가는 [＋ 항목 추가]로 펼침. ＋ 선택 창에서 오면 `add=1`(추가 칸 열림)·`created=1`(초대 권유)
 */
export default function NoteDetailScreen() {
  const theme = useTheme();
  const { id, add, created } = useLocalSearchParams<{ id: string; add?: string; created?: string }>();
  const userId = useSession((s) => s.session?.user.id);
  const timeZone = useMyProfile(userId).data?.timezone;
  const note = useNote(id);
  const items = useNoteItems(id);
  const activities = useNoteActivities(id);
  const action = useNoteAction(id, userId);
  const [removing, setRemoving] = useState<NoteItem | null>(null);
  const [adding, setAdding] = useState(add === '1');
  const [activityOpen, setActivityOpen] = useState(() => kvGetSync(ACTIVITY_OPEN_KEY) === '1');
  function toggleActivity() {
    kvSetSync(ACTIVITY_OPEN_KEY, activityOpen ? null : '1');
    setActivityOpen(!activityOpen);
  }
  useNoteRealtime(id, userId);
  // 카드 썸네일: 항목마다 첫 스크린샷 (한 번에 서명)
  const firstPaths = (items.data ?? []).flatMap((it) => (it.shots[0] ? [it.shots[0].storage_path] : []));
  const shotUris = useNoteShotUris(firstPaths);
  const [shotNotice, setShotNotice] = useState<string | null>(null);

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


        {created === '1' && n.members.length === 1 ? (
          <Link href={{ pathname: '/notes/[id]/members', params: { id: n.id } }} asChild>
            <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.invite, { backgroundColor: theme.backgroundElement }])}>
              <Icon name="users" color={theme.link} />
              <View style={styles.flex}>
                <ThemedText type="smallBold">친구를 초대해 함께 골라요</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  초대 링크를 만들어 보내면 바로 참여할 수 있어요
                </ThemedText>
              </View>
              <Icon name="chevronRight" size={18} color={theme.textSecondary} />
            </Pressable>
          </Link>
        ) : null}

        {action.error ? (
          <ThemedText accessibilityRole="alert" style={styles.error}>
            {NOTE_ERROR[action.error]}
          </ThemedText>
        ) : null}

        <View style={styles.section}>
          <View style={styles.sectionHead}>
            <ThemedText type="smallBold" style={styles.flex}>
              항목 {items.data?.length ?? 0}
            </ThemedText>
            <Pressable accessibilityRole="button" accessibilityLabel={adding ? '항목 추가 닫기' : '항목 추가'} onPress={() => setAdding(!adding)} style={styles.headButton}>
              <Icon name={adding ? 'x' : 'plus'} size={18} color={theme.link} />
              <ThemedText type="linkPrimary">{adding ? '닫기' : '항목 추가'}</ThemedText>
            </Pressable>
          </View>
          {adding ? (
            <AddItemForm
              busy={action.busy}
              onAdd={async (item) => {
                setShotNotice(null);
                const r = await action.run(() => addDirectItem(supabase, userId, n.id, item));
                if (r.ok && r.value.failed) setShotNotice(`스크린샷 ${r.value.failed}장을 붙이지 못했어요`);
                return r.ok;
              }}
            />
          ) : null}
          {shotNotice ? (
            <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
              {shotNotice}
            </ThemedText>
          ) : null}
          {(items.data ?? []).map((it) => (
            <NoteItemRow
              key={it.id}
              item={it}
              myId={userId}
              busy={action.busy}
              thumbUri={it.shots[0] ? shotUris[it.shots[0].storage_path] : null}
              onOpen={() => router.push({ pathname: '/notes/[id]/items/[itemId]', params: { id: n.id, itemId: it.id } })}
              onToggleLike={(liked) => void action.run(() => setLike(supabase, userId, it.id, liked))}
              onRemove={() => setRemoving(it)}
            />
          ))}
          {items.data && !items.data.length ? (
            <ThemedText type="small" themeColor="textSecondary">
              보관함 항목 상세의 [공유 노트에 담기]나 위의 [항목 추가]로 모아 보세요
            </ThemedText>
          ) : null}
        </View>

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

        <View style={styles.section}>
          {/* NOTE-08 활동: 제목 옆 아이콘으로 접기·펼치기 */}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={activityOpen ? '활동 접기' : '활동 펼치기'}
            accessibilityState={{ expanded: activityOpen }}
            onPress={toggleActivity}
            style={styles.sectionHead}>
            <ThemedText type="smallBold" style={styles.flex}>
              활동 {activities.data?.length ? activities.data.length : ''}
            </ThemedText>
            <Icon name={activityOpen ? 'chevronDown' : 'chevronRight'} size={20} color={theme.textSecondary} />
          </Pressable>
          {activityOpen && (activities.data ?? []).map((a) => (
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
          if (target) void action.run(() => removeNoteItem(supabase, target.id, n.id));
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
  sectionHead: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  headButton: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 44, paddingHorizontal: Spacing.two },
  invite: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 12 },
  error: { color: '#E5484D' },
});

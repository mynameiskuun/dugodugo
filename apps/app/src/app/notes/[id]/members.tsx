import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing, WebFont } from '@/constants/theme';
import { useMyProfile } from '@/features/auth/profile-api';
import { useSession } from '@/features/auth/session';
import { formatDate } from '@/features/items/format-date';
import { Avatar } from '@/features/notes/components/avatar';
import { can, checkNoteTitle, inviteUrl, NOTE_ERROR, NOTE_MEMBER_MAX, type NoteError } from '@/features/notes/note-rules';
import { useNote, useNoteAction } from '@/features/notes/notes-api';
import { createInvite, deleteNote, leaveNote, removeMember, renameNote, setNotePush, transferOwnership, type NoteMember } from '@/features/notes/notes-request';
import { useTheme } from '@/hooks/use-theme';
import { canShareLink, copyLink, shareLink } from '@/lib/share-link';
import { supabase } from '@/lib/supabase/client';

type Confirm = { kind: 'kick' | 'transfer'; member: NoteMember } | { kind: 'leave' | 'delete' } | null;

/** 노트 멤버·초대·설정: NOTE-10 노트별 알림 끄기, NOTE-02 초대 링크(7일, 다시 만들면 이전 링크 무효), NOTE-11 내보내기·소유권 이전·나가기·삭제, 이름 변경 */
export default function NoteMembersScreen() {
  const theme = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession((s) => s.session?.user.id);
  const timeZone = useMyProfile(userId).data?.timezone;
  const note = useNote(id);
  const action = useNoteAction(id, userId);
  const [invite, setInvite] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [title, setTitle] = useState<string | null>(null);
  const [localError, setLocalError] = useState<NoteError | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  if (note.isLoading) return <ThemedView style={styles.center}><ActivityIndicator /></ThemedView>;
  const n = note.data;
  const me = n?.members.find((m) => m.user_id === userId);
  if (!n || !userId || !me) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText themeColor="textSecondary">노트를 찾을 수 없어요 (나갔거나 삭제됐어요)</ThemedText>
      </ThemedView>
    );
  }
  const role = me.role;
  const shown = localError ?? action.error;

  async function makeInvite() {
    const r = await action.run(() => createInvite(supabase, n!.id));
    if (r.ok) setInvite({ url: inviteUrl(typeof window !== 'undefined' ? window.location.origin : '', r.value.token), expiresAt: r.value.expiresAt });
    setCopied(null);
  }

  async function rename() {
    const c = checkNoteTitle(title ?? '');
    if (!c.ok) return setLocalError(c.reason);
    setLocalError(null);
    if ((await action.run(() => renameNote(supabase, n!.id, c.value))).ok) setTitle(null);
  }

  async function confirmed() {
    const c = confirm;
    setConfirm(null);
    if (!c) return;
    if (c.kind === 'kick') await action.run(() => removeMember(supabase, n!.id, c.member.user_id));
    if (c.kind === 'transfer') await action.run(() => transferOwnership(supabase, n!.id, c.member.user_id));
    if (c.kind === 'leave' && (await action.run(() => leaveNote(supabase, userId!, n!.id))).ok) router.replace('/notes');
    if (c.kind === 'delete' && (await action.run(() => deleteNote(supabase, n!.id))).ok) router.replace('/notes');
  }

  const confirmText =
    confirm?.kind === 'kick'
      ? { title: `${confirm.member.display_name}님을 내보낼까요?`, message: '다시 들어오려면 새 초대 링크가 필요해요', label: '내보내기' }
      : confirm?.kind === 'transfer'
        ? { title: `${confirm.member.display_name}님에게 소유권을 넘길까요?`, message: '넘기면 이름 변경·초대·내보내기·삭제는 새 소유자만 할 수 있어요', label: '넘기기' }
        : confirm?.kind === 'leave'
          ? { title: '이 노트에서 나갈까요?', message: '다시 들어오려면 새 초대 링크가 필요해요', label: '나가기' }
          : { title: `'${n.title}' 노트를 삭제할까요?`, message: '모든 멤버의 노트·항목·댓글·활동이 지워지고 되돌릴 수 없어요. 보관함의 원본은 그대로예요', label: '삭제' };

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
        {can(role, 'invite') ? (
          <View style={[styles.box, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="smallBold">초대 ({n.members.length}/{NOTE_MEMBER_MAX}명)</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              링크는 7일 동안 쓸 수 있어요. 새로 만들면 이전 링크는 쓸 수 없어요
            </ThemedText>
            {invite ? (
              <>
                <ThemedText type="small" selectable numberOfLines={2}>
                  {invite.url}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatDate(invite.expiresAt, timeZone)}까지
                </ThemedText>
                <View style={styles.row}>
                  {canShareLink() ? (
                    <Pressable accessibilityRole="button" onPress={() => void shareLink(invite.url, `'${n.title}' 노트에 초대해요`)} style={styles.primary}>
                      <ThemedText style={styles.primaryText}>공유하기</ThemedText>
                    </Pressable>
                  ) : null}
                  <Pressable
                    accessibilityRole="button"
                    onPress={async () => setCopied((await copyLink(invite.url)) ? '링크를 복사했어요' : '복사하지 못했어요. 링크를 길게 눌러 복사해 주세요')}
                    style={styles.secondary}>
                    <ThemedText type="linkPrimary">링크 복사</ThemedText>
                  </Pressable>
                </View>
                {copied ? <ThemedText type="small">{copied}</ThemedText> : null}
              </>
            ) : null}
            <Pressable accessibilityRole="button" disabled={action.busy} onPress={makeInvite} style={styles.secondary}>
              <ThemedText type="linkPrimary">{invite ? '새 초대 링크 만들기' : '초대 링크 만들기'}</ThemedText>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.section}>
          <ThemedText type="smallBold">멤버 {n.members.length}명</ThemedText>
          {n.members.map((m) => (
            <View key={m.user_id} style={[styles.member, { backgroundColor: theme.backgroundElement }]}>
              <Avatar name={m.display_name} color={m.avatar_color} />
              <ThemedText style={styles.flex}>
                {m.display_name}
                {m.user_id === userId ? ' (나)' : ''}
              </ThemedText>
              {m.role === 'owner' ? (
                <ThemedText type="small" themeColor="textSecondary">
                  소유자
                </ThemedText>
              ) : null}
              {can(role, 'transfer') && m.user_id !== userId ? (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${m.display_name}에게 소유권 넘기기`} onPress={() => setConfirm({ kind: 'transfer', member: m })} style={styles.small}>
                    <ThemedText type="small">넘기기</ThemedText>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`${m.display_name} 내보내기`} onPress={() => setConfirm({ kind: 'kick', member: m })} style={styles.small}>
                    <ThemedText type="small" style={styles.danger}>
                      내보내기
                    </ThemedText>
                  </Pressable>
                </>
              ) : null}
            </View>
          ))}
        </View>

        {/* NOTE-10 노트별 활동 알림 끄기 (본인 설정) */}
        <View style={styles.section}>
          <ThemedText type="smallBold">알림</ThemedText>
          <View style={[styles.member, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText style={styles.flex}>이 노트 활동 알림 받기</ThemedText>
            <Switch
              value={me.push_enabled}
              disabled={action.busy}
              accessibilityLabel="이 노트 활동 알림 받기"
              onValueChange={(on) => void action.run(() => setNotePush(supabase, userId, n.id, on))}
            />
          </View>
          <ThemedText type="small" themeColor="textSecondary">
            다른 멤버가 항목을 추가하거나 댓글을 남기면 10분마다 묶어서 알려 드려요
          </ThemedText>
        </View>

        {can(role, 'rename') ? (
          <View style={styles.section}>
            <ThemedText type="smallBold">노트 이름</ThemedText>
            <View style={styles.row}>
              <TextInput
                value={title ?? n.title}
                onChangeText={setTitle}
                accessibilityLabel="노트 이름"
                style={[styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              />
              {title !== null ? (
                <Pressable accessibilityRole="button" accessibilityLabel="노트 이름 저장" disabled={action.busy} onPress={rename} style={styles.primary}>
                  <ThemedText style={styles.primaryText}>저장</ThemedText>
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}

        {shown ? (
          <ThemedText accessibilityRole="alert" style={styles.danger}>
            {NOTE_ERROR[shown]}
          </ThemedText>
        ) : null}

        <View style={styles.section}>
          {can(role, 'leave') ? (
            <Pressable accessibilityRole="button" onPress={() => setConfirm({ kind: 'leave' })} style={[styles.rowButton, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.danger}>노트에서 나가기</ThemedText>
            </Pressable>
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              소유자는 다른 멤버에게 소유권을 넘긴 뒤 나갈 수 있어요
            </ThemedText>
          )}
          {can(role, 'delete') ? (
            <Pressable accessibilityRole="button" onPress={() => setConfirm({ kind: 'delete' })} style={[styles.rowButton, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.danger}>노트 삭제</ThemedText>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <ConfirmDialog
        visible={!!confirm}
        title={confirmText.title}
        message={confirmText.message}
        confirmLabel={confirmText.label}
        destructive={confirm?.kind !== 'transfer'}
        onConfirm={() => void confirmed()}
        onCancel={() => setConfirm(null)}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  inner: { padding: Spacing.four, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  box: { padding: Spacing.three, borderRadius: 12, gap: Spacing.two },
  section: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  member: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two, borderRadius: 12 },
  flex: { flex: 1 },
  small: { minHeight: 40, justifyContent: 'center', paddingHorizontal: Spacing.two },
  input: { flex: 1, minHeight: 44, borderRadius: 10, paddingHorizontal: Spacing.three, fontSize: 15 },
  primary: { minHeight: 44, paddingHorizontal: Spacing.three, borderRadius: 10, backgroundColor: '#208AEF', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 700 },
  secondary: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.two },
  rowButton: { minHeight: 48, borderRadius: 12, justifyContent: 'center', paddingHorizontal: Spacing.three },
  danger: { color: '#E5484D' },
});

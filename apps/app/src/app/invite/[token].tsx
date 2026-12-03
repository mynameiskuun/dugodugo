import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useAuthRoute } from '@/features/auth/use-auth-route';
import { NOTE_ERROR, NOTE_MEMBER_MAX, type NoteError } from '@/features/notes/note-rules';
import { acceptInvite, getInviteInfo, NoteActionError } from '@/features/notes/notes-request';
import { clearStashedInvite, isInviteToken, stashInvite } from '@/features/notes/pending-invite';
import { supabase } from '@/lib/supabase/client';

const STATUS_TEXT = {
  expired: NOTE_ERROR.invite_expired,
  revoked: NOTE_ERROR.invite_revoked,
  not_found: NOTE_ERROR.invite_not_found,
  full: NOTE_ERROR.note_full,
} as const;

/**
 * NOTE-02 초대 링크 `/invite/{token}` (web-mvp 1장: Deferred deep link 대신 일반 웹 링크).
 * 로그아웃(또는 프로필 입력 전)이면 링크를 기기에 보관하고 로그인으로 → 로그인 후 보관함이 이 화면으로 다시 보낸다.
 */
export default function InviteScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const { route } = useAuthRoute();
  const valid = isInviteToken(token);
  const signedIn = route === 'app';
  const info = useQuery({ queryKey: ['invite', token], enabled: signedIn && valid, queryFn: () => getInviteInfo(supabase, token), retry: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<NoteError | null>(null);

  useEffect(() => {
    if (!valid) return;
    if (route === 'login' || route === 'onboarding') stashInvite(token);
    if (route === 'app') clearStashedInvite();
  }, [route, token, valid]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const noteId = await acceptInvite(supabase, token);
      router.replace({ pathname: '/notes/[id]', params: { id: noteId } });
    } catch (e) {
      setError(e instanceof NoteActionError ? e.reason : 'failed');
      void info.refetch();
    } finally {
      setBusy(false);
    }
  }

  let body: React.ReactNode;
  if (!valid) body = <ThemedText>{NOTE_ERROR.invite_not_found}</ThemedText>;
  else if (route === 'loading' || (signedIn && info.isLoading)) body = <ActivityIndicator />;
  else if (route === 'login' || route === 'onboarding') {
    body = (
      <>
        <ThemedText>로그인하면 공유 노트에 참여할 수 있어요</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => router.replace(route === 'login' ? '/login' : '/onboarding/profile')} style={styles.primary}>
          <ThemedText style={styles.primaryText}>{route === 'login' ? '로그인하고 참여하기' : '프로필을 만들고 참여하기'}</ThemedText>
        </Pressable>
      </>
    );
  } else if (info.isError || !info.data) {
    body = (
      <>
        <ThemedText>초대 정보를 불러오지 못했어요. 연결을 확인해 주세요</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => void info.refetch()} style={styles.link}>
          <ThemedText type="linkPrimary">다시 시도</ThemedText>
        </Pressable>
      </>
    );
  } else {
    const i = info.data;
    body = (
      <>
        {i.noteTitle ? (
          <ThemedText type="subtitle" style={styles.center}>
            {i.noteTitle}
          </ThemedText>
        ) : null}
        {i.status === 'ok' ? (
          <>
            <ThemedText style={styles.center}>
              {i.ownerName}님이 공유 노트에 초대했어요 · 멤버 {i.memberCount}/{NOTE_MEMBER_MAX}명
            </ThemedText>
            <Pressable accessibilityRole="button" disabled={busy} onPress={join} style={[styles.primary, busy && styles.disabled]}>
              <ThemedText style={styles.primaryText}>참여하기</ThemedText>
            </Pressable>
          </>
        ) : i.status === 'member' ? (
          <>
            <ThemedText>이미 참여한 노트예요</ThemedText>
            <Pressable accessibilityRole="button" onPress={() => router.replace({ pathname: '/notes/[id]', params: { id: i.noteId! } })} style={styles.primary}>
              <ThemedText style={styles.primaryText}>노트 열기</ThemedText>
            </Pressable>
          </>
        ) : (
          <ThemedText accessibilityRole="alert">{STATUS_TEXT[i.status]}</ThemedText>
        )}
        {error ? (
          <ThemedText accessibilityRole="alert" style={styles.error}>
            {NOTE_ERROR[error]}
          </ThemedText>
        ) : null}
      </>
    );
  }

  return (
    <ThemedView style={styles.container}>
      <View style={styles.inner}>
        <ThemedText type="smallBold" themeColor="textSecondary">
          두고두고 공유 노트 초대
        </ThemedText>
        {body}
        {signedIn ? (
          <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.link}>
            <ThemedText type="small" themeColor="textSecondary">
              보관함으로
            </ThemedText>
          </Pressable>
        ) : null}
      </View>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, justifyContent: 'center' },
  inner: { padding: Spacing.four, gap: Spacing.three, alignItems: 'center', width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  center: { textAlign: 'center' },
  primary: { minHeight: 52, paddingHorizontal: Spacing.five, borderRadius: 12, backgroundColor: '#0B68CB', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 700 },
  disabled: { opacity: 0.4 },
  link: { minHeight: 44, justifyContent: 'center' },
  error: { color: '#E5484D' },
});

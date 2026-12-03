import { Image } from 'expo-image';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing, WebFont } from '@/constants/theme';
import { useMyProfile } from '@/features/auth/profile-api';
import { useSession } from '@/features/auth/session';
import { formatDate } from '@/features/items/format-date';
import { platformLabel } from '@/features/items/platform-label';
import { Avatar } from '@/features/notes/components/avatar';
import { canDeleteComment, checkComment, COMMENT_MAX, NOTE_ERROR, type NoteError } from '@/features/notes/note-rules';
import { useComments, useNote, useNoteAction, useNoteItems, useNoteShotUris } from '@/features/notes/notes-api';
import { addComment, deleteComment, setLike } from '@/features/notes/notes-request';
import { useNoteRealtime } from '@/features/notes/use-note-realtime';
import { useShotViewer } from '@/features/shots/components/shot-viewer';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase/client';

/** 노트 항목: 스크린샷(누르면 크게 보기, 2026-12-03), 원본 열기, NOTE-06 좋아요·댓글(1~300자, 본인 또는 소유자만 삭제), 실시간 */
export default function NoteItemScreen() {
  const theme = useTheme();
  const { id, itemId } = useLocalSearchParams<{ id: string; itemId: string }>();
  const userId = useSession((s) => s.session?.user.id);
  const timeZone = useMyProfile(userId).data?.timezone;
  const note = useNote(id);
  const items = useNoteItems(id);
  const comments = useComments(itemId);
  const action = useNoteAction(id, userId);
  const [body, setBody] = useState('');
  const [localError, setLocalError] = useState<NoteError | null>(null);
  useNoteRealtime(id, userId);

  const item = items.data?.find((i) => i.id === itemId);
  const shots = item?.shots ?? [];
  const shotUris = useNoteShotUris(shots.map((s) => s.storage_path));
  const viewer = useShotViewer(shots.map((s) => ({ id: s.id, uri: shotUris[s.storage_path] })));
  const myRole = note.data?.members.find((m) => m.user_id === userId)?.role;
  if (items.isLoading || note.isLoading) return <ThemedView style={styles.center}><ActivityIndicator /></ThemedView>;
  if (!item || !userId || !myRole) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText themeColor="textSecondary">항목을 찾을 수 없어요 (빠졌거나 노트에서 나갔어요)</ThemedText>
      </ThemedView>
    );
  }
  const liked = item.like_user_ids.includes(userId);
  const shown = localError ?? action.error;

  async function send() {
    const c = checkComment(body);
    if (!c.ok) return setLocalError(c.reason);
    setLocalError(null);
    if ((await action.run(() => addComment(supabase, userId!, itemId, c.value))).ok) setBody('');
  }

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title: item.title }} />
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
        <ThemedText type="smallBold">{item.title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {[item.category_name, platformLabel(item.platform)].filter(Boolean).join(' · ')}
        </ThemedText>
        {shots.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shots}>
            {shots.map((s, i) => (
              <Pressable
                key={s.id}
                accessibilityRole="imagebutton"
                accessibilityLabel={`스크린샷 ${i + 1}/${shots.length} 크게 보기`}
                onPress={() => viewer.open(i)}
                style={[styles.shot, { backgroundColor: theme.backgroundElement }]}>
                {shotUris[s.storage_path] ? (
                  <Image source={{ uri: shotUris[s.storage_path] }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        <View style={styles.row}>
          {item.url && /^https?:\/\//i.test(item.url) ? (
            // 다른 멤버가 넣은 링크 — http(s)만 연다 (서버 제약 note_items_url_http와 같은 규칙)
            <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(item.url!)} style={styles.button}>
              <ThemedText type="linkPrimary">원본 열기</ThemedText>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={liked ? `좋아요 취소, ${item.like_user_ids.length}명` : `좋아요, ${item.like_user_ids.length}명`}
            accessibilityState={{ selected: liked }}
            disabled={action.busy}
            onPress={() => void action.run(() => setLike(supabase, userId, item.id, !liked))}
            style={styles.button}>
            <ThemedText style={liked ? styles.liked : undefined}>
              {liked ? '♥' : '♡'} {item.like_user_ids.length}
            </ThemedText>
          </Pressable>
        </View>

        <ThemedText type="smallBold">댓글 {comments.data?.length ?? 0}</ThemedText>
        {(comments.data ?? []).map((c) => (
          <View key={c.id} style={[styles.comment, { backgroundColor: theme.backgroundElement }]}>
            <Avatar name={c.display_name} color={c.avatar_color} size={24} />
            <View style={styles.flex}>
              <ThemedText type="small" themeColor="textSecondary">
                {c.display_name} · {formatDate(c.created_at, timeZone)}
              </ThemedText>
              <ThemedText>{c.body}</ThemedText>
            </View>
            {canDeleteComment(myRole, userId, c.user_id) ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`${c.display_name}의 댓글 삭제`} onPress={() => void action.run(() => deleteComment(supabase, c.id))} style={styles.button}>
                <ThemedText type="small" themeColor="textSecondary">
                  삭제
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        ))}

        <View style={styles.row}>
          <TextInput
            value={body}
            onChangeText={setBody}
            placeholder={`댓글 (${COMMENT_MAX}자까지)`}
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="댓글"
            multiline
            style={[styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }]}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="댓글 남기기" disabled={action.busy} onPress={send} style={[styles.send, action.busy && styles.disabled]}>
            <ThemedText style={styles.sendText}>남기기</ThemedText>
          </Pressable>
        </View>
        {shown ? (
          <ThemedText accessibilityRole="alert" style={styles.error}>
            {NOTE_ERROR[shown]}
          </ThemedText>
        ) : null}
      </ScrollView>
      {viewer.element}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  inner: { padding: Spacing.four, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  button: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: Spacing.two },
  liked: { color: '#E5484D' },
  shots: { gap: Spacing.two },
  shot: { width: 120, height: 160, borderRadius: 10, overflow: 'hidden' },
  comment: { flexDirection: 'row', gap: Spacing.two, padding: Spacing.three, borderRadius: 12, alignItems: 'flex-start' },
  flex: { flex: 1 },
  input: { flex: 1, minHeight: 44, borderRadius: 10, padding: Spacing.three, fontSize: 15 },
  send: { minHeight: 44, paddingHorizontal: Spacing.three, borderRadius: 10, backgroundColor: '#0B68CB', justifyContent: 'center' },
  sendText: { color: '#fff', fontWeight: 700 },
  disabled: { opacity: 0.4 },
  error: { color: '#E5484D' },
});

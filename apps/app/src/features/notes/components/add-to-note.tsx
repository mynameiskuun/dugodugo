import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { NOTE_ERROR, type NoteError } from '../note-rules';
import type { NoteSummary } from '../notes-request';

export type AddToNoteProps = {
  /** 제목이 없으면(pending) 담을 수 없다 — 노트 항목은 제목 필수 */
  hasTitle: boolean;
  notes: readonly NoteSummary[] | undefined;
  loading: boolean;
  onPick: (noteId: string) => Promise<NoteError | null>;
};

/** NOTE-05 (2) 보관함 아이템 상세의 "공유 노트에 담기" — 노트를 고르면 복사본으로 담는다 */
export function AddToNote({ hasTitle, notes, loading, onPick }: AddToNoteProps) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function pick(n: NoteSummary) {
    setBusy(true);
    const err = await onPick(n.id);
    setBusy(false);
    setOpen(false);
    setMessage(err ? NOTE_ERROR[err] : `'${n.title}'에 담았어요`);
  }

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !hasTitle }}
        disabled={!hasTitle}
        onPress={() => (setMessage(null), setOpen(true))}
        style={[styles.button, { backgroundColor: theme.backgroundElement }, !hasTitle && styles.disabled]}>
        <ThemedText>공유 노트에 담기</ThemedText>
      </Pressable>
      {!hasTitle ? (
        <ThemedText type="small" themeColor="textSecondary">
          제목을 입력해야 공유 노트에 담을 수 있어요
        </ThemedText>
      ) : null}
      {message ? (
        <ThemedText type="small" accessibilityRole="alert">
          {message}
        </ThemedText>
      ) : null}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setOpen(false)} accessibilityLabel="닫기">
          <Pressable style={[styles.sheet, { backgroundColor: theme.background }]} onPress={() => {}}>
            <ThemedText type="smallBold">어느 노트에 담을까요?</ThemedText>
            {loading ? <ActivityIndicator /> : null}
            <ScrollView style={styles.list}>
              {(notes ?? []).map((n) => (
                <Pressable
                  key={n.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${n.title}에 담기`}
                  disabled={busy}
                  onPress={() => void pick(n)}
                  style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
                  <ThemedText numberOfLines={1}>{n.title}</ThemedText>
                  <ThemedText type="small" themeColor="textSecondary">
                    항목 {n.item_count}개 · 멤버 {n.member_count}명
                  </ThemedText>
                </Pressable>
              ))}
              {!loading && !notes?.length ? (
                <ThemedText type="small" themeColor="textSecondary">
                  아직 공유 노트가 없어요. 공유 노트 탭에서 먼저 만들어 주세요
                </ThemedText>
              ) : null}
            </ScrollView>
            <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={styles.cancel}>
              <ThemedText>취소</ThemedText>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one },
  button: { minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { padding: Spacing.four, gap: Spacing.three, borderTopLeftRadius: 16, borderTopRightRadius: 16, maxHeight: '70%' },
  list: { flexGrow: 0 },
  row: { padding: Spacing.three, borderRadius: 12, marginBottom: Spacing.two, gap: 2 },
  cancel: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
});

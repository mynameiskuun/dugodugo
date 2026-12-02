import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, WebFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { changedByOther, conflictText, savedByText, type MemoSnapshot } from '../memo-state';
import { checkMemo, MEMO_MAX, NOTE_ERROR } from '../note-rules';
import type { MemoSaveResult } from '../notes-request';

type Props = {
  memo: string;
  latest: MemoSnapshot;
  myId: string;
  busy: boolean;
  timeZone?: string;
  /** base = 편집을 시작할 때 본 수정 시각 */
  onSave: (memo: string, base: string | null) => Promise<MemoSaveResult | undefined>;
};

/** NOTE-04 노트 메모 공동 편집: 마지막 저장이 이김 + "수정한 사람 · 시각" + 편집 중 다른 멤버 저장 알림 */
export function MemoEditor({ memo, latest, myId, busy, timeZone, onSave }: Props) {
  const theme = useTheme();
  const [draft, setDraft] = useState<string | null>(null); // null = 편집 중 아님(서버 메모를 보여 줌)
  const [base, setBase] = useState<string | null>(latest.updatedAt);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const editing = draft !== null;
  const remoteChanged = editing && changedByOther(base, latest, myId);

  function edit(text: string) {
    if (!editing) setBase(latest.updatedAt); // 편집 시작 시점의 서버 상태를 기억
    setDraft(text);
    setNotice(null);
  }

  async function save() {
    if (draft === null) return;
    const c = checkMemo(draft);
    if (!c.ok) return setError(NOTE_ERROR[c.reason]);
    setError(null);
    const r = await onSave(c.value, base);
    if (!r) return; // 실패: 입력 유지 (오류 문구는 화면이 보여 준다)
    setDraft(null);
    setBase(r.savedAt);
    setNotice(r.conflict ? `${conflictText(r.previousByName)} — 내 내용으로 저장했어요` : null);
  }

  function loadLatest() {
    setDraft(null);
    setBase(latest.updatedAt);
    setNotice(null);
  }

  const savedBy = savedByText(latest.updatedByName, latest.updatedAt, timeZone);
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <ThemedText type="smallBold">노트 메모</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {[...(draft ?? memo)].length}/{MEMO_MAX}
        </ThemedText>
      </View>
      <TextInput
        value={draft ?? memo}
        onChangeText={edit}
        multiline
        placeholder="일정·예약·준비물 등 함께 적어요"
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="노트 메모"
        style={[styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }]}
      />
      {remoteChanged ? (
        <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small" style={styles.flex}>
            {conflictText(latest.updatedByName)}
          </ThemedText>
          <Pressable accessibilityRole="button" onPress={loadLatest} style={styles.link}>
            <ThemedText type="linkPrimary">최신 내용 불러오기</ThemedText>
          </Pressable>
        </View>
      ) : null}
      {notice ? (
        <ThemedText type="small" accessibilityRole="alert">
          {notice}
        </ThemedText>
      ) : null}
      {error ? (
        <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
          {error}
        </ThemedText>
      ) : null}
      <View style={styles.row}>
        <ThemedText type="small" themeColor="textSecondary" style={styles.flex}>
          {savedBy ? `마지막 수정 ${savedBy}` : ''}
        </ThemedText>
        {editing ? (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel="메모 편집 취소" onPress={loadLatest} style={styles.link}>
              <ThemedText type="small">취소</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="메모 저장"
              accessibilityState={{ disabled: busy }}
              disabled={busy}
              onPress={save}
              style={[styles.save, busy && styles.disabled]}>
              <ThemedText style={styles.saveText}>저장</ThemedText>
            </Pressable>
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  input: { minHeight: 96, borderRadius: 12, padding: Spacing.three, fontSize: 15, textAlignVertical: 'top' },
  banner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, padding: Spacing.two, borderRadius: 10 },
  flex: { flex: 1 },
  link: { minHeight: 40, justifyContent: 'center', paddingHorizontal: Spacing.two },
  save: { minHeight: 44, paddingHorizontal: Spacing.three, borderRadius: 10, backgroundColor: '#0B68CB', justifyContent: 'center' },
  saveText: { color: '#fff', fontWeight: 700 },
  disabled: { opacity: 0.4 },
  error: { color: '#E5484D' },
});

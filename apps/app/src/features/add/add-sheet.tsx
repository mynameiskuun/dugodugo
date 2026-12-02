import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { NoteCreateForm } from '@/features/notes/components/note-create-form';
import { useMyNotes, useNoteAction } from '@/features/notes/notes-api';
import { createNote } from '@/features/notes/notes-request';
import { useShotPicker } from '@/features/shots/components/shot-picker';
import { addShotsMessage } from '@/features/shots/shot-limits';
import { createShotItem } from '@/features/shots/shots-api';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase/client';

import { useAddSheet } from './add-sheet-store';

/**
 * 상단 바 [＋]: 아래에서 올라오는 선택 창.
 * 1) 내 보관함(나만 보기) / 공유 노트(함께 보기) → 2) 링크·스크린샷 또는 노트 고르기·새로 만들기
 */
export function AddSheet() {
  const theme = useTheme();
  const { step, open, close, setNotice } = useAddSheet();
  const userId = useSession((s) => s.session?.user.id);
  const [creating, setCreating] = useState(false);
  const [shotError, setShotError] = useState<string | null>(null);

  // SHOT-05 스크린샷만으로 저장 → 제목 입력(S-INPUT). 파일 선택 창은 버튼을 누른 그 순간에 열어야 한다(브라우저 규칙)
  const shotPicker = useShotPicker(async (files) => {
    if (!userId) return;
    try {
      const result = await createShotItem(userId, files);
      setNotice(addShotsMessage(result));
      close();
      if (result.id) router.push({ pathname: '/items/[id]/input', params: { id: result.id, via: 'card' } });
    } catch {
      setShotError('스크린샷을 저장하지 못했어요. 다시 시도해 주세요');
    }
  });

  function dismiss() {
    setCreating(false);
    setShotError(null);
    close();
  }

  return (
    <>
      {/* 파일 입력 요소는 창이 닫혀도 남아 있어야 선택 결과를 받는다 */}
      {shotPicker.element}
      <Modal transparent visible={step !== null} animationType="fade" onRequestClose={dismiss}>
        <Pressable accessibilityLabel="닫기" style={styles.backdrop} onPress={dismiss}>
          {/* 시트 안을 눌러도 닫히지 않게 */}
          <Pressable style={[styles.sheet, { backgroundColor: theme.background }]} onPress={() => {}} accessibilityViewIsModal>
            <View style={styles.head}>
              {step !== 'root' ? (
                <Pressable accessibilityRole="button" accessibilityLabel="뒤로" onPress={() => (setCreating(false), open('root'))} style={styles.iconButton}>
                  <Icon name="chevronLeft" color={theme.text} />
                </Pressable>
              ) : (
                <View style={styles.iconButton} />
              )}
              <ThemedText type="smallBold" accessibilityRole="header" style={styles.headTitle}>
                {step === 'mine' ? '내 보관함에 저장' : step === 'note' ? '공유 노트에 담기' : '어디에 추가할까요?'}
              </ThemedText>
              <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={dismiss} style={styles.iconButton}>
                <Icon name="x" color={theme.text} />
              </Pressable>
            </View>

            {step === 'root' ? (
              <>
                <Option icon="lock" title="내 보관함" detail="나만 보는 저장 공간 — 링크나 스크린샷" onPress={() => open('mine')} />
                <Option icon="users" title="공유 노트" detail="친구와 함께 고르는 노트에 담기" onPress={() => open('note')} />
              </>
            ) : null}

            {step === 'mine' ? (
              <>
                <Option
                  icon="link"
                  title="링크 붙여넣기"
                  detail="SNS에서 복사한 게시물 주소로 저장"
                  onPress={() => {
                    dismiss();
                    router.push('/items/new');
                  }}
                />
                {shotPicker.supported ? (
                  <Option icon="image" title="스크린샷 올리기" detail="캡처한 이미지로 저장 (최대 10장)" onPress={shotPicker.open} />
                ) : null}
                {shotError ? (
                  <ThemedText accessibilityRole="alert" style={styles.error}>
                    {shotError}
                  </ThemedText>
                ) : null}
              </>
            ) : null}

            {step === 'note' && userId ? <NoteStep userId={userId} creating={creating} setCreating={setCreating} onDone={dismiss} /> : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function NoteStep({ userId, creating, setCreating, onDone }: { userId: string; creating: boolean; setCreating: (v: boolean) => void; onDone: () => void }) {
  const theme = useTheme();
  const notes = useMyNotes(userId);
  const action = useNoteAction(undefined, userId);

  async function create(title: string) {
    const r = await action.run(() => createNote(supabase, userId, title));
    if (!r.ok) return false;
    onDone();
    // NOTE-01 만든 뒤 바로 상세로 — 처음이면 초대를 권한다
    router.push({ pathname: '/notes/[id]', params: { id: r.value, created: '1' } });
    return true;
  }

  return (
    <View style={styles.noteStep}>
      {creating ? (
        <NoteCreateForm busy={action.busy} error={action.error} onCreate={create} autoFocus />
      ) : (
        <Option icon="plus" title="새 공유 노트 만들기" detail="이름을 정하고 친구를 초대해요" onPress={() => setCreating(true)} />
      )}
      {notes.isLoading ? <ActivityIndicator /> : null}
      {notes.data?.length ? (
        <>
          <ThemedText type="small" themeColor="textSecondary" style={styles.listLabel}>
            내 노트에 담기
          </ThemedText>
          <ScrollView style={styles.noteList}>
            {notes.data.map((n) => (
              <Pressable
                key={n.id}
                accessibilityRole="button"
                accessibilityLabel={`${n.title}에 담기`}
                onPress={() => {
                  onDone();
                  router.push({ pathname: '/notes/[id]', params: { id: n.id, add: '1' } });
                }}
                style={[styles.noteRow, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText numberOfLines={1} style={styles.flex}>
                  {n.title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  항목 {n.item_count}
                </ThemedText>
                <Icon name="chevronRight" size={18} color={theme.textSecondary} />
              </Pressable>
            ))}
          </ScrollView>
        </>
      ) : null}
    </View>
  );
}

function Option({ icon, title, detail, onPress }: { icon: IconName; title: string; detail: string; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${detail}`} onPress={onPress} style={[styles.option, { backgroundColor: theme.backgroundElement }]}>
      <View style={[styles.optionIcon, { backgroundColor: theme.background }]}>
        <Icon name={icon} color={theme.link} />
      </View>
      <View style={styles.flex}>
        <ThemedText type="smallBold">{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
      </View>
      <Icon name="chevronRight" size={18} color={theme.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: MaxContentWidth,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: Spacing.three,
    paddingBottom: Spacing.five,
    gap: Spacing.two,
  },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.one },
  headTitle: { flex: 1, textAlign: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 14, minHeight: 64 },
  optionIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1, minWidth: 0 },
  noteStep: { gap: Spacing.two },
  listLabel: { marginTop: Spacing.two },
  noteList: { maxHeight: 280 },
  noteRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingHorizontal: Spacing.three, minHeight: 52, borderRadius: 12, marginBottom: Spacing.two },
  error: { color: '#E5484D' },
});

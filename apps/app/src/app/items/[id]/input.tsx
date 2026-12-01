import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import type { ItemFormValues } from '@/features/items/components/item-form';
import { ItemInput } from '@/features/items/components/item-input';
import {
  gateProgress,
  inputExit,
  inputGate,
  parseVia,
  useInputGate,
  type InputExit,
} from '@/features/items/input-gate';
import { updateItem, useCategories, useItems } from '@/features/items/items-api';
import { NoteDestination } from '@/features/notes/components/note-destination';
import { NOTE_ERROR, type NoteError } from '@/features/notes/note-rules';
import { useMyNotes } from '@/features/notes/notes-api';
import { addSharedToNote } from '@/features/notes/share-to-note';
import { parseShareNote, SHARE_NOTE_TEXT } from '@/features/share/share-images';
import { ItemShots } from '@/features/shots/components/item-shots';

/** 공유로 들어온 경우(home) 기록을 남기지 않아(replace) 뒤로가기로 원래 앱에 돌아간다 */
function go(exit: InputExit) {
  if (exit.dismissGate) inputGate.dismiss();
  const to = exit.go;
  if (to.type === 'input') router.replace({ pathname: '/items/[id]/input', params: { id: to.id, via: 'gate' } });
  else if (to.type === 'back' && router.canGoBack()) router.back();
  else router.replace('/');
}

/** S-INPUT: 제목 없는 아이템 마무리. 대기열에 먼저 쓰므로 오프라인에서도 완료된다 (SHARE-07) */
export default function ItemInputScreen() {
  const params = useLocalSearchParams<{ id: string; via?: string; note?: string }>();
  const note = parseShareNote(params.note);
  const via = parseVia(params.via);
  const userId = useSession((s) => s.session?.user.id);
  const { items, isLoading } = useItems(userId);
  const { data: categories = [] } = useCategories(userId);
  const gate = useInputGate();
  const item = items.find((i) => i.id === params.id);
  // NOTE-05 (1) 공유로 받았을 때만 "공유 노트에도 담기"
  const notes = useMyNotes(via === 'share' ? userId : undefined);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [noteError, setNoteError] = useState<NoteError | null>(null);

  if (!item || !userId) {
    return (
      <ThemedView style={styles.center}>
        {isLoading ? (
          <ActivityIndicator />
        ) : (
          <>
            <ThemedText themeColor="textSecondary">항목을 찾을 수 없어요</ThemedText>
            <Pressable accessibilityRole="button" onPress={() => go({ dismissGate: false, go: { type: via === 'share' ? 'home' : 'back' } })} style={styles.link}>
              <ThemedText type="linkPrimary">보관함으로</ThemedText>
            </Pressable>
          </>
        )}
      </ThemedView>
    );
  }

  const progress = via === 'gate' ? gateProgress(gate, item.id) : null;

  const exit = (action: 'complete' | 'later') =>
    inputExit({
      via,
      action,
      gate: useInputGate.getState(),
      currentId: item.id,
      stillPending: new Set(items.filter((i) => i.status === 'pending' && i.id !== item.id).map((i) => i.id)),
    });

  async function complete({ title, categoryId, memo }: ItemFormValues) {
    if (adding) return;
    await updateItem(userId!, item!.id, { title, category_id: categoryId, memo });
    // NOTE-05 (1) 공유 노트에도 담기: 보관함 저장(대기열) → 업로드를 잠깐 기다림 → 복사본으로 담기. 실패하면 이유를 보여 주고 머문다
    if (noteId && title) {
      setAdding(true);
      setNoteError(null);
      const err = await addSharedToNote(userId!, noteId, { id: item!.id, title, url: item!.url, platform: item!.platform, category_name: categories.find((c) => c.id === categoryId)?.name ?? null });
      setAdding(false);
      if (err && err !== 'duplicate_item') return setNoteError(err);
    }
    go(exit('complete')); // ITEM-03: 게이트면 다음 pending으로
  }

  // ITEM-03: 게이트에서만 이번 세션 해제. 입력 없이 나가면 제목 없는 아이템으로 남는다 (SHARE-06)
  const later = () => go(exit('later'));

  return (
    <ThemedView style={styles.container}>
      <ItemInput
        item={item}
        categories={categories}
        progress={progress}
        onComplete={complete}
        onLater={later}
        shots={<ItemShots userId={userId} itemId={item.id} />}
        notice={adding ? '공유 노트에 담는 중…' : noteError ? NOTE_ERROR[noteError] : note ? SHARE_NOTE_TEXT[note] : null}
        destination={via === 'share' ? <NoteDestination notes={notes.data ?? []} selected={noteId} onSelect={setNoteId} /> : null}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three },
});

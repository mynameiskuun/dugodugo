import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

import { addShotsMessage, SHOT_MAX } from '../shot-limits';
import { addShots, deleteShot, shotsOf, useShots, useShotUris } from '../shots-api';
import { useUndoableDelete } from '../use-undoable-delete';
import { useShotPicker } from './shot-picker';
import { useShotViewer } from './shot-viewer';
import { ShotStrip } from './shot-strip';
import { UndoToast } from './undo-toast';

/** SHOT-01 입력 화면·상세 화면의 스크린샷 영역: 추가(선택기) · 삭제(5초 실행 취소) · 업로드 전 장 표시 · 누르면 크게 보기 */
export function ItemShots({ userId, itemId }: { userId: string; itemId: string }) {
  const all = useShots(userId);
  const mine = useMemo(() => shotsOf(all, itemId), [all, itemId]);
  const pendingDelete = useUndoableDelete((id) => void deleteShot(userId, itemId, id));
  const visible = useMemo(() => mine.filter((s) => !pendingDelete.hidden.includes(s.id)), [mine, pendingDelete.hidden]);
  const uris = useShotUris(visible);
  const viewer = useShotViewer(visible.map((s) => ({ id: s.id, uri: uris[s.id] })));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const picker = useShotPicker(async (files) => {
    setBusy(true);
    try {
      // 숨긴(삭제 대기) 장도 서버에는 아직 있으므로 개수에 넣는다 — 10장 초과로 업로드가 거부되지 않게
      setMessage(addShotsMessage(await addShots(userId, itemId, files, mine)));
    } catch {
      setMessage('스크린샷을 저장하지 못했어요. 다시 시도해 주세요');
    } finally {
      setBusy(false);
    }
  });
  // 삭제 대기 장이 자리를 차지하는 동안(5초)은 +를 숨긴다 — 보이는 개수는 9장이어도 아직 10장이다
  const canAdd = picker.supported && !busy && mine.length < SHOT_MAX;

  return (
    <View style={styles.wrap}>
      {picker.element}
      <ShotStrip shots={visible} uris={uris} canAdd={canAdd} onAdd={picker.open} onDelete={pendingDelete.remove} onOpen={viewer.open} />
      {viewer.element}
      {busy ? (
        <ThemedText type="small" themeColor="textSecondary">
          스크린샷을 준비하는 중…
        </ThemedText>
      ) : null}
      {message ? (
        <ThemedText type="small" accessibilityRole="alert">
          {message}
        </ThemedText>
      ) : null}
      {pendingDelete.last ? <UndoToast message="스크린샷을 지웠어요" onUndo={() => pendingDelete.undo(pendingDelete.last!)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
});

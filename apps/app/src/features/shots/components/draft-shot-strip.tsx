import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import type { DisplayShot } from '@/lib/offline-queue/queue';

import { addDrafts, removeDraft, type DraftShot } from '../draft-shots';
import { addShotsMessage, SHOT_MAX } from '../shot-limits';
import { useUndoableDelete } from '../use-undoable-delete';
import { useShotPicker } from './shot-picker';
import { ShotStrip } from './shot-strip';
import { UndoToast } from './undo-toast';

/**
 * 저장 전 스크린샷 상태 (링크 추가 화면). 고른 파일은 저장할 때까지 기기 메모리에만 있다.
 * × 삭제는 상세 화면과 같다(SHOT-01 "삭제는 즉시 반영, 실행 취소 토스트 5초"): 바로 숨기고 5초 뒤 초안에서 뺀다.
 * drafts = 보이는(저장할) 장 — 숨긴 장은 저장하지 않는다.
 */
export function useDraftShots() {
  const [all, setAll] = useState<DraftShot[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  // 바꿀 때마다 핸들러에서 함께 갱신한다 (선택기 콜백이 최신 목록을 보게)
  const latest = useRef<DraftShot[]>([]);
  const update = (next: DraftShot[]) => {
    latest.current = next;
    setAll(next);
  };
  // 초안 키는 이 화면 안에서만 유일하면 된다 (서버 id가 아니다)
  const seq = useRef(0);
  const newKey = () => `draft-${seq.current++}`;
  const pending = useUndoableDelete((key) => update(removeDraft(latest.current, key)));
  const drafts = useMemo(() => all.filter((d) => !pending.hidden.includes(d.key)), [all, pending.hidden]);

  const picker = useShotPicker((files) => {
    // 숨긴(실행 취소 대기) 장도 자리를 차지한다 — 되돌렸을 때 10장을 넘지 않게
    const { drafts: next, skipped } = addDrafts(latest.current, files, 'picked', newKey);
    update(next);
    setMessage(addShotsMessage({ added: files.length - skipped, failed: 0, skipped }));
  });

  function remove(key: string) {
    pending.remove(key);
    setMessage(null);
  }

  return { drafts, canAdd: all.length < SHOT_MAX, message, picker, remove, lastRemoved: pending.last, undo: pending.undo };
}

/**
 * 미리보기 주소 (웹: blob: URL). 초안이 바뀌거나 화면을 떠나면 해제한다.
 * 네이티브(Expo URL 폴리필)는 Blob URL을 만들지 못하고 예외를 던진다 → 그 장은 미리보기 없이(빈 칸) 둔다
 */
function useDraftUris(drafts: readonly DraftShot[]): Record<string, string> {
  const uris = useMemo(() => {
    const out: Record<string, string> = {};
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return out;
    for (const d of drafts) {
      try {
        out[d.key] = URL.createObjectURL(d.file);
      } catch {
        // 미리보기만 없고 저장에는 영향 없음
      }
    }
    return out;
  }, [drafts]);
  useEffect(() => () => Object.values(uris).forEach((u) => URL.revokeObjectURL(u)), [uris]);
  return uris;
}

/** SHOT-01 링크 추가 화면의 스크린샷 칸 — 상세 화면과 같은 줄(ShotStrip)을 쓰되, 장은 아직 업로드 전 초안이다 */
export function DraftShotStrip({ state }: { state: ReturnType<typeof useDraftShots> }) {
  const { drafts, canAdd, message, picker, remove, lastRemoved, undo } = state;
  const uris = useDraftUris(drafts);
  const shots = useMemo<DisplayShot[]>(
    () => drafts.map((d, i) => ({ id: d.key, item_id: '', sort_order: i, storage_path: null, local: false })),
    [drafts],
  );
  if (!picker.supported) return null;
  return (
    <View style={styles.wrap}>
      {picker.element}
      <ShotStrip shots={shots} uris={uris} canAdd={canAdd} onAdd={picker.open} onDelete={remove} />
      {message ? (
        <ThemedText type="small" themeColor="textSecondary" accessibilityRole="alert">
          {message}
        </ThemedText>
      ) : null}
      {lastRemoved ? <UndoToast message="스크린샷을 지웠어요" onUndo={() => undo(lastRemoved)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.one },
});

/**
 * SHOT-01 "삭제는 즉시 반영, 실행 취소 토스트 5초".
 * 지우면 화면에서 바로 숨기고, 5초 안에 [실행 취소]하지 않으면 실제로 지운다(commit).
 * 화면을 떠나거나 앱이 뒤로 가면(탭 닫기·새로고침·홈 버튼) 기다리지 않고 바로 지운다 — 숨긴 장이 다시 나타나지 않게.
 */
import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

export const UNDO_MS = 5_000;

export function useUndoableDelete(commit: (id: string) => void) {
  const [hidden, setHidden] = useState<readonly string[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });

  useEffect(() => {
    const map = timers.current;
    const flushAll = () => {
      for (const [id, t] of map) {
        clearTimeout(t);
        commitRef.current(id);
      }
      map.clear();
      setHidden((h) => (h.length ? [] : h));
    };
    // 앱이 뒤로 가면(웹: 탭 숨김·닫기·새로고침 직전 visibilitychange) 확정
    const appState = AppState.addEventListener('change', (st) => st !== 'active' && flushAll());
    const hasWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWindow) window.addEventListener('pagehide', flushAll);
    return () => {
      appState.remove();
      if (hasWindow) window.removeEventListener('pagehide', flushAll);
      // 떠날 때: 기다리던 삭제를 모두 확정 (언마운트 뒤라 상태는 바꾸지 않는다)
      for (const [id, t] of map) {
        clearTimeout(t);
        commitRef.current(id);
      }
      map.clear();
    };
  }, []);

  function remove(id: string) {
    if (timers.current.has(id)) return;
    setHidden((h) => [...h, id]);
    timers.current.set(
      id,
      setTimeout(() => {
        timers.current.delete(id);
        setHidden((h) => h.filter((x) => x !== id));
        commitRef.current(id);
      }, UNDO_MS),
    );
  }

  function undo(id: string) {
    const t = timers.current.get(id);
    if (!t) return;
    clearTimeout(t);
    timers.current.delete(id);
    setHidden((h) => h.filter((x) => x !== id));
  }

  /** 가장 최근에 지운(아직 확정 전) 장 — 토스트 대상 */
  const last = hidden.length ? hidden[hidden.length - 1] : null;
  return { hidden, last, remove, undo };
}

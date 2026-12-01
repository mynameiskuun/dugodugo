/**
 * SHARE-07 대기열 상태 + 자동 업로드. 화면은 useOfflineQueue로 대기 작업을 읽어 즉시 반영한다.
 * 업로드 시점: 작업 추가 직후, 앱 시작(로그인), 온라인 복귀·앱 활성화, 실패 후 백오프 재시도.
 * 저장소·재연결 신호·타이머를 주입받는 createSync로 만들어 테스트에서 실제 동작을 검증한다.
 */
import { AppState } from 'react-native';
import { create } from 'zustand';

import { drain, type SendResult } from './drain';
import { enqueue, type QueueOp } from './queue';
import { queueStorage } from './storage';
import type { QueueStorage } from './storage-types';

export type SyncState = {
  /** 아직 서버에 반영되지 않은 작업 */
  ops: QueueOp[];
  /** 반영됐지만 서버 목록을 다시 읽기 전인 작업 — 그 사이 화면이 옛 값으로 깜빡이지 않게 계속 반영한다 */
  confirmed: QueueOp[];
  inFlightOpId: string | null;
  hydrated: boolean;
  /** 다시 보내도 실패해 버린 작업 (화면에 알림, 사용자별로 걸러 쓴다) */
  dropped: QueueOp[];
};

export type SyncConfig = {
  userId: string;
  send: (op: QueueOp) => Promise<SendResult>;
  /** 서버 목록 다시 읽기. 끝날 때까지 confirmed를 유지한다 */
  onSynced: () => Promise<unknown>;
};

type Timer = { cancel: () => void };
export type SyncDeps = {
  storage: QueueStorage;
  /** 연결 복구·앱 활성화 신호 구독. 반환값으로 해제 */
  onReconnect?: (cb: () => void) => () => void;
  setTimer?: (fn: () => void, ms: number) => Timer;
  retryDelays?: number[];
};

function defaultReconnect(cb: () => void): () => void {
  const appState = AppState.addEventListener('change', (s) => s === 'active' && cb());
  const hasWindowEvents = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
  if (hasWindowEvents) window.addEventListener('online', cb);
  return () => {
    appState.remove();
    if (hasWindowEvents) window.removeEventListener('online', cb);
  };
}

const defaultTimer = (fn: () => void, ms: number): Timer => {
  const t = setTimeout(fn, ms);
  return { cancel: () => clearTimeout(t) };
};

export function createSync({
  storage,
  onReconnect = defaultReconnect,
  setTimer = defaultTimer,
  retryDelays = [3_000, 10_000, 30_000, 60_000],
}: SyncDeps) {
  const store = create<SyncState>(() => ({ ops: [], confirmed: [], inFlightOpId: null, hydrated: false, dropped: [] }));
  let config: SyncConfig | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  let retryTimer: Timer | null = null;
  let attempt = 0;
  let hydration: Promise<void> | null = null;

  const persist = () => storage.save(store.getState().ops);

  /** 저장된 대기열을 한 번만 불러온다. 불러오기 전에 저장하면 기존 작업을 덮어쓰므로 저장 전에 항상 기다린다 */
  function hydrate(): Promise<void> {
    hydration ??= storage
      .load()
      .catch(() => [])
      .then((stored) => {
        // 불러오는 사이에 추가된 작업을 잃지 않도록 뒤에 붙인다
        store.setState((s) => ({ ops: [...stored, ...s.ops], hydrated: true }));
      });
    return hydration;
  }

  /** 작업 추가 → 저장 → 업로드 시도. 화면은 바로 반영된다 */
  async function addOp(op: QueueOp): Promise<void> {
    store.setState((s) => ({ ops: enqueue(s.ops, op, s.inFlightOpId) }));
    await hydrate();
    await persist();
    void flush();
  }

  /** 반환값: retry로 멈췄는지 */
  async function runOnce(current: SyncConfig): Promise<boolean> {
    const confirmedNow: string[] = [];
    const result = await drain({
      userId: current.userId,
      read: () => store.getState().ops,
      send: current.send,
      setInFlight: (opId) => store.setState({ inFlightOpId: opId }),
      markAttempted: async (opId) => {
        store.setState((s) => ({ ops: s.ops.map((o) => (o.opId === opId ? { ...o, attempted: true } : o)) }));
        await persist();
      },
      remove: async (op, result) => {
        if (result === 'ok') confirmedNow.push(op.opId);
        store.setState((s) => ({
          ops: s.ops.filter((o) => o.opId !== op.opId),
          confirmed: result === 'ok' ? [...s.confirmed, op] : s.confirmed,
        }));
        await persist();
      },
    });
    if (result.dropped.length) store.setState((s) => ({ dropped: [...s.dropped, ...result.dropped] }));
    if (result.sent || result.dropped.length) {
      await current.onSynced().catch(() => {});
      const done = new Set(confirmedNow);
      store.setState((s) => ({ confirmed: s.confirmed.filter((o) => !done.has(o.opId)) }));
    }
    if (result.stoppedForRetry) scheduleRetry();
    else attempt = 0;
    return result.stoppedForRetry;
  }

  function flush(): Promise<void> {
    const current = config;
    if (!current || !store.getState().hydrated) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = runOnce(current)
      .catch(() => false)
      .then((stoppedForRetry) => {
        running = null;
        const rerun = again && !stoppedForRetry; // 연결이 안 되는 중이면 백오프·재연결 신호를 기다린다
        again = false;
        if (rerun) void flush();
      });
    return running;
  }

  function scheduleRetry() {
    if (retryTimer) return;
    const delay = retryDelays[Math.min(attempt, retryDelays.length - 1)];
    attempt += 1;
    retryTimer = setTimer(() => {
      retryTimer = null;
      void flush();
    }, delay);
  }

  function retryNow() {
    retryTimer?.cancel();
    retryTimer = null;
    attempt = 0;
    void flush();
  }

  /** 로그인 사용자 기준으로 동기화 시작. 반환값으로 정리 */
  function start(next: SyncConfig): () => void {
    config = next;
    void hydrate().then(() => flush());
    const unsubscribe = onReconnect(retryNow);
    return () => {
      if (config === next) config = null;
      unsubscribe();
      retryTimer?.cancel();
      retryTimer = null;
    };
  }

  /** 진행 중인 업로드(이어서 도는 것 포함)가 끝날 때까지 기다린다 */
  async function idle(): Promise<void> {
    while (running) await running;
  }

  function dismissDropped(userId: string) {
    store.setState((s) => ({ dropped: s.dropped.filter((o) => o.userId !== userId) }));
  }

  /** 저장된 대기열을 다 불러올 때까지 기다린다 — 그 전에 대기열을 근거로 무언가를 지우면 안 된다 (기기 이미지 정리) */
  function ready(): Promise<void> {
    return hydrate();
  }

  return { store, addOp, flush, start, idle, dismissDropped, ready };
}

const appSync = createSync({ storage: queueStorage });

export const useOfflineQueue = appSync.store;
export const addOp = appSync.addOp;
export const startSync = appSync.start;
export const dismissDropped = appSync.dismissDropped;
export const queueReady = appSync.ready;

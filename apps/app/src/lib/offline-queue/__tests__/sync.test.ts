import 'fake-indexeddb/auto';

import type { Item } from '@/features/items/types';

import type { SendResult } from '../drain';
import { applyOps, type QueueOp } from '../queue';
import { createIndexedDbQueueStorage } from '../storage.web';
import { createSync, type SyncConfig } from '../sync';

// 기대값 출처: PRD SHARE-07 "네트워크 없이 저장 가능. 연결 복구 시 자동 업로드, 중복 생성 없음",
// 10장 4단계 "UI 즉시 반영", docs/testing.md 4장 "업로드 중 연결 끊김 → 재개 후 중복 없음".
// 저장소는 실제 IndexedDB 구현(fake-indexeddb), 네트워크(send)만 대체한다.
// 대체 서버는 DB와 같은 규칙(생성 = on conflict do nothing, 없는 행 수정·삭제 = 0행)으로 동작한다 —
// 실제 DB 동작은 supabase/tests/007 과 __integration__ 테스트가 검증한다.

const U = 'user-a';
let dbSeq = 0;
const newDb = () => `moa-sync-test-${++dbSeq}`;

type Row = { id: string; title: string | null; user: string };

/** 서버 대체 + 연결 상태. online=false면 요청이 서버에 닿지 않는다. dropResponse면 서버엔 반영되고 응답만 끊긴다 */
function fakeServer() {
  const rows = new Map<string, Row>();
  const state = { online: true, dropResponse: false };
  const log: string[] = [];
  const send = async (op: QueueOp): Promise<SendResult> => {
    log.push(`${op.kind}:${op.id}`);
    if (!state.online) return 'retry';
    if (op.kind === 'create' && !rows.has(op.id)) rows.set(op.id, { id: op.id, title: op.data.title ?? null, user: op.userId });
    if (op.kind === 'update' && rows.has(op.id) && 'title' in op.data) rows.get(op.id)!.title = op.data.title ?? null;
    if (op.kind === 'delete') rows.delete(op.id);
    if (state.dropResponse) return 'retry'; // 서버엔 반영됐지만 응답이 끊김 (테스트가 끌 때까지 계속)
    return 'ok';
  };
  return { rows, state, log, send };
}

/** 수동 타이머: 테스트가 직접 실행한다 */
function manualTimers() {
  const pending: { fn: () => void; ms: number; cancelled: boolean }[] = [];
  return {
    setTimer: (fn: () => void, ms: number) => {
      const t = { fn, ms, cancelled: false };
      pending.push(t);
      return { cancel: () => (t.cancelled = true) };
    },
    delays: () => pending.filter((t) => !t.cancelled).map((t) => t.ms),
    runAll: () => {
      const due = pending.splice(0).filter((t) => !t.cancelled);
      due.forEach((t) => t.fn());
    },
  };
}

function manualReconnect() {
  let cb: (() => void) | null = null;
  return {
    onReconnect: (fn: () => void) => {
      cb = fn;
      return () => (cb = null);
    },
    fire: () => cb?.(),
    get subscribed() {
      return cb !== null;
    },
  };
}

const createOp = (id: string, title: string | null = null, userId = U): QueueOp => ({
  opId: `c-${id}-${Math.random()}`,
  kind: 'create',
  id,
  userId,
  at: '2026-12-01T00:00:00.000Z',
  data: { id, url: `https://youtu.be/${id}`, url_raw: null, platform: 'youtube', is_closed: false, title, category_id: null, memo: null },
});
const updateOp = (id: string, title: string): QueueOp => ({ opId: `u-${id}-${Math.random()}`, kind: 'update', id, userId: U, at: '', data: { title } });
const deleteOp = (id: string): QueueOp => ({ opId: `d-${id}-${Math.random()}`, kind: 'delete', id, userId: U, at: '' });

function setup(dbName = newDb()) {
  const storage = createIndexedDbQueueStorage(dbName);
  const timers = manualTimers();
  const reconnect = manualReconnect();
  const sync = createSync({ storage, setTimer: timers.setTimer, onReconnect: reconnect.onReconnect, retryDelays: [3000, 10000] });
  return { storage, timers, reconnect, sync, dbName };
}

function config(server: ReturnType<typeof fakeServer>, onSynced: SyncConfig['onSynced'] = async () => {}): SyncConfig {
  return { userId: U, send: server.send, onSynced };
}

/** 비동기 저장·업로드가 끝날 때까지 */
async function settle(sync: ReturnType<typeof createSync>) {
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 0));
    await sync.idle();
  }
}

describe('SHARE-07 sync — 저장·재시작', () => {
  it('오프라인 저장은 즉시 화면 대기열에 들어가고, 앱을 다시 열어도(새 인스턴스) 남아 있다', async () => {
    const server = fakeServer();
    server.state.online = false;
    const first = setup();
    first.sync.start(config(server));
    await first.sync.addOp(createOp('a', '제주 카페'));
    expect(first.sync.store.getState().ops.map((o) => o.id)).toEqual(['a']);
    await settle(first.sync);

    const reopened = setup(first.dbName);
    reopened.sync.start(config(server));
    await settle(reopened.sync);
    expect(reopened.sync.store.getState().ops.map((o) => o.id)).toEqual(['a']);
    expect(server.rows.size).toBe(0);
  });

  it('불러오기 전에 추가한 작업과 저장돼 있던 작업이 모두 남는다 (덮어쓰기 금지)', async () => {
    const server = fakeServer();
    server.state.online = false;
    const { storage, sync, dbName } = setup();
    await storage.save([createOp('old')]);
    // start 전에 추가 → 불러오기가 끝나기 전 상태
    const adding = sync.addOp(createOp('new'));
    sync.start(config(server));
    await adding;
    await settle(sync);
    expect((await createIndexedDbQueueStorage(dbName).load()).map((o) => o.id)).toEqual(['old', 'new']);
  });
});

describe('SHARE-07 sync — 자동 업로드', () => {
  it('연결이 없으면 재시도를 예약하고, 예약 시각에 다시 보내 업로드된다 (행 1개)', async () => {
    const server = fakeServer();
    server.state.online = false;
    const { sync, timers } = setup();
    const synced = jest.fn(async () => {});
    sync.start(config(server, synced));
    await sync.addOp(createOp('a', '제주 카페'));
    await settle(sync);
    expect(timers.delays()).toEqual([3000]);

    server.state.online = true;
    timers.runAll();
    await settle(sync);
    expect(sync.store.getState().ops).toEqual([]);
    expect([...server.rows.values()]).toEqual([{ id: 'a', title: '제주 카페', user: U }]);
    expect(synced).toHaveBeenCalledTimes(1);
  });

  it('계속 실패하면 재시도 간격이 늘어난다', async () => {
    const server = fakeServer();
    server.state.online = false;
    const { sync, timers } = setup();
    sync.start(config(server));
    await sync.addOp(createOp('a'));
    await settle(sync);
    timers.runAll();
    await settle(sync);
    expect(timers.delays()).toEqual([10000]);
  });

  it('온라인 복귀·앱 활성화 신호가 오면 기다리지 않고 바로 보낸다', async () => {
    const server = fakeServer();
    server.state.online = false;
    const { sync, timers, reconnect } = setup();
    sync.start(config(server));
    await sync.addOp(createOp('a'));
    await settle(sync);

    server.state.online = true;
    reconnect.fire();
    await settle(sync);
    expect(server.rows.has('a')).toBe(true);
    expect(timers.delays()).toEqual([]); // 예약돼 있던 재시도는 취소
  });

  it('로그아웃(정리) 후에는 재연결 신호를 듣지 않는다', async () => {
    const { sync, reconnect } = setup();
    const stop = sync.start(config(fakeServer()));
    expect(reconnect.subscribed).toBe(true);
    stop();
    expect(reconnect.subscribed).toBe(false);
  });

  it('다른 사용자의 작업은 올리지 않는다', async () => {
    const server = fakeServer();
    const { sync } = setup();
    sync.start(config(server));
    await sync.addOp(createOp('theirs', 'B', 'user-b'));
    await settle(sync);
    expect(server.rows.size).toBe(0);
    expect(sync.store.getState().ops.map((o) => o.userId)).toEqual(['user-b']);
  });
});

describe('SHARE-07 sync — 업로드 중 변경 (유실 방지)', () => {
  it('생성 전송 중에 한 수정은 합쳐지지 않고 이어서 반영된다', async () => {
    const server = fakeServer();
    const { sync } = setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slowSend = async (op: QueueOp) => {
      if (op.kind === 'create') await gate;
      return server.send(op);
    };
    sync.start({ userId: U, send: slowSend, onSynced: async () => {} });
    await sync.addOp(createOp('a', '처음 제목'));
    await new Promise((r) => setTimeout(r, 0));
    expect(sync.store.getState().inFlightOpId).not.toBeNull();

    await sync.addOp(updateOp('a', '전송 중 수정'));
    release();
    await settle(sync);
    expect(server.rows.get('a')?.title).toBe('전송 중 수정');
    expect(sync.store.getState().ops).toEqual([]);
  });

  it('수정 전송 중에 한 다른 수정도 반영된다 (전송 중인 수정에 합쳐졌다가 함께 지워지지 않음)', async () => {
    const server = fakeServer();
    server.rows.set('a', { id: 'a', title: '서버 제목', user: U });
    const { sync } = setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const slowSend = async (op: QueueOp) => {
      if (op.kind === 'update' && 'title' in op.data && op.data.title === '첫 수정') await gate;
      return server.send(op);
    };
    sync.start({ userId: U, send: slowSend, onSynced: async () => {} });
    await sync.addOp(updateOp('a', '첫 수정'));
    await new Promise((r) => setTimeout(r, 0));
    expect(sync.store.getState().inFlightOpId).not.toBeNull();

    await sync.addOp(updateOp('a', '전송 중 두 번째 수정'));
    release();
    await settle(sync);
    expect(server.rows.get('a')?.title).toBe('전송 중 두 번째 수정');
    expect(sync.store.getState().ops).toEqual([]);
  });

  it('생성이 서버에 닿고 응답만 끊긴 뒤 한 수정도 반영된다 (재전송 무시로 사라지지 않음)', async () => {
    const server = fakeServer();
    server.state.dropResponse = true;
    const { sync, timers } = setup();
    sync.start(config(server));
    await sync.addOp(createOp('a', '처음 제목'));
    await settle(sync);
    expect(server.rows.get('a')?.title).toBe('처음 제목'); // 서버엔 반영됨, 클라이언트는 모름

    expect(sync.store.getState().ops).toEqual([expect.objectContaining({ kind: 'create', attempted: true })]);
    await sync.addOp(updateOp('a', '끊긴 뒤 수정'));
    await settle(sync);
    server.state.dropResponse = false;
    timers.runAll();
    await settle(sync);
    expect(server.rows.get('a')?.title).toBe('끊긴 뒤 수정');
    expect(server.rows.size).toBe(1);
  });

  it('생성이 서버에 닿고 응답만 끊긴 뒤 삭제하면 서버에서도 지워진다 (되살아남 방지)', async () => {
    const server = fakeServer();
    server.state.dropResponse = true;
    const { sync, timers } = setup();
    sync.start(config(server));
    await sync.addOp(createOp('a', '지울 항목'));
    await settle(sync);
    expect(server.rows.has('a')).toBe(true);

    await sync.addOp(deleteOp('a'));
    await settle(sync);
    server.state.dropResponse = false;
    timers.runAll();
    await settle(sync);
    expect(server.rows.has('a')).toBe(false);
  });

  it('보낸 적 없는 생성 + 삭제는 서버에 아무 요청도 보내지 않는다', async () => {
    const server = fakeServer();
    server.state.online = false;
    const { sync } = setup();
    // 시작 전(업로드 전)에 생성·삭제
    await sync.addOp(createOp('a'));
    await sync.addOp(deleteOp('a'));
    server.state.online = true;
    sync.start(config(server));
    await settle(sync);
    expect(server.log).toEqual([]);
  });
});

describe('SHARE-07 sync — 업로드 직후 화면 유지 (UI 즉시 반영의 일관성)', () => {
  it('업로드가 끝나고 서버 목록을 다시 읽는 동안에도 항목이 계속 보인다', async () => {
    const server = fakeServer();
    const { sync } = setup();
    let finishRefetch!: () => void;
    const refetch = new Promise<void>((r) => (finishRefetch = r));
    sync.start(config(server, () => refetch));
    await sync.addOp(createOp('a', '제주 카페'));
    await new Promise((r) => setTimeout(r, 10));

    // 대기열에서는 빠졌지만 서버 목록(아직 옛 목록 = 빈 목록)을 다시 읽기 전
    const s = sync.store.getState();
    expect(s.ops).toEqual([]);
    const shown: Item[] = applyOps([], [...s.confirmed, ...s.ops], U);
    expect(shown.map((i) => i.title)).toEqual(['제주 카페']);

    finishRefetch();
    await settle(sync);
    expect(sync.store.getState().confirmed).toEqual([]);
  });
});

describe('SHARE-07 sync — 저장 실패 알림', () => {
  it('버린 작업은 사용자별로 알리고, 닫으면 그 사용자 것만 지운다', async () => {
    const { sync } = setup();
    const dropSend = async () => 'drop' as const;
    sync.start({ userId: U, send: dropSend, onSynced: async () => {} });
    await sync.addOp(createOp('a'));
    await settle(sync);
    sync.store.setState((st) => ({ dropped: [...st.dropped, { ...createOp('x', null, 'user-b') }] }));
    expect(sync.store.getState().dropped.map((o) => o.userId).sort()).toEqual(['user-a', 'user-b']);

    sync.dismissDropped(U);
    expect(sync.store.getState().dropped.map((o) => o.userId)).toEqual(['user-b']);
  });
});

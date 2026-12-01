import { drain, type SendResult } from '../drain';
import type { QueueOp } from '../queue';

// 기대값 출처: PRD SHARE-07 "연결 복구 시 자동 업로드, 중복 생성 없음", docs/testing.md 4장
// "업로드 중 연결 끊김 → 재개 후 중복 없음". 네트워크(send)만 대체하고 대기열 상태를 검증한다.
// 실제 DB에서의 멱등성은 supabase/tests/007_items_m2.test.sql 과 __integration__ 테스트가 검증한다.

const U = 'user-a';
const op = (id: string, kind: 'create' | 'update' | 'delete' = 'delete', userId = U): QueueOp =>
  kind === 'delete'
    ? { opId: `op-${id}`, kind, id, userId, at: 'x' }
    : kind === 'update'
      ? { opId: `op-${id}`, kind, id, userId, at: 'x', data: { title: id } }
      : {
          opId: `op-${id}`,
          kind,
          id,
          userId,
          at: 'x',
          data: { id, url: null, url_raw: null, platform: null, is_closed: false, title: id, category_id: null, memo: null },
        };

/** 메모리 대기열 + 상황별 응답을 돌려주는 send */
function harness(initial: QueueOp[], responses: Record<string, (SendResult | Error)[]>) {
  let queue = [...initial];
  const sent: string[] = [];
  const inFlight: (string | null)[] = [];
  return {
    get queue() {
      return queue;
    },
    sent,
    inFlight,
    run: () =>
      drain({
        userId: U,
        read: () => queue,
        setInFlight: (id) => inFlight.push(id),
        markAttempted: (opId) => {
          queue = queue.map((o) => (o.opId === opId ? { ...o, attempted: true } : o));
        },
        remove: ({ opId }) => {
          queue = queue.filter((o) => o.opId !== opId);
        },
        send: async (o) => {
          sent.push(o.id);
          const next = responses[o.id]?.shift() ?? 'ok';
          if (next instanceof Error) throw next;
          return next;
        },
      }),
  };
}

describe('SHARE-07 drain', () => {
  it('모두 성공: 순서대로 보내고 대기열이 빈다', async () => {
    const h = harness([op('a'), op('b'), op('c')], {});
    const result = await h.run();
    expect(h.sent).toEqual(['a', 'b', 'c']);
    expect(h.queue).toEqual([]);
    expect(result).toEqual({ sent: 3, dropped: [], stoppedForRetry: false });
  });

  it('오프라인(retry): 첫 작업에서 멈추고 아무것도 지우지 않는다 (순서 보존)', async () => {
    const h = harness([op('a'), op('b')], { a: ['retry'] });
    const result = await h.run();
    expect(h.sent).toEqual(['a']);
    expect(h.queue.map((o) => o.id)).toEqual(['a', 'b']);
    expect(result.stoppedForRetry).toBe(true);
  });

  it('연결 복구 후 다시 돌리면 남은 작업을 이어서 보낸다', async () => {
    const h = harness([op('a'), op('b')], { a: ['retry', 'ok'] });
    await h.run();
    const second = await h.run();
    expect(h.sent).toEqual(['a', 'a', 'b']);
    expect(h.queue).toEqual([]);
    expect(second).toEqual({ sent: 2, dropped: [], stoppedForRetry: false });
  });

  it('업로드 도중 연결이 끊겨 예외가 나면 retry로 취급해 작업을 남긴다', async () => {
    const h = harness([op('a', 'create')], { a: [new TypeError('Failed to fetch')] });
    const result = await h.run();
    expect(h.queue.map((o) => o.id)).toEqual(['a']);
    expect(result.stoppedForRetry).toBe(true);
  });

  it('재전송 대상은 같은 작업(같은 UUID) 그대로다 — 새 id를 만들지 않는다', async () => {
    const original = op('a', 'create');
    const seen: QueueOp[] = [];
    let queue = [original];
    let calls = 0;
    const run = () =>
      drain({
        userId: U,
        read: () => queue,
        setInFlight: () => {},
        markAttempted: (opId) => {
          queue = queue.map((o) => (o.opId === opId ? { ...o, attempted: true } : o));
        },
        remove: ({ opId }) => {
          queue = queue.filter((o) => o.opId !== opId);
        },
        send: async (o) => {
          seen.push(o);
          calls += 1;
          return calls === 1 ? 'retry' : 'ok';
        },
      });
    await run();
    await run();
    expect(seen).toHaveLength(2);
    expect(seen[1]).toEqual(seen[0]);
    // 내용(id·데이터)은 원본 그대로, 보낸 적 있다는 표시만 붙는다
    expect(seen[1]).toEqual({ ...original, attempted: true });
  });

  it('보내기 전에 attempted 표시를 하고, retry로 남은 작업에도 표시가 유지된다 (이후 수정을 합치지 않게)', async () => {
    const h = harness([op('a', 'create')], { a: ['retry'] });
    await h.run();
    expect(h.queue).toEqual([expect.objectContaining({ id: 'a', attempted: true })]);
  });

  it('영구 실패(drop): 그 작업만 빼고 다음 작업을 계속 보낸다', async () => {
    const h = harness([op('a'), op('bad'), op('c')], { bad: ['drop'] });
    const result = await h.run();
    expect(h.sent).toEqual(['a', 'bad', 'c']);
    expect(h.queue).toEqual([]);
    expect(result.sent).toBe(2);
    expect(result.dropped.map((o) => o.id)).toEqual(['bad']);
  });

  it('다른 사용자의 작업은 보내지 않고 남겨 둔다 (계정 전환 시 남의 계정으로 업로드 금지)', async () => {
    const h = harness([op('mine'), op('theirs', 'delete', 'user-b')], {});
    await h.run();
    expect(h.sent).toEqual(['mine']);
    expect(h.queue.map((o) => o.id)).toEqual(['theirs']);
  });

  it('전송 중 표시: 보내는 동안 opId, 끝나면 null', async () => {
    const h = harness([op('a')], {});
    await h.run();
    expect(h.inFlight).toEqual(['op-a', null]);
  });

  it('전송 중에 추가된 작업도 같은 실행에서 이어서 보낸다', async () => {
    let queue: QueueOp[] = [op('a')];
    const sent: string[] = [];
    await drain({
      userId: U,
      read: () => queue,
      setInFlight: () => {},
      markAttempted: (opId) => {
          queue = queue.map((o) => (o.opId === opId ? { ...o, attempted: true } : o));
        },
        remove: ({ opId }) => {
        queue = queue.filter((o) => o.opId !== opId);
      },
      send: async (o) => {
        sent.push(o.id);
        if (o.id === 'a') queue = [...queue, op('b')];
        return 'ok';
      },
    });
    expect(sent).toEqual(['a', 'b']);
    expect(queue).toEqual([]);
  });
});

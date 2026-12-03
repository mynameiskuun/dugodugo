/// <reference types="node" />
/**
 * 실제 로컬 Supabase(API + RLS)로 SHARE-07 대기열 전송을 검증한다. DB·RLS는 모킹하지 않는다 (docs/testing.md T-6).
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { drain } from '../../../lib/offline-queue/drain';
import { enqueue, type QueueOp } from '../../../lib/offline-queue/queue';
import type { Database } from '../../../lib/supabase/database.types';
import { sendOp } from '../item-remote';

type Client = SupabaseClient<Database>;

const repoRoot = join(__dirname, '../../../../../..');
const status = (() => {
  const res = spawnSync('pnpm exec supabase status -o json', { cwd: repoRoot, encoding: 'utf8', shell: true });
  const out = res.stdout ?? '';
  const json = out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1);
  if (!json) throw new Error('로컬 Supabase가 실행 중이 아닙니다. pnpm db:start 후 다시 실행하세요.');
  return JSON.parse(json) as { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };
})();

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(status.API_URL, status.SECRET_KEY, noSession);

type TestUser = { id: string; client: Client };
const users: string[] = [];

async function makeUser(slug: string, label: string): Promise<TestUser> {
  const email = `m2-${slug}-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const profile = await client.from('profiles').insert({ id: data.user.id, display_name: label, avatar_color: '#208AEF' });
  if (profile.error) throw profile.error;
  return { id: data.user.id, client };
}

let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  a = await makeUser('a', '사용자A');
  b = await makeUser('b', '사용자B');
});

afterAll(async () => {
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`); // 조용히 남지 않게
  }
});

const createOp = (userId: string, over: Partial<Extract<QueueOp, { kind: 'create' }>['data']> = {}) => {
  const id = randomUUID();
  return {
    opId: randomUUID(),
    kind: 'create',
    id,
    userId,
    at: new Date().toISOString(),
    data: {
      id,
      url: 'https://www.youtube.com/watch?v=abc',
      url_raw: 'https://youtu.be/abc',
      platform: 'youtube',
      is_closed: false,
      title: '제주 카페',
      category_id: null,
      memo: null,
      ...over,
    },
  } satisfies QueueOp;
};

async function row(id: string) {
  const { data, error } = await admin.from('items').select('*').eq('id', id);
  if (error) throw error;
  return data;
}

describe('SHARE-07 sendOp (실제 로컬 Supabase)', () => {
  it('생성: 클라이언트 UUID로 저장되고 소유자는 로그인 사용자', async () => {
    const op = createOp(a.id);
    expect(await sendOp(a.client, op)).toBe('ok');
    const rows = await row(op.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: a.id, title: '제주 카페', status: 'ready', platform: 'youtube' });
  });

  it('업로드 중 응답이 끊겨 같은 작업을 다시 보내도 행은 1개, 먼저 저장된 값 유지', async () => {
    const op = createOp(a.id);
    expect(await sendOp(a.client, op)).toBe('ok');
    expect(await sendOp(a.client, { ...op, data: { ...op.data, title: '재전송 값' } })).toBe('ok');
    const rows = await row(op.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe('제주 카페');
  });

  it('ITEM-02: 제목 없이 저장하면 pending', async () => {
    const op = createOp(a.id, { title: null });
    expect(await sendOp(a.client, op)).toBe('ok');
    expect((await row(op.id))[0]).toMatchObject({ title: null, status: 'pending' });
  });

  it('오프라인 동안 삭제된 카테고리를 가리키면 미분류로 저장된다 (항목을 잃지 않음)', async () => {
    const op = createOp(a.id, { category_id: randomUUID() });
    expect(await sendOp(a.client, op)).toBe('ok');
    expect((await row(op.id))[0]).toMatchObject({ category_id: null, title: '제주 카페' });
  });

  it('수정에서도: 오프라인 동안 삭제된 카테고리를 고른 수정은 미분류로, 제목·메모는 반영된다', async () => {
    const op = createOp(a.id);
    await sendOp(a.client, op);
    const edit = {
      opId: randomUUID(),
      kind: 'update',
      id: op.id,
      userId: a.id,
      at: '',
      data: { title: '오프라인 수정', memo: '메모도', category_id: randomUUID() },
    } satisfies QueueOp;
    expect(await sendOp(a.client, edit)).toBe('ok');
    expect((await row(op.id))[0]).toMatchObject({ title: '오프라인 수정', memo: '메모도', category_id: null });
  });

  it('ITEM-06: 카테고리·메모 수정이 반영된다 (본인 카테고리)', async () => {
    const { data: cats } = await a.client.from('categories').select('id, name').eq('name', '맛집');
    const op = createOp(a.id);
    await sendOp(a.client, op);
    const edit = { opId: randomUUID(), kind: 'update', id: op.id, userId: a.id, at: '', data: { category_id: cats![0].id, memo: '웨이팅 30분' } } satisfies QueueOp;
    expect(await sendOp(a.client, edit)).toBe('ok');
    expect((await row(op.id))[0]).toMatchObject({ category_id: cats![0].id, memo: '웨이팅 30분' });
  });

  it('제약 위반(제목 61자)은 drop — 다시 보내도 실패하므로 대기열에서 뺀다', async () => {
    const op = createOp(a.id, { title: '가'.repeat(61) });
    expect(await sendOp(a.client, op)).toBe('drop');
    expect(await row(op.id)).toEqual([]);
  });

  it('서버에 닿지 않으면 retry', async () => {
    const offline = createClient<Database>('http://127.0.0.1:9', status.PUBLISHABLE_KEY, noSession);
    expect(await sendOp(offline, createOp(a.id))).toBe('retry');
  });

  it('ITEM-06: 수정이 반영된다', async () => {
    const op = createOp(a.id);
    await sendOp(a.client, op);
    const edit = { opId: randomUUID(), kind: 'update', id: op.id, userId: a.id, at: '', data: { title: '성수 카페' } } satisfies QueueOp;
    expect(await sendOp(a.client, edit)).toBe('ok');
    expect((await row(op.id))[0]).toMatchObject({ title: '성수 카페' });
  });

  it('RECORD-01 삭제 전에 기기에 쌓인 작업(없어진 is_done·done_at 포함)도 나머지 수정은 반영된다', async () => {
    const op = createOp(a.id);
    // 업데이트 전 앱이 저장해 둔 작업 모양 (지금 타입에는 없는 필드)
    const old = { ...op, data: { ...op.data, is_done: true, done_at: '2026-12-01T01:00:00.000Z' } } as QueueOp;
    expect(await sendOp(a.client, old)).toBe('ok');
    const edit = { opId: randomUUID(), kind: 'update', id: op.id, userId: a.id, at: '', data: { memo: '예전 대기 작업', is_done: false, done_at: null } } as QueueOp;
    expect(await sendOp(a.client, edit)).toBe('ok');
    const onlyRemoved = { opId: randomUUID(), kind: 'update', id: op.id, userId: a.id, at: '', data: { is_done: true, done_at: '2026-12-01T01:00:00.000Z' } } as QueueOp;
    expect(await sendOp(a.client, onlyRemoved)).toBe('ok');
    expect((await row(op.id))[0]).toMatchObject({ id: op.id, memo: '예전 대기 작업' });
  });

  it('ITEM-07: 삭제 후 같은 삭제를 다시 보내도 ok (재전송 안전)', async () => {
    const op = createOp(a.id);
    await sendOp(a.client, op);
    const del = { opId: randomUUID(), kind: 'delete', id: op.id, userId: a.id, at: '' } satisfies QueueOp;
    expect(await sendOp(a.client, del)).toBe('ok');
    expect(await sendOp(a.client, del)).toBe('ok');
    expect(await row(op.id)).toEqual([]);
  });

  it('CLIP-04: 링크 없는 아이템에 링크를 연결하면 url·플랫폼·폐쇄형 여부가 서버에 반영된다, 다른 사용자는 못 바꾼다', async () => {
    const op = createOp(a.id, { url: null, url_raw: null, platform: null, is_closed: false });
    await sendOp(a.client, op);
    const link = {
      opId: randomUUID(),
      kind: 'update',
      id: op.id,
      userId: a.id,
      at: '',
      data: { url: 'https://vm.tiktok.com/ZMabc/', url_raw: 'https://vm.tiktok.com/ZMabc/', platform: 'tiktok', is_closed: true },
    } satisfies QueueOp;
    expect(await sendOp(b.client, { ...link, userId: b.id })).toBe('ok'); // RLS: 0행
    expect((await row(op.id))[0]).toMatchObject({ url: null, platform: null });
    expect(await sendOp(a.client, link)).toBe('ok');
    expect((await row(op.id))[0]).toMatchObject({ url: 'https://vm.tiktok.com/ZMabc/', platform: 'tiktok', is_closed: true });
  });

  it('부정: 다른 사용자는 A의 항목을 수정·삭제할 수 없다 (RLS)', async () => {
    const op = createOp(a.id);
    await sendOp(a.client, op);
    await sendOp(b.client, { opId: randomUUID(), kind: 'update', id: op.id, userId: b.id, at: '', data: { title: '탈취' } });
    await sendOp(b.client, { opId: randomUUID(), kind: 'delete', id: op.id, userId: b.id, at: '' });
    expect((await row(op.id))[0]).toMatchObject({ user_id: a.id, title: '제주 카페' });
  });

  it('부정: 다른 사용자가 같은 UUID로 생성해도 A의 항목이 바뀌지 않는다', async () => {
    const op = createOp(a.id);
    await sendOp(a.client, op);
    await sendOp(b.client, { ...op, userId: b.id, data: { ...op.data, title: 'B 덮어쓰기' } });
    expect((await row(op.id))[0]).toMatchObject({ user_id: a.id, title: '제주 카페' });
  });
});

describe('SHARE-07 생성 응답이 끊긴 뒤의 변경 (enqueue + drain + 실제 로컬 Supabase)', () => {
  /** 서버에는 반영되지만 응답을 못 받은 것처럼 retry를 돌려주는 send */
  const lostResponse = (client: Client) => async (op: QueueOp) => {
    await sendOp(client, op);
    return 'retry' as const;
  };

  async function runDrain(queue: { ops: QueueOp[] }, send: (op: QueueOp) => Promise<'ok' | 'retry' | 'drop'>) {
    return drain({
      userId: a.id,
      read: () => queue.ops,
      send,
      setInFlight: () => {},
      markAttempted: (opId) => {
        queue.ops = queue.ops.map((o) => (o.opId === opId ? { ...o, attempted: true } : o));
      },
      remove: ({ opId }) => {
        queue.ops = queue.ops.filter((o) => o.opId !== opId);
      },
    });
  }

  it('응답이 끊긴 생성 뒤의 수정이 서버에 반영된다', async () => {
    const c = createOp(a.id, { title: '처음 제목' });
    const queue = { ops: [c] as QueueOp[] };
    await runDrain(queue, lostResponse(a.client));
    expect((await row(c.id))[0].title).toBe('처음 제목'); // 서버엔 있음, 대기열에도 남음

    queue.ops = enqueue(queue.ops, { opId: randomUUID(), kind: 'update', id: c.id, userId: a.id, at: '', data: { title: '끊긴 뒤 수정' } });
    expect(await runDrain(queue, (op) => sendOp(a.client, op))).toMatchObject({ stoppedForRetry: false });
    expect(queue.ops).toEqual([]);
    const rows = await row(c.id);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe('끊긴 뒤 수정');
  });

  it('응답이 끊긴 생성 뒤에 삭제하면 서버에서도 지워진다 (다시 읽어도 되살아나지 않음)', async () => {
    const c = createOp(a.id, { title: '지울 항목' });
    const queue = { ops: [c] as QueueOp[] };
    await runDrain(queue, lostResponse(a.client));
    expect(await row(c.id)).toHaveLength(1);

    queue.ops = enqueue(queue.ops, { opId: randomUUID(), kind: 'delete', id: c.id, userId: a.id, at: '' });
    await runDrain(queue, (op) => sendOp(a.client, op));
    expect(queue.ops).toEqual([]);
    expect(await row(c.id)).toEqual([]);
  });
});

describe('SHARE-07 오프라인 → 연결 복구 (drain + 실제 로컬 Supabase)', () => {
  it('오프라인에서 쌓인 생성·수정·삭제가 복구 후 순서대로 반영되고 중복이 없다', async () => {
    const keep = createOp(a.id, { title: null });
    const gone = createOp(a.id);
    let queue: QueueOp[] = [
      keep,
      gone,
      { opId: randomUUID(), kind: 'update', id: keep.id, userId: a.id, at: '', data: { title: '오프라인에서 붙인 제목' } },
      { opId: randomUUID(), kind: 'delete', id: gone.id, userId: a.id, at: '' },
    ];
    const deps = (client: Client) => ({
      userId: a.id,
      read: () => queue,
      setInFlight: () => {},
      markAttempted: (opId: string) => {
        queue = queue.map((o) => (o.opId === opId ? { ...o, attempted: true } : o));
      },
      remove: ({ opId }: QueueOp) => {
        queue = queue.filter((o) => o.opId !== opId);
      },
      send: (op: QueueOp) => sendOp(client, op),
    });

    const offline = createClient<Database>('http://127.0.0.1:9', status.PUBLISHABLE_KEY, noSession);
    expect(await drain(deps(offline))).toMatchObject({ sent: 0, stoppedForRetry: true });
    expect(queue).toHaveLength(4);
    expect(await row(keep.id)).toEqual([]);

    expect(await drain(deps(a.client))).toEqual({ sent: 4, dropped: [], stoppedForRetry: false });
    expect(queue).toEqual([]);
    const kept = await row(keep.id);
    expect(kept).toHaveLength(1);
    expect(kept[0]).toMatchObject({ title: '오프라인에서 붙인 제목', status: 'ready' });
    expect(await row(gone.id)).toEqual([]);
  });
});

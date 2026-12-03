/// <reference types="node" />
/**
 * M8 발송 → 실제 로컬 Supabase(DB + pg 함수 + Edge Function dispatch_notifications) + 가짜 푸시 서비스(이 테스트의 http 서버).
 * DB는 모킹하지 않는다. 푸시 서비스만 가짜 — 브라우저처럼 받은 본문을 직접 복호화해 내용까지 확인한다.
 * 기대값: REM-03(발송 후 fired), REM-04(같은 알림 1회), REM-05(탭 → /items/[id]), NOTE-10(묶음 문구·노트별 끄기).
 * 실행: pnpm db:start 후 pnpm test:integration (supabase/functions/.env 에 PUSH_ALLOW_HTTP_ENDPOINTS=true — pnpm env:local이 넣는다)
 * pg_cron도 1분마다 같은 함수를 부르므로 "이 호출이 보냈다"가 아니라 "가짜 푸시 서비스가 몇 번 받았나"로 단언한다.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { todayIn } from '../reminder-rules';

/** 'YYYY-MM-DD' + n일 */
const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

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
const DISPATCH_URL = `${status.API_URL}/functions/v1/dispatch_notifications`;
const LOCAL_DISPATCH_SECRET = 'local-dispatch-secret'; // supabase/seed.sql·scripts/env-local.mjs의 로컬 테스트 값

// ── 가짜 푸시 서비스 ───────────────────────────────────────────
type Received = { path: string; headers: Record<string, string | string[] | undefined>; body: Buffer };
const received: Received[] = [];
const statusByPath = new Map<string, number>();
let server: Server;
let pushBase = '';

/** 브라우저 쪽 구독 (RFC 8291 복호화 키) */
function browser() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return { ecdh, auth, p256dh: ecdh.getPublicKey().toString('base64url'), authB64: auth.toString('base64url') };
}

function decrypt(body: Buffer, b: ReturnType<typeof browser>) {
  const salt = body.subarray(0, 16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const cipher = body.subarray(21 + idlen);
  const ikm = Buffer.from(
    hkdfSync('sha256', b.ecdh.computeSecret(asPublic), b.auth, Buffer.concat([Buffer.from('WebPush: info\0'), b.ecdh.getPublicKey(), asPublic]), 32),
  );
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const padded = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  return JSON.parse(padded.subarray(0, padded.length - 1).toString('utf8'));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const receivedAt = (path: string) => received.filter((r) => r.path === path);

/** 발송 함수를 한 번 부르고(크론과 겹쳐도 됨) 그 경로로 n건 올 때까지 기다린다 */
async function dispatchAndWait(path: string, n: number, timeoutMs = 8000) {
  const res = await fetch(DISPATCH_URL, { method: 'POST', headers: { 'x-dispatch-secret': LOCAL_DISPATCH_SECRET } });
  expect(res.status).toBe(200);
  const until = Date.now() + timeoutMs;
  while (receivedAt(path).length < n && Date.now() < until) await sleep(200);
  return receivedAt(path);
}

/** 발송 함수를 부르고 잠깐 기다린 뒤 그 경로로 받은 건수 */
async function dispatchThenCount(path: string, waitMs = 1500) {
  const res = await fetch(DISPATCH_URL, { method: 'POST', headers: { 'x-dispatch-secret': LOCAL_DISPATCH_SECRET } });
  expect(res.status).toBe(200);
  await sleep(waitMs);
  return receivedAt(path).length;
}

// ── 사용자 ─────────────────────────────────────────────────────
const users: string[] = [];
async function makeUser(name: string) {
  const email = `dispatch-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client: Client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const p = await client.from('profiles').insert({ id: data.user.id, display_name: name, avatar_color: '#208AEF' });
  if (p.error) throw p.error;
  return { id: data.user.id, client };
}

/** 사용자가 자기 브라우저 구독을 등록한다 (앱과 같은 경로: RLS push_tokens_own) */
async function subscribe(u: { id: string; client: Client }, path: string) {
  const b = browser();
  const { error } = await u.client
    .from('push_tokens')
    .upsert({ user_id: u.id, token: `${pushBase}${path}`, platform: 'web', p256dh: b.p256dh, auth: b.authB64 });
  if (error) throw error;
  return b;
}

beforeAll(async () => {
  server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const path = req.url ?? '';
      received.push({ path, headers: req.headers, body: Buffer.concat(chunks) });
      res.statusCode = statusByPath.get(path) ?? 201;
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '0.0.0.0', r));
  // Edge Function은 Docker 안에서 돈다 → 호스트는 host.docker.internal
  pushBase = `http://host.docker.internal:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  server.closeAllConnections(); // keep-alive 연결이 남아 close가 끝나지 않는 것 방지
  await new Promise<void>((r) => server.close(() => r()));
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

describe('dispatch_notifications 호출 권한', () => {
  it('비밀값이 없거나 틀리면 401, 아무것도 가져가지 않는다', async () => {
    const none = await fetch(DISPATCH_URL, { method: 'POST' });
    expect(none.status).toBe(401);
    const wrong = await fetch(DISPATCH_URL, { method: 'POST', headers: { 'x-dispatch-secret': 'nope' } });
    expect(wrong.status).toBe(401);
  });
});

describe('REM-03·04·05 게시물 알림 발송', () => {
  it('발송 시각이 지난 날짜 알림 → 구독한 브라우저가 1회 받고(제목·탭 경로), fired·sent_at 기록. 다시 돌아도 다시 안 감', async () => {
    const a = await makeUser('알림A');
    const b = await subscribe(a, `/push/${randomUUID()}`);
    const path = new URL((await a.client.from('push_tokens').select('token').single()).data!.token).pathname;

    const item = await a.client.from('items').insert({ user_id: a.id, title: '성수 카페' }).select('id').single();
    if (item.error) throw item.error;
    const today = new Date().toISOString().slice(0, 10);
    // 정시가 지난 상태를 만든다 (set_reminder는 과거를 거부하므로 서버 권한으로 직접)
    const rem = await admin
      .from('reminders')
      .insert({ item_id: item.data.id, user_id: a.id, type: 'date', target_date: today, lead_days: 0, next_fire_at: new Date(Date.now() - 60_000).toISOString() })
      .select('id')
      .single();
    if (rem.error) throw rem.error;

    const got = await dispatchAndWait(path, 1);
    expect(got).toHaveLength(1);
    expect(got[0].headers['content-encoding']).toBe('aes128gcm');
    expect(String(got[0].headers.authorization)).toMatch(/^vapid t=.+, k=.+$/);
    expect(decrypt(got[0].body, b)).toMatchObject({ title: '성수 카페', url: `/items/${item.data.id}`, tag: `item-${item.data.id}` });

    const after = await admin.from('reminders').select('fired').eq('id', rem.data.id).single();
    expect(after.data?.fired).toBe(true);
    const deliveries = await admin.from('reminder_deliveries').select('sent_at, user_id, item_id').eq('reminder_id', rem.data.id);
    expect(deliveries.data).toHaveLength(1);
    expect(deliveries.data?.[0]).toMatchObject({ user_id: a.id, item_id: item.data.id });
    expect(deliveries.data?.[0].sent_at).not.toBeNull();

    expect(await dispatchThenCount(path)).toBe(1); // REM-04
  });

  it('반복 알림: 1회 발송 후 다음 미래 시각으로 넘어가고 같은 회차는 다시 안 감', async () => {
    const a = await makeUser('반복A');
    await subscribe(a, `/push/${randomUUID()}`);
    const path = new URL((await a.client.from('push_tokens').select('token').single()).data!.token).pathname;
    const item = await a.client.from('items').insert({ user_id: a.id, title: '전시회' }).select('id').single();
    if (item.error) throw item.error;
    const rem = await admin
      .from('reminders')
      .insert({ item_id: item.data.id, user_id: a.id, type: 'repeat', every_days: 7, next_fire_at: new Date(Date.now() - 60_000).toISOString() })
      .select('id')
      .single();
    if (rem.error) throw rem.error;

    expect(await dispatchAndWait(path, 1)).toHaveLength(1);
    const after = await admin.from('reminders').select('fired, next_fire_at').eq('id', rem.data.id).single();
    expect(after.data?.fired).toBe(false);
    // 기준일이 없는(M8 전) 행은 만든 날(서울)을 기준일로 → 다음 회차 = 기준일 + 7일 09:00 서울 = 그날 00:00Z
    expect(new Date(after.data!.next_fire_at).toISOString()).toBe(`${addDays(todayIn('Asia/Seoul'), 7)}T00:00:00.000Z`);
    expect(await dispatchThenCount(path)).toBe(1);
  });

  it('여러 브라우저 중 사라진 구독(410)은 지우고, 살아 있는 쪽은 받는다', async () => {
    const a = await makeUser('구독A');
    const alive = `/push/${randomUUID()}`;
    const dead = `/push/${randomUUID()}`;
    statusByPath.set(dead, 410);
    await subscribe(a, alive);
    await subscribe(a, dead);
    const item = await a.client.from('items').insert({ user_id: a.id, title: '공연' }).select('id').single();
    if (item.error) throw item.error;
    await admin
      .from('reminders')
      .insert({ item_id: item.data.id, user_id: a.id, type: 'repeat', every_days: 14, next_fire_at: new Date(Date.now() - 60_000).toISOString() })
      .throwOnError();

    expect(await dispatchAndWait(alive, 1)).toHaveLength(1);
    const until = Date.now() + 5000;
    let tokens: string[] = [];
    while (Date.now() < until) {
      tokens = ((await admin.from('push_tokens').select('token').eq('user_id', a.id)).data ?? []).map((t) => t.token);
      if (tokens.length === 1) break;
      await sleep(200);
    }
    expect(tokens).toEqual([`${pushBase}${alive}`]);
  });

  it('구독이 없으면 보내지 않지만 발송 기록은 남는다 (REM-09: 알림 탭에는 표시) — sent_at 없음', async () => {
    const a = await makeUser('무구독A');
    const item = await a.client.from('items').insert({ user_id: a.id, title: '맛집' }).select('id').single();
    if (item.error) throw item.error;
    const rem = await admin
      .from('reminders')
      .insert({ item_id: item.data.id, user_id: a.id, type: 'date', target_date: new Date().toISOString().slice(0, 10), lead_days: 0, next_fire_at: new Date(Date.now() - 60_000).toISOString() })
      .select('id')
      .single();
    if (rem.error) throw rem.error;
    await dispatchThenCount('/none', 300);
    const until = Date.now() + 5000;
    let rows: { sent_at: string | null }[] = [];
    while (Date.now() < until) {
      rows = (await admin.from('reminder_deliveries').select('sent_at').eq('reminder_id', rem.data.id)).data ?? [];
      if (rows.length) break;
      await sleep(200);
    }
    expect(rows).toEqual([{ sent_at: null }]);
    // 본인은 받은 알림을 조회할 수 있다 (알림 탭)
    const mine = await a.client.from('reminder_deliveries').select('reminder_id').eq('reminder_id', rem.data.id);
    expect(mine.data).toHaveLength(1);
  });
});

describe('REM-04 발송 실패 · RULE-01 푸시 서비스만', () => {
  it('푸시 서비스가 5xx면 다시 보내지 않는다 (최대 1회 정책) — 기록은 남고 sent_at 없음, 알림 탭에는 보인다', async () => {
    const a = await makeUser('실패A');
    const path = `/push/${randomUUID()}`;
    statusByPath.set(path, 500);
    await subscribe(a, path);
    const item = await a.client.from('items').insert({ user_id: a.id, title: '실패 항목' }).select('id').single();
    if (item.error) throw item.error;
    const rem = await admin
      .from('reminders')
      .insert({ item_id: item.data.id, user_id: a.id, type: 'date', target_date: new Date().toISOString().slice(0, 10), lead_days: 0, next_fire_at: new Date(Date.now() - 60_000).toISOString() })
      .select('id')
      .single();
    if (rem.error) throw rem.error;

    expect(await dispatchAndWait(path, 1)).toHaveLength(1);
    expect(await dispatchThenCount(path)).toBe(1); // 재시도 없음
    const rows = (await admin.from('reminder_deliveries').select('sent_at').eq('reminder_id', rem.data.id)).data;
    expect(rows).toEqual([{ sent_at: null }]);
    const tokens = (await admin.from('push_tokens').select('token').eq('user_id', a.id)).data;
    expect(tokens).toHaveLength(1); // 5xx는 구독을 지우지 않는다 (404·410만)
  });

  it('구독 주소가 푸시 서비스가 아니면(사용자가 넣은 임의 https 주소) 서버는 그곳에 연결하지 않는다', async () => {
    // 허용 목록이 없으면 이 서버로 TLS 연결이 들어온다 — 연결 수로 확인
    let connections = 0;
    const trap = createServer();
    trap.on('connection', (sock) => {
      connections += 1;
      sock.destroy();
    });
    await new Promise<void>((r) => trap.listen(0, '0.0.0.0', r));
    try {
      const a = await makeUser('규칙A');
      const port = (trap.address() as AddressInfo).port;
      const b = browser();
      await a.client
        .from('push_tokens')
        .upsert({ user_id: a.id, token: `https://host.docker.internal:${port}/push/x`, platform: 'web', p256dh: b.p256dh, auth: b.authB64 })
        .throwOnError();
      const item = await a.client.from('items').insert({ user_id: a.id, title: '규칙 항목' }).select('id').single();
      if (item.error) throw item.error;
      const rem = await admin
        .from('reminders')
        .insert({ item_id: item.data.id, user_id: a.id, type: 'repeat', every_days: 7, next_fire_at: new Date(Date.now() - 60_000).toISOString() })
        .select('id')
        .single();
      if (rem.error) throw rem.error;

      await dispatchThenCount('/none', 300);
      const until = Date.now() + 5000;
      let rows: { sent_at: string | null }[] = [];
      while (Date.now() < until) {
        rows = (await admin.from('reminder_deliveries').select('sent_at').eq('reminder_id', rem.data.id)).data ?? [];
        if (rows.length) break;
        await sleep(200);
      }
      await sleep(1000);
      expect(rows).toEqual([{ sent_at: null }]); // 처리는 됐다 (발송 기록)
      expect(connections).toBe(0); // 그 주소로는 연결하지 않았다
    } finally {
      trap.close();
    }
  });
});

describe('NOTE-10 노트 활동 푸시', () => {
  it('다른 멤버의 항목 추가·댓글을 묶어 1건 ("…님 외 N명이 M개 활동"), 본인 활동·알림 끈 멤버는 받지 않는다', async () => {
    const owner = await makeUser('소유자');
    const ji = await makeUser('지수');
    const min = await makeUser('민호');
    const quiet = await makeUser('조용');
    const ownerPath = `/push/${randomUUID()}`;
    const quietPath = `/push/${randomUUID()}`;
    const jiPath = `/push/${randomUUID()}`;
    const ob = await subscribe(owner, ownerPath);
    await subscribe(quiet, quietPath);
    const jb = await subscribe(ji, jiPath);

    const note = await owner.client.from('notes').insert({ owner_id: owner.id, title: '제주 3박 4일' }).select('id').single();
    if (note.error) throw note.error;
    await admin
      .from('note_members')
      .insert([
        { note_id: note.data.id, user_id: ji.id, role: 'member', push_enabled: true }, // 여러 행 insert는 빠진 칸을 null로 보낸다
        { note_id: note.data.id, user_id: min.id, role: 'member', push_enabled: true },
        { note_id: note.data.id, user_id: quiet.id, role: 'member', push_enabled: false },
      ])
      .throwOnError();
    await sleep(50);
    const added = await admin
      .from('note_items')
      .insert({ note_id: note.data.id, title: '성산 일출봉', added_by: ji.id })
      .select('id')
      .single();
    if (added.error) throw added.error;
    await admin.from('note_items').insert({ note_id: note.data.id, title: '우도', added_by: min.id }).throwOnError();
    await admin.from('note_comments').insert({ note_item_id: added.data.id, user_id: min.id, body: '좋아요' }).throwOnError();

    const got = await dispatchAndWait(ownerPath, 1);
    expect(got).toHaveLength(1);
    expect(decrypt(got[0].body, ob)).toMatchObject({
      title: '제주 3박 4일',
      body: '민호님 외 1명이 3개 활동',
      url: `/notes/${note.data.id}`,
    });
    // 10분 안의 새 활동은 다음 묶음으로 — 바로 다시 돌려도 안 감
    await admin.from('note_items').insert({ note_id: note.data.id, title: '협재', added_by: ji.id }).throwOnError();
    expect(await dispatchThenCount(ownerPath)).toBe(1);
    // 알림 끈 멤버는 못 받는다
    expect(receivedAt(quietPath)).toHaveLength(0);
    // 지수는 민호의 활동만 받는다 (자기 활동 제외: 성산 일출봉·협재는 지수 것)
    const jiGot = await dispatchAndWait(jiPath, 1);
    expect(jiGot).toHaveLength(1);
    expect(decrypt(jiGot[0].body, jb)).toMatchObject({ body: '민호님이 2개 활동', url: `/notes/${note.data.id}` });
  });
});

describe('SET-02 알림 종류별 끄기 (M9-1)', () => {
  it('SET-02 개별: 게시물 알림만 끈 사람도 노트 활동은 받고, 노트 활동만 끈 사람도 게시물 알림은 받는다', async () => {
    const remOff = await makeUser('게시물끔');
    const noteOff = await makeUser('노트만끔');
    const actor = await makeUser('활동멤버');
    const remOffPath = `/push/${randomUUID()}`;
    const noteOffPath = `/push/${randomUUID()}`;
    const rb = await subscribe(remOff, remOffPath);
    const nb = await subscribe(noteOff, noteOffPath);
    await remOff.client.from('profiles').update({ notify_reminders: false }).eq('id', remOff.id).throwOnError();
    await noteOff.client.from('profiles').update({ notify_note_activity: false }).eq('id', noteOff.id).throwOnError();

    // 게시물 알림을 끈 사람의 노트에 다른 멤버가 항목 추가 → 노트 푸시는 받는다
    const note = await remOff.client.from('notes').insert({ owner_id: remOff.id, title: '독립 노트' }).select('id').single();
    if (note.error) throw note.error;
    await admin.from('note_members').insert({ note_id: note.data.id, user_id: actor.id, role: 'member', push_enabled: true }).throwOnError();
    await sleep(50);
    await admin.from('note_items').insert({ note_id: note.data.id, title: '독립 항목', added_by: actor.id }).throwOnError();
    // 노트 활동을 끈 사람의 게시물 알림 → 받는다
    const item = await noteOff.client.from('items').insert({ user_id: noteOff.id, title: '독립 알림' }).select('id').single();
    if (item.error) throw item.error;
    await admin
      .from('reminders')
      .insert({ item_id: item.data.id, user_id: noteOff.id, type: 'repeat', every_days: 7, next_fire_at: new Date(Date.now() - 60_000).toISOString() })
      .throwOnError();

    const gotNote = await dispatchAndWait(remOffPath, 1);
    expect(decrypt(gotNote[0].body, rb)).toMatchObject({ title: '독립 노트' });
    const gotRem = await dispatchAndWait(noteOffPath, 1);
    expect(decrypt(gotRem[0].body, nb)).toMatchObject({ title: '독립 알림' });
  });

  it('게시물 알림을 끄면 푸시는 안 가지만 발송 기록은 남는다 (알림 탭에는 보임)', async () => {
    const a = await makeUser('끔A');
    const path = `/push/${randomUUID()}`;
    await subscribe(a, path);
    await a.client.from('profiles').update({ notify_reminders: false }).eq('id', a.id).throwOnError();
    const item = await a.client.from('items').insert({ user_id: a.id, title: '끈 알림' }).select('id').single();
    if (item.error) throw item.error;
    const rem = await admin
      .from('reminders')
      .insert({ item_id: item.data.id, user_id: a.id, type: 'repeat', every_days: 7, next_fire_at: new Date(Date.now() - 60_000).toISOString() })
      .select('id')
      .single();
    if (rem.error) throw rem.error;

    expect(await dispatchThenCount(path)).toBe(0);
    const until = Date.now() + 5000;
    let rows: { sent_at: string | null }[] = [];
    while (Date.now() < until) {
      rows = (await admin.from('reminder_deliveries').select('sent_at').eq('reminder_id', rem.data.id)).data ?? [];
      if (rows.length) break;
      await sleep(200);
    }
    expect(rows).toEqual([{ sent_at: null }]);
    expect(receivedAt(path)).toHaveLength(0);
  });

  it('노트 활동을 끄면 푸시가 안 가고, 다시 켜면 그 뒤 활동만 받는다 (밀린 활동을 몰아 보내지 않음)', async () => {
    const owner = await makeUser('노트끔');
    const other = await makeUser('다른멤버');
    const path = `/push/${randomUUID()}`;
    const ob = await subscribe(owner, path);
    await owner.client.from('profiles').update({ notify_note_activity: false }).eq('id', owner.id).throwOnError();
    const note = await owner.client.from('notes').insert({ owner_id: owner.id, title: '끈 노트' }).select('id').single();
    if (note.error) throw note.error;
    await admin.from('note_members').insert({ note_id: note.data.id, user_id: other.id, role: 'member', push_enabled: true }).throwOnError();
    await sleep(50);
    await admin.from('note_items').insert({ note_id: note.data.id, title: '꺼져 있을 때', added_by: other.id }).throwOnError();

    expect(await dispatchThenCount(path)).toBe(0);
    // 꺼져 있는 동안의 활동은 소비됐다 → 10분 묶음 창을 지난 것으로 만들고 다시 켠 뒤 새 활동 1개만
    await sleep(1500);
    await admin.from('note_push_state').update({ last_sent_at: new Date(Date.now() - 11 * 60_000).toISOString() }).eq('user_id', owner.id).throwOnError();
    await owner.client.from('profiles').update({ notify_note_activity: true }).eq('id', owner.id).throwOnError();
    await admin.from('note_items').insert({ note_id: note.data.id, title: '켠 뒤', added_by: other.id }).throwOnError();

    const got = await dispatchAndWait(path, 1);
    expect(got).toHaveLength(1);
    expect(decrypt(got[0].body, ob)).toMatchObject({ body: '다른멤버님이 항목을 추가했어요: 켠 뒤' });
  });
});

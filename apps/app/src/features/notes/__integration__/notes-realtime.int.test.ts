/// <reference types="node" />
/**
 * NOTE-06 "좋아요·댓글 실시간 반영 (Realtime 구독, 2초 이내)" — 실제 로컬 Supabase Realtime.
 * 멤버 M이 노트를 보고(구독) 있을 때 소유자 O의 좋아요·댓글·항목 추가·메모 수정이 2초 안에 도착하는지,
 * 그리고 외부인 X의 구독에는 이 노트의 변경이 오지 않는지(RLS).
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { subscribeNote, type NoteChange } from '../notes-realtime';
import { acceptInvite, addComment, addDirectItem, createInvite, createNote, deleteComment, listComments, listNoteItems, saveMemo, setLike } from '../notes-request';

type Client = SupabaseClient<Database>;
type User = { id: string; client: Client };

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
const users: string[] = [];

async function makeUser(name: string): Promise<User> {
  const email = `rt-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  // Realtime도 로그인한 사용자 권한(RLS)으로 받게
  client.realtime.setAuth(signIn.data.session.access_token);
  const p = await client.from('profiles').insert({ id: data.user.id, display_name: name, avatar_color: '#208AEF' });
  if (p.error) throw p.error;
  return { id: data.user.id, client };
}

/** 구독이 열릴 때까지 기다리고, 받은 변경을 시각과 함께 모은다 */
async function watch(u: User, noteId: string) {
  const got: { at: number; changes: Set<NoteChange> }[] = [];
  let resolveReady: () => void = () => {};
  const ready = new Promise<void>((r) => (resolveReady = r));
  const stop = subscribeNote(u.client, noteId, (c) => got.push({ at: Date.now(), changes: new Set(c) }), {
    batchMs: 50,
    onReady: resolveReady, // "Subscribed to PostgreSQL" — 이 뒤의 변경부터 온다
  });
  await Promise.race([ready, new Promise((_, rej) => setTimeout(() => rej(new Error('구독이 열리지 않음')), 10_000))]);
  return { got, stop };
}

async function waitFor(pred: () => boolean, ms: number) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    if (pred()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return pred();
}

let o: User;
let m: User;
let x: User;
let noteId = '';

beforeAll(async () => {
  o = await makeUser('소유자');
  m = await makeUser('지수');
  x = await makeUser('외부인');
  noteId = await createNote(o.client, o.id, '실시간 노트');
  await acceptInvite(m.client, (await createInvite(o.client, noteId)).token);
  await addDirectItem(o.client, o.id, noteId, { title: '흑돼지 맛집', url: null, platform: null });
}, 30_000);

afterAll(async () => {
  for (const u of [o, m, x]) await u?.client.removeAllChannels();
  for (const id of users) await admin.from('notes').delete().eq('owner_id', id);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`);
  }
}, 30_000);

describe('NOTE-06 실시간 반영 (실제 Supabase Realtime)', () => {
  it('다른 멤버의 좋아요·좋아요 취소·댓글·댓글 삭제·항목 추가·메모 수정이 각각 2초 안에 도착한다', async () => {
    const w = await watch(m, noteId);
    const [item] = await listNoteItems(o.client, noteId);
    const steps: [string, NoteChange, () => Promise<unknown>][] = [
      ['좋아요', 'items', () => setLike(o.client, o.id, item.id, true)],
      ['좋아요 취소', 'items', () => setLike(o.client, o.id, item.id, false)],
      ['댓글', 'items', () => addComment(o.client, o.id, item.id, '여기 가자')],
      ['댓글 삭제', 'items', async () => deleteComment(o.client, (await listComments(o.client, item.id))[0].id)],
      ['항목 추가', 'activity', () => addDirectItem(o.client, o.id, noteId, { title: '렌터카', url: null, platform: null })],
      ['메모 수정', 'note', () => saveMemo(o.client, noteId, '렌터카 예약', null)],
    ];
    for (const [label, kind, act] of steps) {
      const before = w.got.length;
      const t0 = Date.now();
      await act();
      const arrived = await waitFor(() => w.got.slice(before).some((g) => g.changes.has(kind)), 2_000);
      const ms = (w.got.slice(before).find((g) => g.changes.has(kind))?.at ?? Date.now()) - t0;
      console.log(`realtime ${label}: ${arrived ? `${ms}ms` : '도착 안 함'}`);
      expect({ label, arrived }).toEqual({ label, arrived: true });
    }
    w.stop();
  }, 30_000);

  it('외부인(멤버 아님)의 구독에는 이 노트의 어떤 변경도 오지 않는다 — 좋아요 취소·댓글 삭제 포함 (RLS, DELETE를 발행하지 않음)', async () => {
    const w = await watch(x, noteId);
    const [item] = await listNoteItems(o.client, noteId);
    await addDirectItem(o.client, o.id, noteId, { title: '비밀 항목', url: null, platform: null });
    await saveMemo(o.client, noteId, '비밀 메모', null);
    await setLike(o.client, o.id, item.id, true);
    await setLike(o.client, o.id, item.id, false);
    await addComment(o.client, o.id, item.id, '비밀 댓글');
    await deleteComment(o.client, (await listComments(o.client, item.id))[0].id);
    await new Promise((r) => setTimeout(r, 2_000));
    expect(w.got).toEqual([]);
    w.stop();
  }, 30_000);
});

/// <reference types="node" />
/**
 * NOTE-12 "노트당 멤버 최대 20명, 항목 최대 300개" — 동시에 들어와도 넘지 않는지 (실제 로컬 Supabase, 요청마다 다른 트랜잭션).
 * 서버 트리거의 노트별 advisory lock이 없으면 두 사람이 동시에 19명을 세고 들어가 21명이 될 수 있다.
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { acceptInvite, addDirectItem, createInvite, createNote, NoteActionError } from '../notes-request';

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

async function makeUser(name: string, signIn: boolean): Promise<User> {
  const email = `limits-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const p = await admin.from('profiles').insert({ id: data.user.id, display_name: name, avatar_color: '#208AEF' });
  if (p.error) throw p.error;
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  if (signIn) {
    const s = await client.auth.signInWithPassword({ email, password });
    if (s.error) throw s.error;
  }
  return { id: data.user.id, client };
}

const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: unknown) => (e instanceof NoteActionError ? e.reason : `unexpected: ${String(e)}`),
  );

let owner: User;
let noteId = '';

beforeAll(async () => {
  owner = await makeUser('소유자', true);
  noteId = await createNote(owner.client, owner.id, '정원 노트');
  // 소유자 + 채움 18명 = 19명 (관리 키로 바로 넣는다 — 참여 경로 자체는 다른 테스트가 검증)
  const fillers = await Promise.all(Array.from({ length: 18 }, (_, i) => makeUser(`채움${i}`, false)));
  const ins = await admin.from('note_members').insert(fillers.map((f) => ({ note_id: noteId, user_id: f.id, role: 'member' })));
  if (ins.error) throw ins.error;
}, 120_000);

afterAll(async () => {
  for (const id of users) await admin.from('notes').delete().eq('owner_id', id);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`);
  }
}, 120_000);

describe('NOTE-12 동시성 (실제 Supabase)', () => {
  it('19명인 노트에 3명이 동시에 참여하면 정확히 1명만 들어가 20명, 나머지는 "20명까지"', async () => {
    const { token } = await createInvite(owner.client, noteId);
    const joiners = await Promise.all([makeUser('동시1', true), makeUser('동시2', true), makeUser('동시3', true)]);
    const results = await Promise.all(joiners.map((j) => reasonOf(acceptInvite(j.client, token))));
    expect(results.filter((r) => r === 'ok')).toHaveLength(1);
    expect(results.filter((r) => r === 'note_full')).toHaveLength(2);
    const { count } = await admin.from('note_members').select('*', { count: 'exact', head: true }).eq('note_id', noteId);
    expect(count).toBe(20);
  }, 60_000);

  it('같은 사람이 같은 링크로 동시에 두 번 눌러도 오류 없이 같은 노트 (이미 멤버)', async () => {
    const other = await createNote(owner.client, owner.id, '중복 클릭 노트');
    const { token } = await createInvite(owner.client, other);
    const j = await makeUser('두번', true);
    const results = await Promise.all([acceptInvite(j.client, token), acceptInvite(j.client, token)]);
    expect(results).toEqual([other, other]);
  }, 60_000);

  it('항목 298개인 노트에 동시에 4개를 넣으면 2개만 들어가 300개', async () => {
    const n = await createNote(owner.client, owner.id, '항목 정원');
    const rows = Array.from({ length: 298 }, (_, i) => ({ note_id: n, title: `항목${i}`, added_by: owner.id }));
    const ins = await admin.from('note_items').insert(rows);
    if (ins.error) throw ins.error;
    const results = await Promise.all(
      [1, 2, 3, 4].map((i) => reasonOf(addDirectItem(owner.client, owner.id, n, { title: `동시${i}`, url: null, platform: null }))),
    );
    expect(results.filter((r) => r === 'ok')).toHaveLength(2);
    expect(results.filter((r) => r === 'items_full')).toHaveLength(2);
    const { count } = await admin.from('note_items').select('*', { count: 'exact', head: true }).eq('note_id', n);
    expect(count).toBe(300);
  }, 60_000);
});

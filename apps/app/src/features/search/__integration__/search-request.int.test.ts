/// <reference types="node" />
/**
 * 앱의 검색 요청(searchPage) → 실제 로컬 Supabase RPC. 필터·쪽 나누기 인자가 서버에 제대로 넘어가는지 (SEARCH-03, 무한 스크롤).
 * 검색 규칙 자체(대상·우선순위·RLS)는 pgTAP 014가 맡는다.
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { searchPage } from '../search-request';
import { NO_FILTERS, SEARCH_PAGE_SIZE } from '../search-rules';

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
const users: string[] = [];
let me: { id: string; client: Client };
let food = '';

beforeAll(async () => {
  const email = `search-api-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const p = await client.from('profiles').insert({ id: data.user.id, display_name: '검색사용자', avatar_color: '#208AEF' });
  if (p.error) throw p.error;
  me = { id: data.user.id, client };
  food = (await admin.from('categories').select('id').eq('user_id', me.id).eq('name', '맛집').single()).data!.id;

  // 35개(쪽 나누기) — 3개는 맛집, 1개는 완료
  const rows = Array.from({ length: 35 }, (_, i) => ({
    user_id: me.id,
    title: `소금빵 ${String(i).padStart(2, '0')}`,
    category_id: i < 3 ? food : null,
    created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
  }));
  const ins = await admin.from('items').insert(rows);
  if (ins.error) throw ins.error;
  const done = await admin.from('items').update({ is_done: true, done_at: new Date().toISOString() }).eq('user_id', me.id).eq('title', '소금빵 34');
  if (done.error) throw done.error;
  // 내가 소유한 공유 노트 (필터를 켜면 빠져야 함)
  const note = await me.client.from('notes').insert({ owner_id: me.id, title: '소금빵 지도', memo: '' });
  if (note.error) throw note.error;
});

afterAll(async () => {
  // 노트를 소유한 사용자는 바로 지울 수 없다 (notes.owner_id에 연쇄 삭제 없음 — AUTH-04 소유권 이전·삭제는 M9 delete_account에서)
  for (const id of users) await admin.from('notes').delete().eq('owner_id', id);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`);
  }
});

describe('searchPage → RPC search (실제 Supabase)', () => {
  it('SEARCH-01 쪽 나누기: 첫 쪽은 30개(최근순), 다음 쪽(offset 30)은 남은 6개(항목 5 + 노트 1), 겹치지 않는다', async () => {
    const first = await searchPage(me.client, '소금빵', NO_FILTERS, 0);
    const second = await searchPage(me.client, '소금빵', NO_FILTERS, SEARCH_PAGE_SIZE);
    expect(first).toHaveLength(30);
    expect(first[0].title).toBe('소금빵 34');
    expect(second.map((r) => r.kind)).toEqual(['item', 'item', 'item', 'item', 'item', 'note']);
    expect(new Set([...first, ...second].map((r) => r.id)).size).toBe(36);
  });

  it('SEARCH-03: 카테고리 필터 → 그 카테고리 3개, 노트 제외', async () => {
    const r = await searchPage(me.client, '소금빵', { ...NO_FILTERS, categoryId: food }, 0);
    expect(r.map((x) => x.title)).toEqual(['소금빵 02', '소금빵 01', '소금빵 00']);
  });

  it('SEARCH-03: 완료만 → 1개, 알림 있음 → 0개 (노트 제외)', async () => {
    expect((await searchPage(me.client, '소금빵', { ...NO_FILTERS, doneOnly: true }, 0)).map((x) => x.title)).toEqual(['소금빵 34']);
    expect(await searchPage(me.client, '소금빵', { ...NO_FILTERS, hasReminder: true }, 0)).toEqual([]);
  });

  it('SEARCH-01 권한: 로그인하지 않은 클라이언트는 검색할 수 없다 (anon 실행 권한 없음)', async () => {
    const anon = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
    await expect(searchPage(anon, '소금빵', NO_FILTERS, 0)).rejects.toMatchObject({ code: '42501' }); // permission denied
  });
});

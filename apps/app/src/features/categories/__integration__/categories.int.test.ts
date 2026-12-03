/// <reference types="node" />
/**
 * CAT-02 카테고리 관리 — 실제 로컬 Supabase(API + RLS + 트리거)로 검증한다. DB·RLS는 모킹하지 않는다 (docs/testing.md T-6).
 * 기대값: PRD 7장 CAT-02 "이름 1~10자, 중복 불가, 최대 30개. 삭제 시 해당 아이템은 미분류로" + 본인 것만.
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { addCategory, CategoryActionError, deleteCategory, renameCategory, reorderCategories } from '../categories-api';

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
  const email = `cat-${slug}-${randomUUID()}@test.local`;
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

async function names(c: Client) {
  const { data, error } = await c.from('categories').select('id, name, sort_order').order('sort_order');
  if (error) throw error;
  return data;
}

const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: unknown) => (e instanceof CategoryActionError ? e.reason : `unexpected: ${String(e)}`),
  );

let a: TestUser;
let b: TestUser;

beforeAll(async () => {
  a = await makeUser('a', '사용자A');
  b = await makeUser('b', '사용자B');
});

afterAll(async () => {
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`);
  }
});

describe('CAT-02 카테고리 관리 (실제 Supabase)', () => {
  it('추가하면 맨 뒤에 붙고, 같은 이름은 duplicate', async () => {
    await addCategory(a.client, a.id, '운동');
    const list = await names(a.client);
    expect(list.at(-1)).toMatchObject({ name: '운동', sort_order: 7 });
    expect(await reasonOf(addCategory(a.client, a.id, '운동'))).toBe('duplicate');
  });

  it('경계: 30개까지, 31번째는 limit (서버가 강제)', async () => {
    const have = (await names(a.client)).length;
    for (let i = have; i < 30; i++) await addCategory(a.client, a.id, `칸${i}`);
    expect(await names(a.client)).toHaveLength(30);
    expect(await reasonOf(addCategory(a.client, a.id, '서른하나'))).toBe('limit');
    expect(await names(a.client)).toHaveLength(30);
    // 정리: 기본 7개 + 운동만 남긴다
    for (const c of (await names(a.client)).filter((x) => x.name.startsWith('칸'))) await deleteCategory(a.client, c.id);
  });

  it('경계·경합: 28개에서 두 기기가 동시에 5개를 보내도 2개만 들어가고 30개를 넘지 않는다', async () => {
    const have = (await names(a.client)).length;
    for (let i = have; i < 28; i++) await addCategory(a.client, a.id, `동시${i}`);
    expect(await names(a.client)).toHaveLength(28);
    // 요청마다 PostgREST 트랜잭션이 따로 — 서버의 잠금이 없으면 모두 28을 세고 들어가 33개가 될 수 있다
    const results = await Promise.all(['병렬1', '병렬2', '병렬3', '병렬4', '병렬5'].map((n) => reasonOf(addCategory(a.client, a.id, n))));
    expect(results.filter((r) => r === 'ok')).toHaveLength(2);
    expect(results.filter((r) => r === 'limit')).toHaveLength(3);
    expect(await names(a.client)).toHaveLength(30);
    for (const c of (await names(a.client)).filter((x) => x.name.startsWith('동시') || x.name.startsWith('병렬'))) await deleteCategory(a.client, c.id);
  });

  it('11자 이름은 서버도 거부한다 (화면 검사를 건너뛰어도)', async () => {
    expect(await reasonOf(addCategory(a.client, a.id, '가'.repeat(11)))).toBe('too_long');
  });

  it('이름 변경, 이미 있는 이름으로는 duplicate', async () => {
    const travel = (await names(a.client)).find((c) => c.name === '여행')!;
    await renameCategory(a.client, travel.id, '해외여행');
    expect((await names(a.client)).map((c) => c.name)).toContain('해외여행');
    expect(await reasonOf(renameCategory(a.client, travel.id, '맛집'))).toBe('duplicate');
  });

  it('삭제하면 그 카테고리의 아이템은 미분류로 남는다', async () => {
    const food = (await names(a.client)).find((c) => c.name === '맛집')!;
    const itemId = randomUUID();
    const ins = await a.client.from('items').insert({
      id: itemId,
      user_id: a.id,
      url: 'https://youtu.be/cat02int',
      url_raw: 'https://youtu.be/cat02int',
      platform: 'youtube',
      is_closed: false,
      title: '소금빵',
      category_id: food.id,
    });
    expect(ins.error).toBeNull();
    await deleteCategory(a.client, food.id);
    const { data } = await a.client.from('items').select('id, title, category_id').eq('id', itemId).single();
    expect(data).toEqual({ id: itemId, title: '소금빵', category_id: null });
    expect((await names(a.client)).map((c) => c.name)).not.toContain('맛집');
  });

  it('순서 변경: 보낸 순서대로 저장, 목록이 다르면(다른 기기에서 추가) changed로 거부하고 순서는 그대로', async () => {
    const before = await names(a.client);
    const reversed = [...before].reverse().map((c) => c.id);
    await reorderCategories(a.client, reversed);
    const after = await names(a.client);
    expect(after.map((c) => c.id)).toEqual(reversed);
    expect(after.map((c) => c.sort_order)).toEqual(after.map((_, i) => i));

    expect(await reasonOf(reorderCategories(a.client, reversed.slice(1)))).toBe('changed');
    expect((await names(a.client)).map((c) => c.id)).toEqual(reversed);
  });

  it('RLS: 다른 사용자는 내 카테고리를 바꾸거나 지우거나 순서에 섞을 수 없다', async () => {
    const mine = await names(a.client);
    expect(await reasonOf(renameCategory(b.client, mine[0].id, '가로채기'))).toBe('changed');
    await deleteCategory(b.client, mine[0].id); // RLS: 0행 — 오류 없이 아무것도 안 지워진다
    expect(await reasonOf(reorderCategories(b.client, mine.map((c) => c.id)))).toBe('changed');
    expect(await names(a.client)).toEqual(mine);
  });
});

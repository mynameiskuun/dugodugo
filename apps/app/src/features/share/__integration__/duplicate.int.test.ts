/// <reference types="node" />
/**
 * 실제 로컬 Supabase(API + RLS)로 SHARE-09 중복 조회를 검증한다. DB·RLS는 모킹하지 않는다 (docs/testing.md T-6).
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { analyzeUrl } from '../../../lib/normalize';
import type { Database } from '../../../lib/supabase/database.types';
import { findSavedByUrl } from '../duplicate';

// 기대값 출처: PRD SHARE-09 "정규화 URL이 같은 아이템이 있으면 '이미 저장한 게시물이에요'",
// 8장 "(user_id, url) — unique 아님. [그래도 저장] 시 별도 아이템 생성", RLS 요약 "items: user_id = auth.uid()만".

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

async function makeUser(label: string): Promise<{ id: string; client: Client }> {
  const email = `m3-${randomUUID()}@test.local`;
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

const reel = analyzeUrl('https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2');
const save = (client: Client, id: string) =>
  client.from('items').insert({ id, url: reel.url, url_raw: reel.urlRaw, platform: reel.platform, is_closed: true });

let a: { id: string; client: Client };
let b: { id: string; client: Client };

beforeAll(async () => {
  a = await makeUser('사용자A');
  b = await makeUser('사용자B');
});

afterAll(async () => {
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`); // 조용히 남지 않게
  }
});

describe('SHARE-09 중복 조회 (실제 RLS)', () => {
  it('저장한 적 없는 링크는 중복이 아니다 (빈 배열)', async () => {
    await expect(findSavedByUrl(a.client, reel.url!)).resolves.toEqual([]);
  });

  it('다른 사람이 같은 링크를 저장해 둔 것은 내 중복으로 잡히지 않는다 (RLS)', async () => {
    const other = randomUUID();
    expect((await save(b.client, other)).error).toBeNull();
    await expect(findSavedByUrl(a.client, reel.url!)).resolves.toEqual([]);
    await expect(findSavedByUrl(b.client, reel.url!)).resolves.toEqual([expect.objectContaining({ id: other })]);
  });

  it('[그래도 저장]: 같은 링크로 두 번째 아이템도 저장되고, 조회는 최근 것부터 돌려준다', async () => {
    const first = randomUUID();
    const second = randomUUID();
    expect((await save(a.client, first)).error).toBeNull();
    // created_at 기본값(now())은 트랜잭션 시각이라 요청을 나누면 순서가 생긴다
    await new Promise((r) => setTimeout(r, 20));
    expect((await save(a.client, second)).error).toBeNull();
    const found = await findSavedByUrl(a.client, reel.url!);
    expect(found?.map((r) => r.id)).toEqual([second, first]);
  });

  it('추적 파라미터만 다른 링크도 정규화하면 같은 URL이라 찾는다 (NORM-02)', async () => {
    // 다른 테스트와 겹치지 않는 게시물로 이 테스트 안에서 저장하고 찾는다
    const saved = analyzeUrl('https://www.instagram.com/reel/NormOnly01/?igsh=abc');
    const id = randomUUID();
    const ins = await a.client.from('items').insert({ id, url: saved.url, url_raw: saved.urlRaw, platform: saved.platform, is_closed: true });
    expect(ins.error).toBeNull();
    const again = analyzeUrl('https://instagram.com/reel/NormOnly01/?utm_source=ig_web_copy_link');
    expect(again.url).toBe(saved.url);
    await expect(findSavedByUrl(a.client, again.url!)).resolves.toEqual([expect.objectContaining({ id })]);
  });

  it('연결할 수 없으면(서버 조회 실패) null — 화면은 기기 목록으로 판단한다', async () => {
    const offline = createClient<Database>('http://127.0.0.1:9', status.PUBLISHABLE_KEY, noSession);
    await expect(findSavedByUrl(offline, reel.url!)).resolves.toBeNull();
  });
});

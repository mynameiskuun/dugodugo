/// <reference types="node" />
/**
 * 개발용 테스트 계정(supabase/seed.sql)이 실제 로컬 Supabase Auth로 로그인되는지 검증한다.
 * 실행: pnpm db:start(또는 db:reset) 후 pnpm test:integration
 */
import { createClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
// supabase/seed.sql 의 계정
const DEV1 = 'dev1@moa.test';
const DEV2 = 'dev2@moa.test';

const repoRoot = join(__dirname, '../../../../../..');
const status = (() => {
  const res = spawnSync('pnpm exec supabase status -o json', { cwd: repoRoot, encoding: 'utf8', shell: true });
  const out = res.stdout ?? '';
  const json = out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1);
  if (!json) throw new Error('로컬 Supabase가 실행 중이 아닙니다. pnpm db:start 후 다시 실행하세요.');
  return JSON.parse(json) as { API_URL: string; PUBLISHABLE_KEY: string };
})();

// scripts/env-local.mjs 가 .env.local 에 넣는 값과 같아야 한다
const PASSWORD = 'moa-dev-password';

const client = () =>
  createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

describe('개발용 테스트 계정 (로컬 시드)', () => {
  it('계정 1: 로그인되고 프로필·기본 카테고리 7개가 있다 (바로 보관함)', async () => {
    const c = client();
    const { data, error } = await c.auth.signInWithPassword({ email: DEV1, password: PASSWORD });
    expect(error).toBeNull();
    const profile = await c.from('profiles').select('display_name').eq('id', data.user!.id).maybeSingle();
    expect(profile.data).toEqual({ display_name: '개발자' });
    const cats = await c.from('categories').select('name').order('sort_order');
    expect(cats.data?.map((x) => x.name)).toEqual(['여행', '데이트', '맛집', '커리어', '경제', '취미', '기타']);
  });

  it('계정 2: 로그인되고 프로필이 없다 (온보딩부터)', async () => {
    const c = client();
    const { data, error } = await c.auth.signInWithPassword({ email: DEV2, password: PASSWORD });
    expect(error).toBeNull();
    const profile = await c.from('profiles').select('id').eq('id', data.user!.id).maybeSingle();
    expect(profile.data).toBeNull();
  });

  it('부정: 비밀번호가 틀리면 로그인되지 않는다', async () => {
    const { data, error } = await client().auth.signInWithPassword({ email: DEV1, password: 'wrong' });
    expect(error?.status).toBe(400);
    expect(data.session).toBeNull();
  });

  it('부정: 테스트 계정끼리도 서로의 데이터는 보이지 않는다 (RLS)', async () => {
    const c = client();
    await c.auth.signInWithPassword({ email: DEV2, password: PASSWORD });
    const cats = await c.from('categories').select('id');
    expect(cats.data).toEqual([]);
  });
});

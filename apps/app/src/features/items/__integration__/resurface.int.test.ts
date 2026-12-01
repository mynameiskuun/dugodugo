/// <reference types="node" />
/**
 * RESURF-02 "상세를 열면 last_viewed_at 갱신 → 다시 보기 목록에서 빠진다" — 실제 로컬 Supabase(RLS 포함).
 * 브라우저에서 찾은 경합: 상세 화면이 열리며 시작된 목록 다시 읽기가 갱신 전 값을 가져와 화면 캐시를 덮어써, 홈에 카드가 남았다.
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { markItemViewed, resurfaceItems } from '../resurface';
import { ITEM_COLUMNS, type Item } from '../types';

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

async function makeUser(slug: string): Promise<{ id: string; client: Client }> {
  const email = `resurf-${slug}-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const profile = await client.from('profiles').insert({ id: data.user.id, display_name: `사용자${slug}`, avatar_color: '#208AEF' });
  if (profile.error) throw profile.error;
  return { id: data.user.id, client };
}

let a: { id: string; client: Client };
let b: { id: string; client: Client };
const itemId = randomUUID();
const OLD = new Date(Date.now() - 30 * 86_400_000).toISOString();

beforeAll(async () => {
  a = await makeUser('a');
  b = await makeUser('b');
  const ins = await admin.from('items').insert({ id: itemId, user_id: a.id, title: '오래 안 본 항목', last_viewed_at: OLD });
  if (ins.error) throw ins.error;
});

afterAll(async () => {
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`);
  }
});

const serverViewedAt = async () => (await admin.from('items').select('last_viewed_at').eq('id', itemId).single()).data!.last_viewed_at;
const readItems = async (c: Client) => {
  const { data, error } = await c.from('items').select(ITEM_COLUMNS);
  if (error) throw error;
  return data as Item[];
};

describe('RESURF-02 본 시각 기록 (실제 Supabase)', () => {
  it('다른 사용자는 내 항목의 본 시각을 바꿀 수 없다 (RLS — 0행이라 false)', async () => {
    expect(await markItemViewed(b.client, new QueryClient(), b.id, itemId, new Date())).toBe(false);
    expect(new Date(await serverViewedAt()).toISOString()).toBe(OLD);
  });

  it('결정: 오프라인이면 기록을 버린다 (false, 예외 없음, 서버 값 그대로)', async () => {
    const offline = createClient<Database>('http://127.0.0.1:9', status.PUBLISHABLE_KEY, noSession);
    expect(await markItemViewed(offline, new QueryClient(), a.id, itemId, new Date())).toBe(false);
    expect(new Date(await serverViewedAt()).toISOString()).toBe(OLD);
  });

  it('상세를 열면 서버에 기록되고, 그 사이 끝난 옛 목록 읽기가 화면 캐시를 되돌리지 않는다 → 다시 보기에서 빠진다', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const key = ['items', a.id];
    qc.setQueryData(key, await readItems(a.client));
    expect(resurfaceItems(qc.getQueryData<Item[]>(key)!, new Date()).map((i) => i.id)).toEqual([itemId]);

    // 상세 화면이 열리며 시작된 목록 다시 읽기: 갱신 전에 읽고 늦게 끝난다
    const stale = qc.fetchQuery({
      queryKey: key,
      queryFn: async () => {
        const rows = await readItems(a.client);
        await new Promise((r) => setTimeout(r, 300));
        return rows;
      },
      staleTime: 0,
    });
    const now = new Date();
    expect(await markItemViewed(a.client, qc, a.id, itemId, now)).toBe(true);
    await stale.catch(() => {}); // 취소된 읽기

    expect(new Date(await serverViewedAt()).toISOString()).toBe(now.toISOString());
    expect(resurfaceItems(qc.getQueryData<Item[]>(key)!, new Date())).toEqual([]);
  });

  it('업로드 직후의 목록 다시 읽기와 겹쳐도, 끝나면 업로드된 새 항목이 목록에 있다 (취소한 읽기를 다시 받음)', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const key = ['items', a.id];
    // 홈 화면처럼 목록을 보고 있는 관찰자 (invalidate가 다시 읽는 대상)
    const observer = new QueryObserver(qc, { queryKey: key, queryFn: () => readItems(a.client) });
    const unsubscribe = observer.subscribe(() => {});
    try {
      await waitIdle(qc);
      const uploaded = randomUUID();
      const ins = await admin.from('items').insert({ id: uploaded, user_id: a.id, title: '방금 업로드된 항목' });
      if (ins.error) throw ins.error;
      void qc.invalidateQueries({ queryKey: key }); // 대기열 업로드 완료 → onSynced 다시 읽기
      expect(await markItemViewed(a.client, qc, a.id, itemId, new Date())).toBe(true); // 그 다시 읽기를 취소한다
      await waitIdle(qc);
      expect(qc.getQueryData<Item[]>(key)!.map((i) => i.id)).toContain(uploaded);
    } finally {
      unsubscribe();
    }
  });
});

async function waitIdle(qc: QueryClient) {
  for (let i = 0; i < 100; i++) {
    await new Promise((r) => setTimeout(r, 30));
    if (qc.isFetching() === 0) return;
  }
  throw new Error('목록 읽기가 끝나지 않음');
}

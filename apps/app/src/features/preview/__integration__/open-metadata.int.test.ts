/// <reference types="node" />
/**
 * 실제 로컬 Supabase Edge Runtime에 띄운 `fetch_open_metadata`를 호출해 검증한다 (supabase/functions/fetch_open_metadata).
 * 실행: pnpm db:start 후 pnpm test:integration
 *
 * 외부 사이트(개방형 og 조회 성공 경로)는 인터넷 상태에 따라 결과가 바뀌어 여기서 다루지 않는다
 * → 단위 테스트(open-metadata.test.ts, 가짜 fetch)와 브라우저 수동 확인(web-mvp 2-3)으로 확인한다.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { OPEN_METADATA_FUNCTION, requestOpenMetadata } from '../metadata-api';

// 기대값 출처: PRD 9장 `fetch_open_metadata` "is_closed 도메인이면 요청 없이 {skipped:true}", RULE-01,
// PREVIEW-01 "개방형: 서버 Edge Function이 og 조회", web-mvp 2-3 "로그인한 사용자만 호출(verify_jwt)".

type Client = SupabaseClient<Database>;

const repoRoot = join(__dirname, '../../../../../..');
const status = (() => {
  const res = spawnSync('pnpm exec supabase status -o json', { cwd: repoRoot, encoding: 'utf8', shell: true });
  const out = res.stdout ?? '';
  const json = out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1);
  if (!json) throw new Error('로컬 Supabase가 실행 중이 아닙니다. pnpm db:start 후 다시 실행하세요.');
  return JSON.parse(json) as { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string; ANON_KEY: string };
})();

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(status.API_URL, status.SECRET_KEY, noSession);
let userId: string;
let client: Client;

beforeAll(async () => {
  const email = `m4-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
  client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
});

afterAll(async () => {
  if (userId) {
    const { error } = await admin.auth.admin.deleteUser(userId);
    if (error) throw new Error(`테스트 사용자 삭제 실패: ${error.message}`);
  }
});

const fnUrl = `${status.API_URL}/functions/v1/${OPEN_METADATA_FUNCTION}`;
async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await client.auth.getSession();
  return { apikey: status.PUBLISHABLE_KEY, Authorization: `Bearer ${data.session!.access_token}` };
}

const invoke = (c: Client, body: unknown) => c.functions.invoke(OPEN_METADATA_FUNCTION, { body: body as Record<string, unknown> });

describe('PREVIEW-01 fetch_open_metadata (로컬 Edge Runtime)', () => {
  it('RULE-01: 폐쇄형 링크는 요청하지 않고 {skipped:true}를 돌려준다', async () => {
    for (const url of [
      'https://www.instagram.com/reel/C9xR2mKp7Ab/',
      'https://vm.tiktok.com/ZMabc/',
      'https://x.com/moa/status/1',
      'https://www.threads.net/@moa/post/xyz',
    ]) {
      const { data, error } = await invoke(client, { url });
      expect(error).toBeNull();
      expect(data).toEqual({ skipped: true, reason: 'closed' });
    }
  });

  it('SSRF: 서버 내부·사설 주소는 요청하지 않는다', async () => {
    for (const url of ['http://127.0.0.1:54321/rest/v1/', 'http://169.254.169.254/latest/meta-data/', 'http://supabase_db_moa/']) {
      const { data, error } = await invoke(client, { url });
      expect(error).toBeNull();
      expect(data).toEqual({ skipped: true, reason: 'blocked' });
    }
  });

  it('url이 없거나 문자열이 아니면 400 INVALID_URL', async () => {
    for (const body of [{}, { url: 123 }, { url: '   ' }, { url: `https://example.com/${'a'.repeat(2048)}` }]) {
      const { error } = await invoke(client, body);
      expect(error).not.toBeNull();
      const res = (error as { context?: Response }).context;
      expect(res?.status).toBe(400);
      await expect(res!.json()).resolves.toMatchObject({ error: { code: 'INVALID_URL' } });
    }
  });

  it('로그인하지 않은 호출은 함수가 거부한다 (서버를 남의 프록시로 쓰지 못하게) — publishable key·legacy anon JWT 모두', async () => {
    // verify_jwt는 두 경우 모두 게이트웨이를 통과시킨다 → 함수 안의 사용자 확인이 401 UNAUTHORIZED를 돌려줘야 한다
    for (const key of [status.PUBLISHABLE_KEY, status.ANON_KEY]) {
      const res = await fetch(fnUrl, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }),
      });
      expect(res.status).toBe(401);
      await expect(res.json()).resolves.toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    }
  });

  it('POST가 아니면 405', async () => {
    const res = await fetch(fnUrl, { method: 'GET', headers: await authHeaders() });
    expect(res.status).toBe(405);
    await expect(res.json()).resolves.toMatchObject({ error: { code: 'METHOD_NOT_ALLOWED' } });
  });

  it('url 길이 2048자는 받고 2049자는 400', async () => {
    const at = (n: number) => `https://nonexistent.invalid/${'a'.repeat(n - 'https://nonexistent.invalid/'.length)}`;
    expect((await invoke(client, { url: at(2048) })).error).toBeNull();
    const { error } = await invoke(client, { url: at(2049) });
    expect((error as { context?: Response }).context?.status).toBe(400);
  });

  it('개방형 주소는 실제로 조회해 응답 형식 {title, image_url, site_name}을 지킨다 (닿을 수 없는 주소 → failed:network)', async () => {
    // .invalid는 절대 존재하지 않는 최상위 도메인(RFC 2606) — 인터넷 상태와 무관하게 같은 결과
    const { data, error } = await invoke(client, { url: 'https://nonexistent.invalid/post/1' });
    expect(error).toBeNull();
    expect(data).toEqual({ title: null, image_url: null, site_name: null, failed: 'network' });
  });
});

describe('PREVIEW-01 앱 호출 결과 해석 (requestOpenMetadata)', () => {
  it('폐쇄형 skipped → 응답은 받았지만 저장할 값 없음 (기기에 "물어봤음" 기록)', async () => {
    await expect(requestOpenMetadata(client, 'https://www.instagram.com/reel/C9xR2mKp7Ab/')).resolves.toEqual({
      kind: 'done',
      patch: null,
      retryAfterMs: 7 * 24 * 60 * 60 * 1000,
    });
  });

  it('로그인 전(401)은 재시도 대상 — 기록하지 않는다', async () => {
    const anon = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
    await expect(requestOpenMetadata(anon, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')).resolves.toEqual({ kind: 'retry' });
  });

  it('서버에 닿지 않으면(연결 실패) 재시도 대상', async () => {
    const offline = createClient<Database>('http://127.0.0.1:9', status.PUBLISHABLE_KEY, noSession);
    await expect(requestOpenMetadata(offline, 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')).resolves.toEqual({ kind: 'retry' });
  });
});

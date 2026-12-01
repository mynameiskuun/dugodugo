/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

// 기대값 출처: EXPO_PUBLIC_* 값은 웹 번들에 그대로 공개된다(Expo 환경변수 규칙).
// 배포 빌드가 secret 키를 싣거나, 로컬 Supabase를 가리키거나, 개발용 테스트 로그인 비밀번호를 싣는 것을 막는다.

const script = join(__dirname, '..', 'check-web-env.mjs');
const STAGING = 'https://abcdefghijklmnop.supabase.co';
const PUBLISHABLE = 'sb_publishable_test_value';
const jwt = (role: string) =>
  `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`;

function run(extra: Record<string, string | undefined>) {
  const env: NodeJS.ProcessEnv = { NODE_ENV: 'test', PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '' };
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) env[k] = v;
  const r = spawnSync(process.execPath, [script], { env, encoding: 'utf8' });
  return { code: r.status, out: `${r.stdout}${r.stderr}` };
}

describe('check-web-env — Vercel 빌드', () => {
  const vercel = { VERCEL: '1', EXPO_PUBLIC_SUPABASE_URL: STAGING, EXPO_PUBLIC_SUPABASE_ANON_KEY: PUBLISHABLE };

  it('스테이징 https 주소 + publishable 키 → 통과', () => {
    expect(run(vercel)).toMatchObject({ code: 0 });
  });

  it('anon(JWT) 키도 통과', () => {
    expect(run({ ...vercel, EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt('anon') }).code).toBe(0);
  });

  it.each([
    ['secret 키', { EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_secret_abc' }, 'secret'],
    ['service_role JWT', { EXPO_PUBLIC_SUPABASE_ANON_KEY: jwt('service_role') }, 'secret'],
    ['로컬 주소', { EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321' }, '로컬'],
    ['사설망 주소(https여도)', { EXPO_PUBLIC_SUPABASE_URL: 'https://192.168.0.22:54321' }, '로컬'],
    ['http 주소', { EXPO_PUBLIC_SUPABASE_URL: 'http://abcdefghijklmnop.supabase.co' }, 'https'],
    ['URL 없음', { EXPO_PUBLIC_SUPABASE_URL: undefined }, 'EXPO_PUBLIC_SUPABASE_URL 이 없습니다'],
    ['키 없음', { EXPO_PUBLIC_SUPABASE_ANON_KEY: undefined }, 'EXPO_PUBLIC_SUPABASE_ANON_KEY 가 없습니다'],
    ['개발용 테스트 로그인 비밀번호', { EXPO_PUBLIC_DEV_LOGIN_PASSWORD: 'moa-dev-password' }, 'DEV_LOGIN_PASSWORD'],
  ])('거부: %s', (_name, override, message) => {
    const r = run({ ...vercel, ...override });
    expect(r.code).toBe(1);
    expect(r.out).toContain(message);
  });

  it('오류 메시지에 키 값을 출력하지 않는다', () => {
    const r = run({ ...vercel, EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_secret_SHOULD_NOT_PRINT' });
    expect(r.out).not.toContain('SHOULD_NOT_PRINT');
  });
});

describe('check-web-env — 로컬·CI 빌드 (VERCEL 없음)', () => {
  it('환경변수가 없어도 통과 (Expo가 .env.local 을 직접 읽음)', () => {
    expect(run({}).code).toBe(0);
  });

  it('CI처럼 로컬 주소 + 자리표시 키 → 통과', () => {
    expect(run({ EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'ci-placeholder' }).code).toBe(0);
  });

  it('거부: 로컬에서도 secret 키는 막는다', () => {
    expect(run({ EXPO_PUBLIC_SUPABASE_ANON_KEY: 'sb_secret_abc' }).code).toBe(1);
  });
});

describe('check-web-env — M8 VAPID 공개키', () => {
  const vercel = { VERCEL: '1', EXPO_PUBLIC_SUPABASE_URL: STAGING, EXPO_PUBLIC_SUPABASE_ANON_KEY: PUBLISHABLE };
  const pub = Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)]).toString('base64url');

  it('공개키(65바이트, 0x04로 시작) → 통과', () => {
    expect(run({ ...vercel, EXPO_PUBLIC_VAPID_PUBLIC_KEY: pub }).code).toBe(0);
  });

  it('비밀키(32바이트)를 넣으면 실패 — 웹 번들에 공개되므로', () => {
    const r = run({ ...vercel, EXPO_PUBLIC_VAPID_PUBLIC_KEY: Buffer.alloc(32, 9).toString('base64url') });
    expect(r.code).toBe(1);
    expect(r.out).toContain('비밀키');
  });

  it('형식이 아니면 실패 (로컬 빌드에서도)', () => {
    expect(run({ EXPO_PUBLIC_VAPID_PUBLIC_KEY: 'not+base64url/=' }).code).toBe(1);
  });

  it('Vercel에서 없으면 경고만 하고 빌드는 통과', () => {
    const r = run(vercel);
    expect(r.code).toBe(0);
    expect(r.out).toContain('EXPO_PUBLIC_VAPID_PUBLIC_KEY 가 없습니다');
  });
});

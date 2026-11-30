/// <reference types="node" />
/**
 * 실제 로컬 Supabase Auth에 custom:kakao 공급자를 등록하고, 로그인 시작 시 카카오로 보내는
 * 인가 요청의 scope를 확인한다 (AUTH-01, 비즈 앱 아님 → account_email 요청 금지).
 * 카카오 키는 가짜 값 — 카카오 서버에는 요청하지 않고, Supabase가 만드는 리디렉션 주소만 본다.
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const repoRoot = join(__dirname, '../../../../../..');
const status = (() => {
  const res = spawnSync('pnpm exec supabase status -o json', { cwd: repoRoot, encoding: 'utf8', shell: true });
  const out = res.stdout ?? '';
  const json = out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1);
  if (!json) throw new Error('로컬 Supabase가 실행 중이 아닙니다. pnpm db:start 후 다시 실행하세요.');
  return JSON.parse(json) as { API_URL: string; SECRET_KEY: string };
})();

async function authorizeUrl(provider: string): Promise<URL> {
  const q = new URLSearchParams({
    provider,
    redirect_to: 'http://localhost:8081',
    code_challenge: 'x'.repeat(43),
    code_challenge_method: 's256',
  });
  const res = await fetch(`${status.API_URL}/auth/v1/authorize?${q}`, { redirect: 'manual' });
  const location = res.headers.get('location');
  if (!location) throw new Error(`리디렉션 없음: ${res.status}`);
  return new URL(location);
}

beforeAll(() => {
  const r = spawnSync(process.execPath, [join(repoRoot, 'apps/app/scripts/setup-kakao-oidc.mjs')], {
    encoding: 'utf8',
    env: {
      ...process.env,
      SUPABASE_URL: status.API_URL,
      SUPABASE_SECRET_KEY: status.SECRET_KEY,
      KAKAO_REST_API_KEY: 'local-fake-rest-key',
      KAKAO_CLIENT_SECRET: 'local-fake-secret',
    },
  });
  if (r.status !== 0) throw new Error(`공급자 등록 실패: ${r.stderr || r.stdout}`);
});

describe('AUTH-01 카카오 로그인 인가 요청 (custom:kakao, 로컬 Supabase)', () => {
  it('카카오 인가 서버로 보낸다', async () => {
    const u = await authorizeUrl('custom:kakao');
    expect(`${u.origin}${u.pathname}`).toBe('https://kauth.kakao.com/oauth/authorize');
  });

  it('scope는 openid·닉네임·프로필 사진만, account_email 없음', async () => {
    const u = await authorizeUrl('custom:kakao');
    expect(u.searchParams.get('scope')?.split(' ').sort()).toEqual(['openid', 'profile_image', 'profile_nickname']);
  });

  it('콜백은 Supabase Auth 콜백 주소 (카카오 콘솔 Redirect URI와 같아야 함)', async () => {
    const u = await authorizeUrl('custom:kakao');
    expect(u.searchParams.get('redirect_uri')).toBe(`${status.API_URL}/auth/v1/callback`);
  });

  it('대조: 기본 kakao 공급자는 account_email을 요청한다 (그래서 쓰지 않는다)', async () => {
    // config.toml 에서 기본 kakao 공급자를 끈 상태면 리디렉션 대신 오류가 난다 — 그것도 기본 공급자를 못 쓴다는 뜻
    const res = await fetch(`${status.API_URL}/auth/v1/authorize?provider=kakao&redirect_to=http://localhost:8081`, {
      redirect: 'manual',
    });
    const location = res.headers.get('location');
    if (location && location.startsWith('https://kauth.kakao.com')) {
      expect(new URL(location).searchParams.get('scope')).toContain('account_email');
    } else {
      expect(res.status).toBeGreaterThanOrEqual(400);
    }
  });
});

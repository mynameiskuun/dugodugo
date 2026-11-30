/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

// 기대값 출처: 카카오 비즈 앱이 아니면 account_email 동의항목을 쓸 수 없다(KOE205).
// custom:kakao 공급자는 이메일 없이 닉네임·프로필 사진만 요청하고, 이메일 없는 가입을 허용해야 한다.

const script = join(__dirname, '..', 'setup-kakao-oidc.mjs');

function dryRun(extra: Record<string, string> = {}) {
  const env: NodeJS.ProcessEnv = { NODE_ENV: 'test', PATH: process.env.PATH ?? '', SystemRoot: process.env.SystemRoot ?? '', ...extra };
  const r = spawnSync(process.execPath, [script, '--dry-run'], { env, encoding: 'utf8' });
  return { code: r.status, out: r.stdout, json: r.status === 0 ? JSON.parse(r.stdout) : null };
}

describe('setup-kakao-oidc (dry-run)', () => {
  const keys = { KAKAO_REST_API_KEY: 'rest-key-1234', KAKAO_CLIENT_SECRET: 'super-secret-value' };

  it('custom:kakao OIDC 공급자, 이슈어는 카카오', () => {
    expect(dryRun(keys).json).toMatchObject({
      provider_type: 'oidc',
      identifier: 'custom:kakao',
      issuer: 'https://kauth.kakao.com',
      enabled: true,
    });
  });

  it('scope는 openid·닉네임·프로필 사진만 — account_email을 요청하지 않는다', () => {
    const { scopes } = dryRun(keys).json;
    expect(scopes).toEqual(['openid', 'profile_nickname', 'profile_image']);
    expect(scopes).not.toContain('account_email');
  });

  it('이메일 없는 가입을 허용한다 (email_optional)', () => {
    expect(dryRun(keys).json.email_optional).toBe(true);
  });

  it('PKCE는 기본 사용, KAKAO_PKCE=false일 때만 끈다', () => {
    expect(dryRun(keys).json.pkce_enabled).toBe(true);
    expect(dryRun({ ...keys, KAKAO_PKCE: 'false' }).json.pkce_enabled).toBe(false);
  });

  it('출력에 Client Secret 값이 노출되지 않는다', () => {
    const r = dryRun(keys);
    expect(r.out).not.toContain('super-secret-value');
    expect(r.out).not.toContain('supe');
  });
});

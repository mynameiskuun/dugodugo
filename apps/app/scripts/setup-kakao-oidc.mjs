#!/usr/bin/env node
// 카카오 로그인을 Supabase "custom OIDC 공급자"(custom:kakao)로 등록·갱신한다.
//
// 왜: Supabase 기본 카카오 공급자는 scope에 account_email을 항상 넣는다. 비즈 앱이 아니면 카카오가
//     KOE205(설정하지 않은 동의항목: account_email)로 로그인을 거부한다. custom 공급자는 scope를 정할 수 있다.
// 요청 scope: openid profile_nickname profile_image  — 이메일은 받지 않는다(email_optional).
//
// 사용 (값은 환경변수로만 받는다. 파일·저장소에 남기지 말 것):
//   SUPABASE_URL          https://<ref>.supabase.co  (로컬 확인용으로 http://127.0.0.1:54321 도 가능)
//   SUPABASE_SECRET_KEY   Secret key(sb_secret_...) — 관리 API 전용, 이 스크립트 실행에만 사용
//   KAKAO_REST_API_KEY    카카오 앱 REST API 키 (Client ID)
//   KAKAO_CLIENT_SECRET   카카오 로그인 Client Secret
//   KAKAO_PKCE=false      (선택) 카카오가 PKCE를 거부할 때만
//   --dry-run             네트워크 없이 등록할 값만 출력 (비밀 값은 가린다)
import { createRequire } from 'node:module';

export const KAKAO_PROVIDER_ID = 'custom:kakao';
export const KAKAO_SCOPES = ['openid', 'profile_nickname', 'profile_image'];

export function kakaoProviderParams({ clientId, clientSecret, pkce = true }) {
  return {
    provider_type: 'oidc',
    identifier: KAKAO_PROVIDER_ID,
    name: '카카오',
    client_id: clientId,
    client_secret: clientSecret,
    issuer: 'https://kauth.kakao.com',
    scopes: KAKAO_SCOPES,
    email_optional: true,
    enabled: true,
    pkce_enabled: pkce,
  };
}

const mask = (v) => (v ? `${String(v).slice(0, 4)}…(${String(v).length}자)` : '(없음)');

async function main() {
  const env = process.env;
  const dryRun = process.argv.includes('--dry-run');
  const params = kakaoProviderParams({
    clientId: env.KAKAO_REST_API_KEY,
    clientSecret: env.KAKAO_CLIENT_SECRET,
    pkce: env.KAKAO_PKCE !== 'false',
  });

  if (dryRun) {
    const secret = params.client_secret ? `(설정됨, ${String(params.client_secret).length}자)` : '(없음)';
    console.log(JSON.stringify({ ...params, client_id: mask(params.client_id), client_secret: secret }, null, 2));
    return;
  }

  const missing = ['SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'KAKAO_REST_API_KEY', 'KAKAO_CLIENT_SECRET'].filter((k) => !env[k]);
  if (missing.length) {
    console.error(`환경변수가 없습니다: ${missing.join(', ')}`);
    process.exit(1);
  }

  const require = createRequire(import.meta.url);
  const { createClient } = require('@supabase/supabase-js');
  const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin.customProviders;

  const existing = await admin.getProvider(KAKAO_PROVIDER_ID);
  let res;
  if (existing.data && !existing.error) {
    const { provider_type: _t, identifier: _i, ...update } = params;
    res = await admin.updateProvider(KAKAO_PROVIDER_ID, update);
  } else {
    res = await admin.createProvider(params);
  }
  if (res.error) {
    console.error(`등록 실패: ${res.error.message}`);
    process.exit(1);
  }
  const p = res.data;
  console.log(`${existing.data ? '갱신' : '생성'} 완료: ${p.identifier} (enabled=${p.enabled})`);
  console.log(`  scopes: ${(p.scopes ?? []).join(' ')}`);
  console.log(`  email_optional: ${p.email_optional}, pkce_enabled: ${p.pkce_enabled}`);
  console.log(`카카오 콘솔 Redirect URI에 대시보드 Custom Providers 화면의 Callback URL을 등록하세요 (보통 ${env.SUPABASE_URL.replace(/\/$/, '')}/auth/v1/callback).`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  main().catch((e) => {
    console.error(`실패: ${e?.message ?? e}`);
    process.exit(1);
  });
}

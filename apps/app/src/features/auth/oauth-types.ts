import type { Provider } from '@supabase/supabase-js';

/** AUTH-01: 웹 MVP는 카카오·Google. Apple은 iOS 앱 착수 시 추가 (web-mvp.md) */
export type OAuthProvider = 'kakao' | 'google';

export const OAUTH_PROVIDERS: readonly { provider: OAuthProvider; label: string; background: string; color: string }[] = [
  { provider: 'kakao', label: '카카오로 시작하기', background: '#FEE500', color: '#191919' },
  { provider: 'google', label: 'Google로 시작하기', background: '#FFFFFF', color: '#1F1F1F' },
];

/**
 * 버튼 → Supabase Auth 공급자 ID.
 * 카카오는 Supabase 기본 공급자('kakao')를 쓰지 않는다: 기본 공급자는 scope에 account_email을 항상 넣는데,
 * 비즈 앱이 아니면 카카오가 KOE205(설정하지 않은 동의항목)로 거부한다. 대신 scope를
 * `openid profile_nickname profile_image`로 정한 custom OIDC 공급자를 쓴다 (scripts/setup-kakao-oidc.mjs).
 */
export const KAKAO_CUSTOM_PROVIDER = 'custom:kakao';

const SUPABASE_PROVIDER: Record<OAuthProvider, Provider> = {
  kakao: KAKAO_CUSTOM_PROVIDER,
  google: 'google',
};

export function supabaseProviderOf(provider: OAuthProvider): Provider {
  return SUPABASE_PROVIDER[provider];
}

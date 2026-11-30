import { KAKAO_CUSTOM_PROVIDER, OAUTH_PROVIDERS, supabaseProviderOf } from '../oauth-types';

// 기대값 출처: PRD AUTH-01 "카카오, Google 로그인" + 카카오 정책 — 비즈 앱이 아니면 account_email 동의항목을
// 쓸 수 없어(KOE205) 이메일을 요청하면 로그인이 거부된다. Supabase 기본 'kakao' 공급자는 account_email을 항상 요청한다.

describe('AUTH-01 supabaseProviderOf', () => {
  it('카카오는 기본 공급자(kakao)가 아니라 custom OIDC 공급자를 쓴다', () => {
    expect(supabaseProviderOf('kakao')).toBe('custom:kakao');
    expect(KAKAO_CUSTOM_PROVIDER).toBe('custom:kakao');
  });

  it('부정: 카카오가 기본 kakao 공급자로 가지 않는다 (account_email 요청 → KOE205)', () => {
    expect(supabaseProviderOf('kakao')).not.toBe('kakao');
  });

  it('Google은 기본 공급자 그대로', () => {
    expect(supabaseProviderOf('google')).toBe('google');
  });

  it('화면의 모든 로그인 버튼에 공급자 매핑이 있다', () => {
    for (const { provider } of OAUTH_PROVIDERS) expect(supabaseProviderOf(provider)).toEqual(expect.any(String));
  });
});

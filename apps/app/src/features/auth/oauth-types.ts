/** AUTH-01: 웹 MVP는 카카오·Google. Apple은 iOS 앱 착수 시 추가 (web-mvp.md) */
export type OAuthProvider = 'kakao' | 'google';

export const OAUTH_PROVIDERS: readonly { provider: OAuthProvider; label: string; background: string; color: string }[] = [
  { provider: 'kakao', label: '카카오로 시작하기', background: '#FEE500', color: '#191919' },
  { provider: 'google', label: 'Google로 시작하기', background: '#FFFFFF', color: '#1F1F1F' },
];

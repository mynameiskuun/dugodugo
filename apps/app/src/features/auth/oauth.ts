import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { supabase } from '@/lib/supabase/client';

import { supabaseProviderOf, type OAuthProvider } from './oauth-types';

/**
 * AUTH-01 (네이티브, 보류 단계 — 실기기 미검증): 인앱 브라우저로 OAuth 후 PKCE code를 세션으로 교환.
 * Supabase Auth의 Redirect URLs에 `moa://auth/callback`을 등록해야 한다.
 */
export async function signInWithProvider(provider: OAuthProvider): Promise<void> {
  const redirectTo = Linking.createURL('auth/callback');
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: supabaseProviderOf(provider),
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return; // 사용자가 닫음

  const code = new URL(result.url).searchParams.get('code');
  if (!code) throw new Error('로그인 응답에 code가 없습니다');
  const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
  if (exchangeError) throw exchangeError;
}

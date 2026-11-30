import { supabase } from '@/lib/supabase/client';

import { supabaseProviderOf, type OAuthProvider } from './oauth-types';

/**
 * AUTH-01 (웹): 카카오·Google OAuth. 전체 페이지 리다이렉트 후 돌아오면
 * supabase-js가 URL의 code를 세션으로 교환한다 (client.ts: detectSessionInUrl, flowType pkce).
 */
export async function signInWithProvider(provider: OAuthProvider): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: supabaseProviderOf(provider),
    options: { redirectTo: window.location.origin },
  });
  if (error) throw error;
}

import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';

import { authStorage } from './auth-storage';
import type { Database } from './database.types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!url || !anonKey) {
  throw new Error(
    'EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY 가 설정되지 않았습니다. 로컬은 `pnpm db:start`로 .env.local 생성 (.env.example 참고)',
  );
}

if (__DEV__) {
  // 로컬 개발이 의도치 않게 클라우드 프로젝트에 붙지 않았는지 확인용
  console.info(`[supabase] ${url}`);
}

const isWeb = Platform.OS === 'web';

export const supabase = createClient<Database>(url, anonKey, {
  auth: {
    storage: authStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: isWeb, // 웹 OAuth 리다이렉트 처리
    flowType: 'pkce', // 웹·네이티브 모두 code 교환 방식 (AUTH-01)
  },
});

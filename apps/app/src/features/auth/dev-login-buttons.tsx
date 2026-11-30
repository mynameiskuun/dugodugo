import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase/client';

import { devLoginAvailable } from './dev-login-rules';

/**
 * 개발 전용: 로컬 시드 계정으로 바로 로그인 (OAuth 키 없이 기기에서 이후 흐름 확인).
 * 운영 빌드(__DEV__ = false)·클라우드 Supabase에서는 아무것도 그리지 않는다.
 */
export function DevLoginButtons() {
  if (!__DEV__) return null;
  return <DevLoginButtonsInner />;
}

function DevLoginButtonsInner() {
  const theme = useTheme();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const password = process.env.EXPO_PUBLIC_DEV_LOGIN_PASSWORD;
  if (!devLoginAvailable({ isDev: __DEV__, url, password })) return null;
  // supabase/seed.sql 계정. 함수 안에 두어 운영 빌드에서 이 함수와 함께 제거되게 한다
  const accounts = [
    { email: 'dev1@moa.test', label: '테스트 계정 1 · 바로 보관함' },
    { email: 'dev2@moa.test', label: '테스트 계정 2 · 프로필 입력부터' },
  ];

  async function signIn(email: string) {
    setPending(email);
    setError(null);
    const { error: e } = await supabase.auth.signInWithPassword({ email, password: password! });
    if (e) setError('테스트 계정으로 로그인하지 못했어요. pnpm db:reset 으로 시드를 다시 넣어 주세요.');
    setPending(null);
  }

  return (
    <View style={[styles.box, { borderColor: theme.backgroundSelected }]}>
      <ThemedText type="small" themeColor="textSecondary">
        개발 모드 · 로컬 Supabase ({url})
      </ThemedText>
      {accounts.map(({ email, label }) => (
        <Pressable
          key={email}
          accessibilityRole="button"
          accessibilityLabel={label}
          disabled={pending !== null}
          onPress={() => signIn(email)}
          style={[styles.button, { backgroundColor: theme.backgroundElement }]}>
          {pending === email ? <ActivityIndicator /> : <ThemedText type="small">{label}</ThemedText>}
        </Pressable>
      ))}
      {error ? (
        <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
          {error}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: Spacing.two, padding: Spacing.three, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed' },
  button: { minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  error: { color: '#E5484D' },
});

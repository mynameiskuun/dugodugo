import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { profileStateFrom, resolveAuthRoute } from '@/features/auth/auth-route';
import { useMyProfile } from '@/features/auth/profile-api';
import { signOut, startSessionListener, useSession } from '@/features/auth/session';
import { useColorScheme } from '@/hooks/use-color-scheme';

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <AuthGatedStack />
      </ThemeProvider>
    </QueryClientProvider>
  );
}

/** AUTH-01/02: 로그인 → 프로필 입력 → 앱. 권한 자체는 서버 RLS가 강제하고, 여기서는 화면 이동만 정한다. */
function AuthGatedStack() {
  useEffect(() => startSessionListener(), []);
  const { session, ready } = useSession();
  const profile = useMyProfile(session?.user.id);
  const route = resolveAuthRoute({
    sessionReady: ready,
    signedIn: !!session,
    profile: profileStateFrom({ data: profile.data, isError: profile.isError }),
  });

  if (route === 'loading') {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (route === 'error') {
    return (
      <ThemedView style={styles.center}>
        <ThemedText accessibilityRole="alert">계정 정보를 불러오지 못했어요</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => profile.refetch()} style={styles.retry}>
          <ThemedText type="linkPrimary">다시 시도</ThemedText>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => signOut()} style={styles.retry}>
          <ThemedText type="small" themeColor="textSecondary">
            로그아웃
          </ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={route === 'app'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="share" options={{ presentation: 'modal' }} />
        <Stack.Screen name="settings" options={{ headerShown: true, title: '설정' }} />
      </Stack.Protected>
      <Stack.Protected guard={route === 'onboarding'}>
        <Stack.Screen name="onboarding/profile" />
      </Stack.Protected>
      <Stack.Protected guard={route === 'login'}>
        <Stack.Screen name="login" />
      </Stack.Protected>
    </Stack>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three },
});

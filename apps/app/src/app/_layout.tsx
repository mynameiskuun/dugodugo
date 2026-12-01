import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { signOut, startSessionListener } from '@/features/auth/session';
import { useAuthRoute } from '@/features/auth/use-auth-route';
import type { AuthRoute } from '@/features/auth/auth-route';
import { pendingCount } from '@/features/items/item-filters';
import { useItems, useItemSync } from '@/features/items/items-api';
import { badgeValue } from '@/features/items/pending-badge';
import { useOpenMetadataBackfill } from '@/features/preview/use-open-metadata';
import { useOcrRunner } from '@/features/shots/shots-api';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { setAppBadge } from '@/lib/app-badge';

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
  const { route, userId, retryProfile } = useAuthRoute();
  const appUserId = route === 'app' ? userId : undefined;
  // SHARE-07: 앱에 들어온(프로필까지 있는) 사용자의 오프라인 대기열만 업로드한다
  useItemSync(appUserId);
  useItemsSideEffects(appUserId, route);
  // SHOT-04: 붙인 스크린샷의 글자를 기기에서 읽어 대기열로 (실패해도 저장은 이미 됨)
  useOcrRunner(appUserId);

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
        <Pressable accessibilityRole="button" onPress={retryProfile} style={styles.retry}>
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
        <Stack.Screen name="settings" options={{ headerShown: true, title: '마이페이지' }} />
        <Stack.Screen name="categories" options={{ headerShown: true, title: '카테고리 관리' }} />
        <Stack.Screen name="items/new" options={{ headerShown: true, title: '링크 추가' }} />
        <Stack.Screen name="items/[id]/index" options={{ headerShown: true, title: '상세' }} />
        <Stack.Screen name="items/[id]/edit" options={{ headerShown: true, title: '정보 수정' }} />
        <Stack.Screen name="items/[id]/input" options={{ headerShown: true, title: '정보 입력' }} />
        <Stack.Screen name="notes/[id]/index" options={{ headerShown: true, title: '공유 노트' }} />
        <Stack.Screen name="notes/[id]/members" options={{ headerShown: true, title: '멤버·초대·설정' }} />
        <Stack.Screen name="notes/[id]/items/[itemId]" options={{ headerShown: true, title: '항목' }} />
      </Stack.Protected>
      <Stack.Protected guard={route === 'onboarding'}>
        <Stack.Screen name="onboarding/profile" />
      </Stack.Protected>
      <Stack.Protected guard={route === 'login'}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      {/* 공유 수신은 로그아웃 상태에서도 열려야 받은 내용을 보관할 수 있다 (AUTH-03 웹 대응). 화면 안에서 상태별로 처리.
          로그인 상태가 바뀔 때 이동 대상(첫 화면)이 되지 않게 맨 뒤에 둔다 */}
      <Stack.Screen name="share" />
      {/* NOTE-02 초대 링크도 로그아웃 상태에서 열린다 — 화면 안에서 보관 후 로그인으로 */}
      <Stack.Screen name="invite/[token]" />
    </Stack>
  );
}

/**
 * 아이템 목록에 따라 도는 일:
 * - ITEM-05 앱 아이콘 배지 = pending 개수, 바뀌면 바로 갱신. 로그아웃하면 지운다
 * - PREVIEW-01 og 값이 없는 개방형 아이템의 og 이미지·제목 제안 채우기 (서버 목록을 받은 뒤)
 */
function useItemsSideEffects(userId: string | undefined, route: AuthRoute) {
  const { items, fetched } = useItems(userId);
  const value = badgeValue({ route, userId, fetched, count: pendingCount(items) });
  useEffect(() => {
    if (value !== null) void setAppBadge(value);
  }, [value]);
  useOpenMetadataBackfill(userId, items, fetched);
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.two },
  retry: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three },
});

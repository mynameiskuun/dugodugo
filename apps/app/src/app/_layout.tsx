import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  DarkTheme,
  DefaultTheme,
  router,
  Stack,
  ThemeProvider,
  useGlobalSearchParams,
  usePathname,
  useRootNavigationState,
} from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { HeaderBack } from '@/components/header-back';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { signOut, startSessionListener } from '@/features/auth/session';
import { useAuthRoute } from '@/features/auth/use-auth-route';
import {
  authTransitionTarget,
  initialRouteTarget,
  type AuthRoute,
  type AuthTarget,
  type SettledRoute,
} from '@/features/auth/auth-route';
import { hasShareParams, type ShareParams } from '@/features/share/share-intake';
import { pendingCount } from '@/features/items/item-filters';
import { useItems, useItemSync } from '@/features/items/items-api';
import { badgeValue } from '@/features/items/pending-badge';
import { useOpenMetadataBackfill } from '@/features/preview/use-open-metadata';
import { usePushSync } from '@/features/reminders/reminders-api';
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
  useAuthTransitionRedirect(route);
  const appUserId = route === 'app' ? userId : undefined;
  // SHARE-07: 앱에 들어온(프로필까지 있는) 사용자의 오프라인 대기열만 업로드한다
  useItemSync(appUserId);
  useItemsSideEffects(appUserId, route);
  // SHOT-04: 붙인 스크린샷의 글자를 기기에서 읽어 대기열로 (실패해도 저장은 이미 됨)
  useOcrRunner(appUserId);
  // M8: 이미 알림을 허용한 브라우저면 웹 푸시 구독을 서버(push_tokens)와 맞춘다
  usePushSync(appUserId);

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
    // 하위 화면은 주소로 바로 들어와도(뒤로 갈 기록 없음) 뒤로 가기 화살표가 보이게 — 기록이 없으면 보관함으로
    <Stack screenOptions={{ headerShown: false, headerLeft: () => <HeaderBack /> }}>
      <Stack.Protected guard={route === 'app'}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="settings" options={{ headerShown: true, title: '마이페이지' }} />
        <Stack.Screen name="alerts" options={{ headerShown: true, title: '알림' }} />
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
      {/* 개인정보처리방침·이용약관: 로그인 전에도 열려야 한다(OAuth 콘솔에 넣는 공개 URL) */}
      <Stack.Screen name="privacy" options={{ headerShown: true, title: '개인정보처리방침' }} />
      <Stack.Screen name="terms" options={{ headerShown: true, title: '이용약관' }} />
    </Stack>
  );
}

/**
 * 로그인 상태가 바뀌면(로그인·프로필 완료·로그아웃) 정해진 화면으로 옮긴다 — Stack.Protected의 자동 선택에 맡기지 않는다.
 * 'loading'은 건너뛰고 마지막으로 확정된 상태와 비교한다(로그인 → 프로필 조회 중 → 프로필 입력).
 * 페이지를 처음 열어 처음 확정될 때(웹 OAuth 복귀 포함)는 지금 주소가 그 상태에서 열 수 있는 곳인지 본다(initialRouteTarget).
 */
function useAuthTransitionRedirect(route: AuthRoute) {
  const settled = useRef<SettledRoute | null>(null);
  const [target, setTarget] = useState<AuthTarget | null>(null);
  const pathname = usePathname();
  const hasShare = hasShareParams(useGlobalSearchParams<ShareParams>());
  useEffect(() => {
    // 주소만 바뀐 경우는 볼 일이 없다 — 상태가 확정·변경된 순간만
    if (route === 'loading' || route === settled.current) return;
    const prev = settled.current;
    const t = prev === null ? initialRouteTarget(route, { pathname, hasShare }) : authTransitionTarget(prev, route);
    settled.current = route;
    if (t) setTarget(t);
  }, [route, pathname, hasShare]);
  // 'loading' 동안은 Stack 대신 로딩 표시를 그리므로 상태가 바뀌면 Stack이 새로 붙는다.
  // 라우터가 준비된 뒤, Stack.Protected의 자체 이동보다 나중에(다음 틱) 옮겨야 덮이지 않는다
  const navReady = !!useRootNavigationState()?.key;
  useEffect(() => {
    if (!target || !navReady) return;
    const id = setTimeout(() => {
      router.replace(target);
      setTarget(null);
    }, 0);
    return () => clearTimeout(id);
  }, [target, navReady]);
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

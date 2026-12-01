import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useMyProfile } from '@/features/auth/profile-api';
import { signOut, useSession } from '@/features/auth/session';
import { useCategories } from '@/features/items/items-api';
import { useTheme } from '@/hooks/use-theme';

/**
 * S-SET 마이페이지 (PRD 6.2 "설정 — 카테고리 관리, 알림, 내보내기, 계정 삭제").
 * 지금: 프로필 · 카테고리 관리(CAT-02) · 로그아웃. 앞으로 이 화면에 붙일 것: 알림 설정(M8 REM), 데이터 내보내기·계정 삭제(M9 AUTH-04).
 */
export default function MyPageScreen() {
  const theme = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const { data: profile } = useMyProfile(userId);
  const { data: categories = [] } = useCategories(userId);
  // Link asChild의 자식에는 스타일 배열을 줄 수 없다(expo-router 오류) → 하나로 편다
  const rowStyle = StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement }]);

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.inner}>
        {profile && (
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.avatar, { backgroundColor: profile.avatar_color }]}>
              <ThemedText style={styles.avatarText}>{[...profile.display_name][0]}</ThemedText>
            </View>
            <ThemedText>{profile.display_name}</ThemedText>
          </View>
        )}

        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            보관함
          </ThemedText>
          <Link href="/categories" asChild>
            <Pressable accessibilityRole="link" accessibilityLabel={`카테고리 관리, ${categories.length}개`} style={rowStyle}>
              <ThemedText style={styles.flex}>카테고리 관리</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {categories.length}개 ›
              </ThemedText>
            </Pressable>
          </Link>
        </View>

        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            계정
          </ThemedText>
          <Pressable accessibilityRole="button" onPress={() => signOut()} style={rowStyle}>
            <ThemedText>로그아웃</ThemedText>
          </Pressable>
        </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: { padding: Spacing.four, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: 700 },
  section: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: 12, paddingHorizontal: Spacing.three },
  flex: { flex: 1 },
});

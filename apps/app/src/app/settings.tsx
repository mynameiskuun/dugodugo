import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useMyProfile } from '@/features/auth/profile-api';
import { signOut, useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

/** S-SET (M1: 프로필 확인·로그아웃만. 카테고리 관리 M2, 알림·내보내기·계정 삭제 M8~M9) */
export default function SettingsScreen() {
  const theme = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const { data: profile } = useMyProfile(userId);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.inner}>
        <ThemedText type="subtitle">설정</ThemedText>
        {profile && (
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.avatar, { backgroundColor: profile.avatar_color }]}>
              <ThemedText style={styles.avatarText}>{[...profile.display_name][0]}</ThemedText>
            </View>
            <ThemedText>{profile.display_name}</ThemedText>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => signOut()}
          style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText>로그아웃</ThemedText>
        </Pressable>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: { flex: 1, padding: Spacing.four, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: 700 },
  row: { minHeight: 48, borderRadius: 12, justifyContent: 'center', paddingHorizontal: Spacing.three },
});

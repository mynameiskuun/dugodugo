import { Link, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { AddSheet } from '@/features/add/add-sheet';
import { useAddSheet } from '@/features/add/add-sheet-store';
import { useSession } from '@/features/auth/session';
import { badgeCount } from '@/features/reminders/reminder-rules';
import { useReminders } from '@/features/reminders/reminders-api';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { nextThemePref, useThemePref } from '@/lib/theme-pref';

/**
 * 탭 화면 공통 상단 바 (어느 탭에서도 같은 자리에 고정): MOA · [＋ 추가] [알림] [화면 모드] [마이페이지]
 * REM-08 알림 배지 = 7일 이내 예정 알림 수 (하단 알림 탭에서 옮겨 옴)
 */
export function TopBar() {
  const theme = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const setPref = useThemePref((s) => s.set);
  const openAdd = useAddSheet((s) => s.open);
  const notice = useAddSheet((s) => s.notice);
  const setNotice = useAddSheet((s) => s.setNotice);
  const userId = useSession((s) => s.session?.user.id);
  const reminders = useReminders(userId);
  const badge = badgeCount(reminders.data ?? [], new Date());
  const shown = badge > 99 ? '99+' : String(badge);

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: theme.background, borderBottomColor: theme.backgroundSelected }]}>
      <View style={styles.bar}>
        <Pressable accessibilityRole="link" accessibilityLabel="MOA 보관함" onPress={() => router.navigate('/')} style={styles.brandButton}>
          <ThemedText type="subtitle" style={[styles.brand, { color: theme.link }]}>
            MOA
          </ThemedText>
        </Pressable>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" accessibilityLabel="추가" onPress={() => openAdd()} style={styles.iconButton}>
            <Icon name="plus" color={theme.text} />
          </Pressable>
          <Link href="/alerts" asChild>
            <Pressable accessibilityRole="link" accessibilityLabel={badge > 0 ? `알림, 예정 ${badge}개` : '알림'} style={styles.iconButton}>
              <Icon name="bell" color={theme.text} />
              {badge > 0 ? (
                <View style={styles.badge}>
                  <ThemedText style={styles.badgeText}>{shown}</ThemedText>
                </View>
              ) : null}
            </Pressable>
          </Link>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={scheme === 'dark' ? '밝은 화면으로' : '어두운 화면으로'}
            onPress={() => setPref(nextThemePref(scheme))}
            style={styles.iconButton}>
            <Icon name={scheme === 'dark' ? 'sun' : 'moon'} color={theme.text} />
          </Pressable>
          <Link href="/settings" asChild>
            <Pressable accessibilityRole="link" accessibilityLabel="마이페이지" style={styles.iconButton}>
              <Icon name="user" color={theme.text} />
            </Pressable>
          </Link>
        </View>
      </View>
      {notice ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`${notice} 닫기`} onPress={() => setNotice(null)} style={[styles.notice, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small" style={styles.flex}>
            {notice}
          </ThemedText>
          <Icon name="x" size={16} color={theme.textSecondary} />
        </Pressable>
      ) : null}
      <AddSheet />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { borderBottomWidth: StyleSheet.hairlineWidth },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingLeft: Spacing.four,
    paddingRight: Spacing.two,
    minHeight: 56,
  },
  brandButton: { minHeight: 44, justifyContent: 'center' },
  brand: { fontSize: 26, lineHeight: 32, fontWeight: 800, letterSpacing: 2 },
  actions: { flexDirection: 'row', alignItems: 'center' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: 4,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#E5484D',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: '#fff', fontSize: 11, lineHeight: 14, fontWeight: 700 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    marginHorizontal: Spacing.four,
    marginBottom: Spacing.two,
    padding: Spacing.three,
    borderRadius: 12,
    width: '100%',
    maxWidth: MaxContentWidth - Spacing.four * 2,
    alignSelf: 'center',
  },
  flex: { flex: 1 },
});

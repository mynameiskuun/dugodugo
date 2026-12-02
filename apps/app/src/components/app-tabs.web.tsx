import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { TABS } from '@/components/tabs';
import { Colors, MaxContentWidth, Spacing, WebFont } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { badgeCount } from '@/features/reminders/reminder-rules';
import { useReminders } from '@/features/reminders/reminders-api';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** 웹: 모바일 브라우저 기준 하단 탭 바 */
export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];
  // REM-08 알림 탭 배지 = 7일 이내 예정 알림 수
  const userId = useSession((s) => s.session?.user.id);
  const reminders = useReminders(userId);
  const alertsBadge = badgeCount(reminders.data ?? [], new Date());

  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList
        style={[
          styles.bar,
          { backgroundColor: colors.background, borderTopColor: colors.backgroundSelected },
        ]}>
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
            <TabButton
              label={tab.label}
              badge={tab.name === 'alerts' ? alertsBadge : 0}
              activeColor={colors.text}
              color={colors.textSecondary}
            />
          </TabTrigger>
        ))}
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = React.ComponentProps<typeof Pressable> & {
  label: string;
  /** 0이면 숨김 */
  badge: number;
  color: string;
  activeColor: string;
  /** TabTrigger(asChild)가 주입 */
  isFocused?: boolean;
};

function TabButton({ label, badge, color, activeColor, isFocused, ...props }: TabButtonProps) {
  const shown = badge > 99 ? '99+' : String(badge);
  return (
    <Pressable {...props} accessibilityRole="tab" accessibilityLabel={badge > 0 ? `${label}, 예정 ${badge}개` : label} style={styles.button}>
      <View style={styles.labelRow}>
        <Text style={[WebFont, styles.label, { color: isFocused ? activeColor : color }, isFocused && styles.active]}>{label}</Text>
        {badge > 0 ? (
          <View style={styles.badge}>
            <Text style={[WebFont, styles.badgeText]}>{shown}</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  slot: { flex: 1 },
  bar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingBottom: Spacing.two,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  button: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center' },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  label: { fontSize: 13 },
  badge: { minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: '#E5484D', alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  active: { fontWeight: '700' },
});

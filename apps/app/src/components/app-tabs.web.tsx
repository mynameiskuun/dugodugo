import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { Pressable, StyleSheet, Text } from 'react-native';

import { Icon, type IconName } from '@/components/icon';
import { TABS } from '@/components/tabs';
import { TopBar } from '@/components/top-bar';
import { Colors, MaxContentWidth, Spacing, WebFont } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** 웹: 위는 공통 상단 바(고정), 아래는 모바일 브라우저 기준 하단 탭 바 */
export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

  return (
    <Tabs style={[styles.root, { backgroundColor: colors.background }]}>
      <TopBar />
      <TabSlot style={styles.slot} />
      <TabList
        style={[
          styles.bar,
          { backgroundColor: colors.background, borderTopColor: colors.backgroundSelected },
        ]}>
        {TABS.map((tab) => (
          <TabTrigger key={tab.name} name={tab.name} href={tab.href} asChild>
            <TabButton label={tab.label} icon={tab.icon} activeColor={colors.text} color={colors.textSecondary} />
          </TabTrigger>
        ))}
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = React.ComponentProps<typeof Pressable> & {
  label: string;
  icon: IconName;
  color: string;
  activeColor: string;
  /** TabTrigger(asChild)가 주입 */
  isFocused?: boolean;
};

function TabButton({ label, icon, color, activeColor, isFocused, ...props }: TabButtonProps) {
  const c = isFocused ? activeColor : color;
  return (
    <Pressable {...props} accessibilityRole="tab" accessibilityState={{ selected: !!isFocused }} accessibilityLabel={label} style={styles.button}>
      <Icon name={icon} size={22} color={c} strokeWidth={isFocused ? 2.4 : 2} />
      <Text style={[WebFont, styles.label, { color: c }, isFocused && styles.active]}>{label}</Text>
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
  button: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 2, paddingTop: Spacing.one },
  label: { fontSize: 12 },
  active: { fontWeight: '700' },
});

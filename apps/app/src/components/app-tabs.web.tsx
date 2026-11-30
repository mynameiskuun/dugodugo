import { TabList, TabSlot, TabTrigger, Tabs } from 'expo-router/ui';
import { Pressable, StyleSheet, Text } from 'react-native';

import { TABS } from '@/components/tabs';
import { Colors, MaxContentWidth, Spacing } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

/** 웹: 모바일 브라우저 기준 하단 탭 바 */
export default function AppTabs() {
  const scheme = useColorScheme();
  const colors = Colors[scheme === 'dark' ? 'dark' : 'light'];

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
            <TabButton label={tab.label} activeColor={colors.text} color={colors.textSecondary} />
          </TabTrigger>
        ))}
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = React.ComponentProps<typeof Pressable> & {
  label: string;
  color: string;
  activeColor: string;
  /** TabTrigger(asChild)가 주입 */
  isFocused?: boolean;
};

function TabButton({ label, color, activeColor, isFocused, ...props }: TabButtonProps) {
  return (
    <Pressable {...props} accessibilityRole="tab" style={styles.button}>
      <Text style={[styles.label, { color: isFocused ? activeColor : color }, isFocused && styles.active]}>
        {label}
      </Text>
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
  label: { fontSize: 13 },
  active: { fontWeight: '700' },
});

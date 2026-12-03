import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = { label: string; selected: boolean; onPress: () => void; accessibilityLabel?: string };

export function Chip({ label, selected, onPress, accessibilityLabel }: Props) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      style={styles.hit}>
      <View style={[styles.chip, { backgroundColor: selected ? theme.text : theme.backgroundElement }]}>
        <ThemedText type="small" style={{ color: selected ? theme.background : theme.text }}>
          {label}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /** 누르는 영역 44px (PRD 11장 최소 터치 44pt) */
  hit: { minHeight: 44, justifyContent: 'center' },
  chip: { minHeight: 36, paddingHorizontal: Spacing.three, borderRadius: 18, justifyContent: 'center' },
});

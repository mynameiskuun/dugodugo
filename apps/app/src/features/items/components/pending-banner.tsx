import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** ITEM-04: 홈 상단 배너, N>0일 때만 */
export function PendingBanner({ count }: { count: number }) {
  const theme = useTheme();
  if (count <= 0) return null;
  return (
    <View style={[styles.banner, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="small">제목을 입력해야 검색되는 항목이 {count}개 있어요</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { marginHorizontal: Spacing.four, marginTop: Spacing.two, padding: Spacing.three, borderRadius: 12 },
});

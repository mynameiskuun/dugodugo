import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * ITEM-04: 홈 상단 배너, N>0일 때만.
 * ITEM-03 웹 대체(2026-12-01 결정): 앱을 열 때 자동으로 옮기지 않고 [지금 입력하기]로 차례 입력(1/N)을 시작한다
 */
export function PendingBanner({ count, onStart }: { count: number; onStart?: () => void }) {
  const theme = useTheme();
  if (count <= 0) return null;
  return (
    <View style={[styles.banner, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="small" style={styles.text}>
        제목을 입력해야 검색되는 항목이 {count}개 있어요
      </ThemedText>
      {onStart ? (
        <Pressable accessibilityRole="button" accessibilityLabel="지금 입력하기" onPress={onStart} style={styles.action}>
          <ThemedText type="linkPrimary">지금 입력하기</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, marginHorizontal: Spacing.four, marginTop: Spacing.two, paddingLeft: Spacing.three, paddingVertical: Spacing.one, paddingRight: Spacing.one, borderRadius: 12 },
  text: { flex: 1, paddingVertical: Spacing.two },
  action: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.two },
});

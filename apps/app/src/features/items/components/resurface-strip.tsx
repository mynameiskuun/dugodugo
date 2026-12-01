import { Link } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { daysUnseen } from '../resurface';
import type { Item } from '../types';

/** RESURF-01 홈 상단 "다시 볼 때가 됐어요" 가로 카드 (최대 3개) */
export function ResurfaceStrip({ items, now }: { items: readonly Item[]; now: Date }) {
  const theme = useTheme();
  if (!items.length) return null;
  return (
    <View style={styles.wrap}>
      <ThemedText type="smallBold" style={styles.heading}>
        다시 볼 때가 됐어요
      </ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {items.map((i) => {
          const days = i.last_viewed_at ? daysUnseen(i.last_viewed_at, now) : 0;
          return (
            <Link key={i.id} href={{ pathname: '/items/[id]', params: { id: i.id } }} asChild>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={`${i.title}, ${days}일 동안 안 봤어요`}
                style={StyleSheet.flatten([styles.card, { backgroundColor: theme.backgroundElement }])}>
                <ThemedText numberOfLines={2} style={styles.title}>
                  {i.title}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {days}일 동안 안 봤어요
                </ThemedText>
              </Pressable>
            </Link>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: Spacing.three, gap: Spacing.two },
  heading: { paddingHorizontal: Spacing.four },
  row: { paddingHorizontal: Spacing.four, gap: Spacing.two },
  card: { width: 200, minHeight: 84, borderRadius: 12, padding: Spacing.three, justifyContent: 'space-between', gap: Spacing.one },
  title: { fontWeight: 600 },
});

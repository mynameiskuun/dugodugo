import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { formatFireAt, reminderSummary, type Reminder } from '../reminder-rules';

/** RESURF-03 홈 "다가오는 알림" (14일 이내 예정 알림 최대 2개 — homeUpcoming). 탭하면 항목 상세 */
export function UpcomingStrip({
  reminders,
  titleOf,
  timeZone,
}: {
  reminders: readonly Reminder[];
  titleOf: ReadonlyMap<string, string | null>;
  timeZone: string | undefined;
}) {
  const theme = useTheme();
  if (!reminders.length) return null;
  return (
    <View style={styles.wrap}>
      <ThemedText type="smallBold">다가오는 알림</ThemedText>
      {reminders.map((r) => (
        <Link key={r.id} href={{ pathname: '/items/[id]', params: { id: r.item_id } }} asChild>
          <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement }])}>
            <ThemedText numberOfLines={1} style={styles.title}>
              {titleOf.get(r.item_id) || '제목 없는 항목'}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              {formatFireAt(r.next_fire_at, timeZone)} · {reminderSummary(r)}
            </ThemedText>
          </Pressable>
        </Link>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: Spacing.three, paddingHorizontal: Spacing.four, gap: Spacing.two },
  row: { borderRadius: 12, paddingVertical: Spacing.two, paddingHorizontal: Spacing.three, gap: Spacing.half, minHeight: 48 },
  title: { fontWeight: 600 },
});

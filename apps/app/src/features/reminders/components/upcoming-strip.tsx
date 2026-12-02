import { Link } from 'expo-router';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { formatFireAt, reminderSummary, type Reminder } from '../reminder-rules';

/** RESURF-03 "다가오는 알림" (14일 이내 예정 알림 최대 2개 — homeUpcoming). 탭하면 항목 상세. 2026-12-02부터 홈이 아니라 마이페이지(web-mvp 2-14) */
export function UpcomingStrip({
  reminders,
  titleOf,
  timeZone,
  heading = true,
  style,
}: {
  reminders: readonly Reminder[];
  titleOf: ReadonlyMap<string, string | null>;
  timeZone: string | undefined;
  heading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  if (!reminders.length) return null;
  return (
    <View style={[styles.wrap, style]}>
      {heading ? <ThemedText type="smallBold">다가오는 알림</ThemedText> : null}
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

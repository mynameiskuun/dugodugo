import { Link, router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useMyProfile } from '@/features/auth/profile-api';
import { useSession } from '@/features/auth/session';
import { PendingBanner } from '@/features/items/components/pending-banner';
import { inputGate, pendingIdsOf } from '@/features/items/input-gate';
import { pendingCount } from '@/features/items/item-filters';
import { useItems } from '@/features/items/items-api';
import { PushNotice } from '@/features/reminders/components/push-notice';
import { formatFireAt, reminderSummary, scheduled } from '@/features/reminders/reminder-rules';
import { useDeliveries, usePushState, useReminders } from '@/features/reminders/reminders-api';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase/client';
import { enablePush } from '@/lib/web-push';

/** S-ALERTS 알림 화면(상단 바 [알림], 2026-12-02 하단 탭에서 옮김): ITEM-04 제목 입력 안내, REM-06 예정된 알림(발송 시각순)·받은 알림(최근 50개), 탭하면 항목 상세(REM-05), REM-09 권한 안내 */
export default function AlertsScreen() {
  const theme = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const timeZone = useMyProfile(userId).data?.timezone;
  const { items } = useItems(userId);
  const reminders = useReminders(userId);
  const deliveries = useDeliveries(userId);
  const [pushState, setPushState] = usePushState();
  const [enabling, setEnabling] = useState(false);
  const titleOf = useMemo(() => new Map(items.map((i) => [i.id, i.title])), [items]);
  const upcoming = useMemo(() => scheduled(reminders.data ?? []), [reminders.data]);
  const received = deliveries.data ?? [];

  async function enable() {
    if (!userId || enabling) return;
    setEnabling(true);
    try {
      setPushState(await enablePush(supabase, userId));
    } finally {
      setEnabling(false);
    }
  }

  const rowStyle = StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement }]);
  const title = (itemId: string | null) => (itemId ? titleOf.get(itemId) : undefined);

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
          {/* ITEM-04: 제목이 없어 검색되지 않는 항목 → [지금 입력하기]로 차례 입력 (ITEM-03 웹 대체) */}
          <PendingBanner
            count={pendingCount(items)}
            style={styles.pending}
            onStart={() => {
              const first = inputGate.begin(pendingIdsOf(items));
              if (first) router.push({ pathname: '/items/[id]/input', params: { id: first, via: 'gate' } });
            }}
          />
          <PushNotice state={pushState} busy={enabling} onEnable={enable} />

          <View style={styles.section}>
            <ThemedText type="smallBold">예정된 알림</ThemedText>
            {reminders.isLoading ? (
              <ActivityIndicator />
            ) : reminders.error ? (
              <ThemedText type="small" themeColor="textSecondary">
                알림을 불러오지 못했어요
              </ThemedText>
            ) : upcoming.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                예정된 알림이 없어요. 항목 상세에서 알림을 설정해 보세요
              </ThemedText>
            ) : (
              upcoming.map((r) => (
                <Link key={r.id} href={{ pathname: '/items/[id]', params: { id: r.item_id } }} asChild>
                  <Pressable accessibilityRole="link" style={rowStyle}>
                    <ThemedText numberOfLines={1} style={styles.title}>
                      {title(r.item_id) || '제목 없는 항목'}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatFireAt(r.next_fire_at, timeZone)} · {reminderSummary(r)}
                    </ThemedText>
                  </Pressable>
                </Link>
              ))
            )}
          </View>

          <View style={styles.section}>
            <ThemedText type="smallBold">받은 알림</ThemedText>
            {deliveries.isLoading ? (
              <ActivityIndicator />
            ) : received.length === 0 ? (
              <ThemedText type="small" themeColor="textSecondary">
                아직 받은 알림이 없어요
              </ThemedText>
            ) : (
              received.map((d) => {
                const t = title(d.item_id);
                const body = (
                  <>
                    <ThemedText numberOfLines={1} style={styles.title} themeColor={d.item_id && titleOf.has(d.item_id) ? 'text' : 'textSecondary'}>
                      {d.item_id && titleOf.has(d.item_id) ? t || '제목 없는 항목' : '삭제된 항목'}
                    </ThemedText>
                    <ThemedText type="small" themeColor="textSecondary">
                      {formatFireAt(d.fire_at, timeZone)}
                      {d.sent_at ? '' : ' · 푸시는 보내지 않았어요'}
                    </ThemedText>
                  </>
                );
                return d.item_id && titleOf.has(d.item_id) ? (
                  <Link key={d.id} href={{ pathname: '/items/[id]', params: { id: d.item_id } }} asChild>
                    <Pressable accessibilityRole="link" style={rowStyle}>
                      {body}
                    </Pressable>
                  </Link>
                ) : (
                  <View key={d.id} style={rowStyle}>
                    {body}
                  </View>
                );
              })
            )}
          </View>
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.four, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  pending: { marginHorizontal: 0, marginTop: 0 },
  section: { gap: Spacing.two },
  row: { borderRadius: 12, padding: Spacing.three, gap: Spacing.one, minHeight: 56 },
  title: { fontWeight: 600 },
});

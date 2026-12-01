import { Link } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Thumbnail } from '@/features/preview/components/thumbnail';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { formatDate } from '../format-date';
import { itemHref } from '../item-href';
import { doneLabel } from '../item-rules';
import { platformLabel } from '../platform-label';
import type { Item } from '../types';

/** timeZone: 사용자 시간대(profiles.timezone) */
type Props = { item: Item; categoryName: string | null; timeZone?: string; firstShotUri?: string | null };

/** 보관함 카드. ITEM-02: 제목 없는 항목은 "정보 입력 필요" 배지, 탭하면 S-INPUT. PREVIEW-05 썸네일 */
export function ItemCard({ item, categoryName, timeZone, firstShotUri }: Props) {
  const theme = useTheme();
  const meta = [platformLabel(item.platform), categoryName].filter(Boolean).join(' · ');
  const href = itemHref(item);
  return (
    // Link asChild(Slot)는 스타일 배열을 받지 않는다 → flatten
    <Link href={href} asChild>
      <Pressable accessibilityRole="link" style={StyleSheet.flatten([styles.card, { backgroundColor: theme.backgroundElement }])}>
        <Thumbnail item={item} variant="card" firstShotUri={firstShotUri} />
        <View style={styles.body}>
          <View style={styles.titleRow}>
            {item.status === 'pending' ? (
              <View style={styles.badge}>
                <ThemedText type="smallBold" style={styles.badgeText}>
                  정보 입력 필요
                </ThemedText>
              </View>
            ) : (
              <ThemedText numberOfLines={2} style={styles.title}>
                {item.title}
              </ThemedText>
            )}
          </View>
          <View style={styles.metaRow}>
            {meta ? (
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={1} style={styles.meta}>
                {meta}
              </ThemedText>
            ) : null}
            {item.is_done && item.done_at ? (
              <ThemedText type="small" themeColor="textSecondary">
                ✓ {doneLabel(categoryName)} {formatDate(item.done_at, timeZone)}
              </ThemedText>
            ) : null}
          </View>
          {item.status === 'pending' && item.url ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {item.url}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.three, borderRadius: 12, gap: Spacing.three, minHeight: 64, flexDirection: 'row', alignItems: 'center' },
  body: { flex: 1, gap: Spacing.one },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
  badge: { backgroundColor: '#F76B15', borderRadius: 6, paddingHorizontal: Spacing.two, paddingVertical: Spacing.half },
  badgeText: { color: '#fff' },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.two },
  meta: { flex: 1 },
});

import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { platformLabel } from '@/features/items/platform-label';
import { useTheme } from '@/hooks/use-theme';

import type { MergePair } from '../merge-candidates';

type Props = { pair: MergePair; busy: boolean; error: string | null; onMerge: () => void; onDismiss: () => void };

/** CLIP-03 부록 B "같은 게시물인가요?" [하나로 합치기] [아니요] */
export function MergeBanner({ pair, busy, error, onMerge, onDismiss }: Props) {
  const theme = useTheme();
  const linkName = pair.link.title ?? `${platformLabel(pair.link.platform) ?? '웹'} 링크`;
  const shotName = pair.shot.title ?? `스크린샷 ${pair.shotCount}장`;
  return (
    <View style={[styles.box, { backgroundColor: theme.backgroundElement }]} accessibilityRole="summary">
      <ThemedText type="smallBold">같은 게시물인가요?</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
        {linkName} · {shotName}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        합치면 스크린샷·메모·카테고리가 링크 항목으로 옮겨져요
      </ThemedText>
      {error ? (
        <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
          {error}
        </ThemedText>
      ) : null}
      <View style={styles.actions}>
        <Pressable accessibilityRole="button" accessibilityLabel="하나로 합치기" disabled={busy} onPress={onMerge} style={[styles.button, styles.primary]}>
          {busy ? <ActivityIndicator color="#fff" /> : <ThemedText style={styles.primaryText}>하나로 합치기</ThemedText>}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="아니요" disabled={busy} onPress={onDismiss} style={styles.button}>
          <ThemedText>아니요</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: Spacing.three, borderRadius: 12, gap: Spacing.one },
  actions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
  button: { minHeight: 44, paddingHorizontal: Spacing.three, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#0B68CB' },
  primaryText: { color: '#fff', fontWeight: 700 },
  error: { color: '#E5484D' },
});

import { useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { canReadClipboard, readClipboardText } from '@/lib/clipboard';

import { CLIP_NO_LINK, CLIP_READ_FAILED, clipBannerText, clipOffer, type ClipOffer } from '../clip-offer';

const noSubscribe = () => () => {};

/**
 * CLIP-01·02 (웹 대체안): [복사한 링크 저장]을 누르면 클립보드를 읽고 링크가 있으면
 * "복사한 {플랫폼} 링크를 저장할까요?" [저장] [닫기]. 저장은 공유와 같은 흐름(onSave → /share).
 */
export function ClipBanner({ onSave, read = readClipboardText }: { onSave: (offer: ClipOffer) => void; read?: () => Promise<string | null> }) {
  const theme = useTheme();
  // 정적 렌더링(SSG)에는 클립보드가 없다 → 서버 스냅샷 false
  const available = useSyncExternalStore(noSubscribe, canReadClipboard, () => false);
  const [offer, setOffer] = useState<ClipOffer | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  if (!available) return null;

  async function check() {
    setNotice(null);
    const text = await read();
    if (text === null) return setNotice(CLIP_READ_FAILED);
    const found = clipOffer(text);
    if (!found) return setNotice(CLIP_NO_LINK);
    setOffer(found);
  }

  if (offer) {
    return (
      <View style={[styles.box, { backgroundColor: theme.backgroundElement }]}>
        <ThemedText type="smallBold">{clipBannerText(offer.label)}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {offer.link.url}
        </ThemedText>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="저장"
            onPress={() => {
              setOffer(null);
              onSave(offer);
            }}
            style={[styles.button, styles.primary]}>
            <ThemedText style={styles.primaryText}>저장</ThemedText>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={() => setOffer(null)} style={styles.button}>
            <ThemedText>닫기</ThemedText>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel="복사한 링크 저장" onPress={check} style={styles.trigger}>
        <ThemedText type="linkPrimary">복사한 링크 저장</ThemedText>
      </Pressable>
      {notice ? (
        <ThemedText type="small" themeColor="textSecondary" accessibilityRole="alert">
          {notice}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: Spacing.three, borderRadius: 12, gap: Spacing.one },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, flexWrap: 'wrap' },
  trigger: { minHeight: 44, justifyContent: 'center' },
  actions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.one },
  button: { minHeight: 44, paddingHorizontal: Spacing.three, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#208AEF' },
  primaryText: { color: '#fff', fontWeight: 700 },
});

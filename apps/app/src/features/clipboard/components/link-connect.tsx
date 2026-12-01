import { useState, useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { canReadClipboard, readClipboardText } from '@/lib/clipboard';

import { CLIP_NO_LINK, CLIP_READ_FAILED, clipOffer, linkPatchFrom } from '../clip-offer';

const noSubscribe = () => () => {};

/**
 * CLIP-04 "상세에서 클립보드에 URL이 있으면 [이 링크 연결]" — 웹은 미리 확인할 수 없어(권한 팝업)
 * 링크 없는 아이템 상세에 [복사한 링크 연결]을 두고, 누르면 읽어서 링크가 있으면 연결한다.
 */
export function LinkConnect({
  onConnect,
  read = readClipboardText,
}: {
  onConnect: (patch: ReturnType<typeof linkPatchFrom>) => void | Promise<void>;
  read?: () => Promise<string | null>;
}) {
  const theme = useTheme();
  const available = useSyncExternalStore(noSubscribe, canReadClipboard, () => false);
  const [notice, setNotice] = useState<string | null>(null);
  if (!available) return null;

  async function connect() {
    setNotice(null);
    const text = await read();
    if (text === null) return setNotice(CLIP_READ_FAILED);
    const offer = clipOffer(text);
    if (!offer) return setNotice(CLIP_NO_LINK);
    await onConnect(linkPatchFrom(offer));
  }

  return (
    <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="복사한 링크 연결" onPress={connect} style={styles.button}>
        <ThemedText type="smallBold">복사한 링크 연결</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          원본 게시물 링크를 복사한 뒤 누르면 이 항목에 붙여요
        </ThemedText>
      </Pressable>
      {notice ? (
        <ThemedText type="small" accessibilityRole="alert" style={styles.notice}>
          {notice}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { borderRadius: 12, padding: Spacing.three, gap: Spacing.one },
  button: { minHeight: 44, justifyContent: 'center', gap: Spacing.half },
  notice: { color: '#E5484D' },
});

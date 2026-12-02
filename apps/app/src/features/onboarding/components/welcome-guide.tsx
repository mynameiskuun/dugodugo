import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';
import { isIOSUserAgent } from '@/lib/web-push-rules';

import { guidePages, guideSeenKey, type GuideEnv } from '../onboarding-rules';

function guideEnv(): GuideEnv {
  if (Platform.OS !== 'web') return { os: Platform.OS === 'ios' ? 'ios' : 'android', standalone: true };
  if (typeof navigator === 'undefined') return { os: 'other', standalone: false };
  const ua = navigator.userAgent;
  const os = isIOSUserAgent(ua, navigator.maxTouchPoints ?? 0) ? 'ios' : /Android/.test(ua) ? 'android' : 'other';
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  return { os, standalone };
}

/** SET-03 첫 실행 사용 안내를 이 사용자가 아직 안 봤으면 true. close()는 다시 띄우지 않게 기록 */
export function useWelcomeGuide(userId: string | undefined) {
  const [open, setOpen] = useState(() => (userId ? kvGetSync(guideSeenKey(userId)) === null : false));
  return {
    open: open && !!userId,
    show: () => setOpen(true),
    close: () => {
      if (userId) kvSetSync(guideSeenKey(userId), '1');
      setOpen(false);
    },
  };
}

/** SET-03 사용 안내 (3장 이내, 언제든 건너뛰기) */
export function WelcomeGuide({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const theme = useTheme();
  const pages = useMemo(() => guidePages(guideEnv()), []);
  const [index, setIndex] = useState(0);
  const page = pages[Math.min(index, pages.length - 1)];
  const last = index >= pages.length - 1;

  function close() {
    setIndex(0);
    onClose();
  }

  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: theme.background }]} accessibilityViewIsModal>
          <ThemedText type="small" themeColor="textSecondary">
            사용 안내 {index + 1}/{pages.length}
          </ThemedText>
          <ThemedText type="subtitle" accessibilityRole="header">
            {page.title}
          </ThemedText>
          <ThemedText>{page.body}</ThemedText>
          <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {pages.map((p, i) => (
              <View key={p.key} style={[styles.dot, { backgroundColor: i === index ? theme.text : theme.backgroundSelected }]} />
            ))}
          </View>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={close} style={styles.button}>
              <ThemedText themeColor="textSecondary">{last ? '닫기' : '건너뛰기'}</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => (last ? close() : setIndex(index + 1))}
              style={[styles.button, styles.primary]}>
              <ThemedText style={styles.primaryText}>{last ? '시작하기' : '다음'}</ThemedText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  sheet: { width: '100%', maxWidth: 420, borderRadius: 16, padding: Spacing.four, gap: Spacing.three },
  dots: { flexDirection: 'row', gap: Spacing.one, justifyContent: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: Spacing.two },
  button: { minHeight: 44, minWidth: 44, paddingHorizontal: Spacing.three, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  primary: { backgroundColor: '#208AEF' },
  primaryText: { color: '#fff', fontWeight: 700 },
});

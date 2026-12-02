import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { pushNotice, type PushState } from '@/lib/web-push-rules';

/**
 * REM-09 알림 권한 안내. 허용 전이면 [알림 켜기](사용자가 눌러야 권한을 묻는다 — SET-04),
 * 거부했으면 "알림이 꺼져 있어요" + 브라우저 설정 안내 (웹은 앱이 설정 화면을 열 수 없다 — web-mvp 2-10)
 */
export function PushNotice({ state, onEnable, busy }: { state: PushState; onEnable: () => void; busy?: boolean }) {
  const notice = pushNotice(state);
  if (!notice) return null;
  return (
    <View style={[styles.box, state === 'denied' ? styles.warn : styles.info]} accessibilityRole="alert">
      <ThemedText type="smallBold">{notice.title}</ThemedText>
      <ThemedText type="small">{notice.body}</ThemedText>
      {state === 'default' ? (
        <Pressable accessibilityRole="button" disabled={busy} onPress={onEnable} style={styles.button}>
          <ThemedText type="linkPrimary">{busy ? '확인 중…' : '알림 켜기'}</ThemedText>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 12, padding: Spacing.three, gap: Spacing.one },
  info: { backgroundColor: 'rgba(32,138,239,0.12)' },
  warn: { backgroundColor: 'rgba(247,107,21,0.15)' },
  button: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});

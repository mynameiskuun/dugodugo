import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

import { SETTINGS_ERROR, timezoneLabel } from '../settings-rules';
import { useTimezonePrompt } from '../settings-api';

/**
 * PRD 12장 "기기 시간대 변경: 다음 앱 실행 시 profiles.timezone 갱신 여부를 묻고, 갱신하면 예정 알림 재계산".
 * 보관함 위 배너로 묻는다 — [바꾸기]면 서버가 알림 시각을 다시 계산, [그대로 두기]면 이 기기 시간대에 대해서는 다시 묻지 않는다.
 */
export function TimezoneBanner({ userId, profileTz }: { userId: string | undefined; profileTz: string | undefined }) {
  const tz = useTimezonePrompt(userId, profileTz);
  if (!tz.ask || !tz.deviceTz || !profileTz) return null;
  const deviceTz = tz.deviceTz;
  return (
    <View style={styles.box} accessibilityRole="alert">
      <ThemedText type="smallBold">기기 시간대가 바뀌었어요</ThemedText>
      <ThemedText type="small">
        지금 기기는 {timezoneLabel(deviceTz)}, 알림은 {timezoneLabel(profileTz)} 기준이에요. 알림 시각을 기기 시간대에 맞출까요?
      </ThemedText>
      {tz.error ? (
        <ThemedText type="small" style={styles.error}>
          {SETTINGS_ERROR[tz.error]}
        </ThemedText>
      ) : null}
      <View style={styles.row}>
        <Pressable accessibilityRole="button" disabled={tz.busy} onPress={() => void tz.apply(deviceTz)} style={styles.button}>
          <ThemedText type="linkPrimary">{tz.busy ? '바꾸는 중…' : '기기 시간대로 바꾸기'}</ThemedText>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={tz.busy} onPress={tz.dismiss} style={styles.button}>
          <ThemedText type="link">그대로 두기</ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 12, padding: Spacing.three, gap: Spacing.one, backgroundColor: 'rgba(32,138,239,0.12)' },
  row: { flexDirection: 'row', gap: Spacing.three },
  button: { minHeight: 44, justifyContent: 'center' },
  error: { color: '#E5484D' },
});

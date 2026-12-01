import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

/** SHOT-01 실행 취소 토스트 (5초) */
export function UndoToast({ message, onUndo }: { message: string; onUndo: () => void }) {
  return (
    <View style={styles.toast} accessibilityLiveRegion="polite" role="status">
      <ThemedText type="small" style={styles.text}>
        {message}
      </ThemedText>
      <Pressable accessibilityRole="button" accessibilityLabel="실행 취소" onPress={onUndo} style={styles.button}>
        <ThemedText type="smallBold" style={styles.undo}>
          실행 취소
        </ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    backgroundColor: '#1F2328',
    borderRadius: 10,
    paddingLeft: Spacing.three,
  },
  text: { color: '#fff', flex: 1 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three },
  undo: { color: '#7CC4FF' },
});

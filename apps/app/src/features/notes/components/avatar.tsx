import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';

/** 멤버 아바타: 색 원 + 이름 첫 글자 */
export function Avatar({ name, color, size = 28 }: { name: string; color: string; size?: number }) {
  return (
    <View
      accessibilityLabel={name}
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
      <ThemedText style={[styles.text, { fontSize: size * 0.45, lineHeight: size }]}>{[...name][0] ?? '?'}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#fff' },
  text: { color: '#fff', fontWeight: 700 },
});

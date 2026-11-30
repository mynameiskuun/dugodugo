import { Link } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { PlaceholderScreen } from '@/components/placeholder-screen';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

export default function Screen() {
  return (
    <View style={styles.container}>
      <PlaceholderScreen screenId="S-HOME" title="보관함" milestone="M2" />
      <Link href="/settings" style={styles.settings} accessibilityLabel="설정">
        <ThemedText type="linkPrimary">설정</ThemedText>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  settings: { position: 'absolute', top: Spacing.five, right: Spacing.four, minHeight: 44, padding: Spacing.two },
});

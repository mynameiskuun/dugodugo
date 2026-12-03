import { Link } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { DevLoginButtons } from '@/features/auth/dev-login-buttons';
import { signInWithProvider } from '@/features/auth/oauth';
import { OAUTH_PROVIDERS, type OAuthProvider } from '@/features/auth/oauth-types';
import { useTheme } from '@/hooks/use-theme';

/** S-ONB 로그인 (AUTH-01) */
export default function LoginScreen() {
  const [pending, setPending] = useState<OAuthProvider | null>(null);
  const [error, setError] = useState<string | null>(null);
  const theme = useTheme();
  const linkStyle = StyleSheet.flatten([styles.legalLink, { color: theme.link }]);

  async function onPress(provider: OAuthProvider) {
    setPending(provider);
    setError(null);
    try {
      await signInWithProvider(provider);
    } catch {
      setError('로그인하지 못했어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setPending(null);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.inner}>
        <View style={styles.header}>
          <ThemedText type="subtitle">두고두고</ThemedText>
          <ThemedText themeColor="textSecondary">SNS에 저장한 게시물을 모아 두고, 언제든 다시 꺼내 봐요</ThemedText>
        </View>

        <View style={styles.buttons}>
          {OAUTH_PROVIDERS.map(({ provider, label, background, color }) => (
            <Pressable
              key={provider}
              accessibilityRole="button"
              accessibilityLabel={label}
              disabled={pending !== null}
              onPress={() => onPress(provider)}
              style={({ pressed }) => [
                styles.button,
                { backgroundColor: background, opacity: pressed || (pending && pending !== provider) ? 0.6 : 1 },
              ]}>
              {pending === provider ? (
                <ActivityIndicator color={color} />
              ) : (
                <ThemedText style={{ color }}>{label}</ThemedText>
              )}
            </Pressable>
          ))}
          {error && (
            <ThemedText type="small" style={styles.error} accessibilityRole="alert">
              {error}
            </ThemedText>
          )}
          <DevLoginButtons />
          <ThemedText type="small" themeColor="textSecondary" style={styles.consent}>
            로그인하면{' '}
            <Link href="/terms" style={linkStyle}>
              이용약관
            </Link>
            과{' '}
            <Link href="/privacy" style={linkStyle}>
              개인정보처리방침
            </Link>
            에 동의하게 돼요.
          </ThemedText>
        </View>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: {
    flex: 1,
    justifyContent: 'space-between',
    padding: Spacing.four,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  header: { marginTop: Spacing.six, gap: Spacing.two },
  buttons: { gap: Spacing.three, marginBottom: Spacing.five },
  button: {
    minHeight: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#D0D0D0',
  },
  error: { color: '#E5484D', textAlign: 'center' },
  consent: { textAlign: 'center' },
  legalLink: { textDecorationLine: 'underline' },
});

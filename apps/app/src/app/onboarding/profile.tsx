import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing, WebFont } from '@/constants/theme';
import { useCreateProfile } from '@/features/auth/profile-api';
import {
  AVATAR_COLORS,
  DISPLAY_NAME_ERROR,
  DISPLAY_NAME_MAX,
  defaultAvatarColor,
  validateDisplayName,
  type AvatarColor,
} from '@/features/auth/profile-rules';
import { signOut, useSession } from '@/features/auth/session';
import { useTheme } from '@/hooks/use-theme';

/** AUTH-02: 표시 이름(2~12자)·아바타 색. 프로필이 생기면 기본 카테고리가 만들어진다 (CAT-01, DB 트리거) */
export default function ProfileOnboardingScreen() {
  const theme = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const metaName = useSession((s) => s.session?.user.user_metadata?.name as string | undefined);
  const [name, setName] = useState(() => (metaName ? [...metaName].slice(0, DISPLAY_NAME_MAX).join('') : ''));
  const [color, setColor] = useState<AvatarColor>(() => defaultAvatarColor(userId ?? ''));
  const [touched, setTouched] = useState(false);
  const create = useCreateProfile();

  const result = validateDisplayName(name);
  const showError = touched && !result.ok;

  function onSubmit() {
    setTouched(true);
    if (!result.ok || !userId) return;
    create.mutate({ userId, displayName: result.value, avatarColor: color });
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView style={styles.inner}>
        <View style={styles.form}>
          <ThemedText type="subtitle">프로필 만들기</ThemedText>
          <ThemedText themeColor="textSecondary">공유 노트에서 다른 멤버에게 이 이름이 보여요</ThemedText>

          <View style={[styles.avatar, { backgroundColor: color }]}>
            <ThemedText style={styles.avatarText}>{result.ok ? [...result.value][0] : '?'}</ThemedText>
          </View>

          <ThemedText type="smallBold">표시 이름</ThemedText>
          <TextInput
            value={name}
            onChangeText={setName}
            onBlur={() => setTouched(true)}
            placeholder="2~12자"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="표시 이름"
            autoFocus
            returnKeyType="done"
            onSubmitEditing={onSubmit}
            style={[styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }]}
          />
          {showError && (
            <ThemedText type="small" style={styles.error} accessibilityRole="alert">
              {DISPLAY_NAME_ERROR[result.reason]}
            </ThemedText>
          )}

          <ThemedText type="smallBold">아바타 색</ThemedText>
          <View style={styles.colors} accessibilityRole="radiogroup">
            {AVATAR_COLORS.map((c) => (
              <Pressable
                key={c}
                accessibilityRole="radio"
                accessibilityState={{ selected: c === color }}
                accessibilityLabel={`색 ${c}`}
                onPress={() => setColor(c)}
                style={[styles.swatch, { backgroundColor: c }, c === color && { borderColor: theme.text, borderWidth: 3 }]}
              />
            ))}
          </View>
        </View>

        <View style={styles.footer}>
          {create.isError && (
            <ThemedText type="small" style={styles.error} accessibilityRole="alert">
              저장하지 못했어요. 다시 시도해 주세요.
            </ThemedText>
          )}
          <Pressable
            accessibilityRole="button"
            disabled={create.isPending}
            onPress={onSubmit}
            style={({ pressed }) => [styles.primary, { opacity: pressed || create.isPending ? 0.7 : 1 }]}>
            {create.isPending ? <ActivityIndicator color="#fff" /> : <ThemedText style={styles.primaryText}>시작하기</ThemedText>}
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => signOut()} style={styles.secondary}>
            <ThemedText type="small" themeColor="textSecondary">
              다른 계정으로 로그인
            </ThemedText>
          </Pressable>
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
  form: { gap: Spacing.two, marginTop: Spacing.four },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginVertical: Spacing.three,
  },
  avatarText: { color: '#fff', fontSize: 28, lineHeight: 34, fontWeight: 700 },
  input: { minHeight: 48, borderRadius: 10, paddingHorizontal: Spacing.three, fontSize: 16 },
  colors: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.three },
  swatch: { width: 44, height: 44, borderRadius: 22 },
  error: { color: '#E5484D' },
  footer: { gap: Spacing.two, marginBottom: Spacing.four },
  primary: { minHeight: 52, borderRadius: 12, backgroundColor: '#0B68CB', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 700 },
  secondary: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});

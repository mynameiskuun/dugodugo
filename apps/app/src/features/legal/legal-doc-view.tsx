import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';

import { LEGAL_EFFECTIVE_DATE, type LegalDoc } from './legal-docs';

/** 개인정보처리방침·이용약관 공용 화면 — 로그인 없이 열린다(카카오·Google 콘솔에 넣는 공개 URL) */
export function LegalDocView({ doc }: { doc: LegalDoc }) {
  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.inner}>
        <ThemedText type="small" themeColor="textSecondary">
          시행일 {LEGAL_EFFECTIVE_DATE}
        </ThemedText>
        <ThemedText>{doc.intro}</ThemedText>
        {doc.sections.map((s) => (
          <View key={s.heading} style={styles.section}>
            <ThemedText type="smallBold" accessibilityRole="header">
              {s.heading}
            </ThemedText>
            {s.body.map((p) => (
              <ThemedText key={p} type="small">
                {p}
              </ThemedText>
            ))}
          </View>
        ))}
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: {
    padding: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.three,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
  section: { gap: Spacing.two },
});

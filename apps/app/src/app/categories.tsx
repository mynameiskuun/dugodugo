import { ScrollView, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { CategoryManager } from '@/features/categories/components/category-manager';
import { useCategoryManager } from '@/features/categories/use-category-manager';

/** S-SET 카테고리 관리 (CAT-02). 서버에 바로 반영되므로 연결돼 있어야 한다 */
export default function CategoriesScreen() {
  const userId = useSession((s) => s.session?.user.id);
  const manager = useCategoryManager(userId);
  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.inner} keyboardShouldPersistTaps="handled">
        <ThemedText type="small" themeColor="textSecondary">
          보관함 칩과 입력 화면에 이 순서대로 보여요. 삭제한 카테고리의 항목은 미분류로 남아요.
        </ThemedText>
        <CategoryManager {...manager} />
      </ScrollView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: { padding: Spacing.four, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
});

import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { useSession } from '@/features/auth/session';
import { ItemForm, type ItemFormValues } from '@/features/items/components/item-form';
import { updateItem, useCategories, useItem } from '@/features/items/items-api';

/** S-EDIT: ITEM-06 제목·카테고리·메모 수정. 제목을 채우면 pending → ready (서버 트리거와 같은 규칙) */
export default function EditItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const userId = useSession((s) => s.session?.user.id);
  const { item, isLoading } = useItem(userId, id);
  const { data: categories = [] } = useCategories(userId);

  if (!item) {
    return (
      <ThemedView style={styles.center}>
        {isLoading ? <ActivityIndicator /> : <ThemedText themeColor="textSecondary">항목을 찾을 수 없어요</ThemedText>}
      </ThemedView>
    );
  }

  async function save({ title, categoryId, memo }: ItemFormValues) {
    if (!userId || !item) return;
    await updateItem(userId, item.id, { title, category_id: categoryId, memo });
    router.back();
  }

  return (
    <ThemedView style={styles.container}>
      <ItemForm
        key={item.id}
        withLink={false}
        initial={{ title: item.title, categoryId: item.category_id, memo: item.memo }}
        categories={categories}
        submitLabel="저장"
        onSubmit={save}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

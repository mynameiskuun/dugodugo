import { router } from 'expo-router';

import { ThemedView } from '@/components/themed-view';
import { useSession } from '@/features/auth/session';
import { ItemForm, type ItemFormValues } from '@/features/items/components/item-form';
import { createItem, useCategories } from '@/features/items/items-api';

/** 링크 붙여넣기로 새 항목 저장 (M2 완료 기준, 웹 CLIP-01 대체 경로). 대기열에 먼저 쓰므로 오프라인에서도 저장된다 */
export default function NewItemScreen() {
  const userId = useSession((s) => s.session?.user.id);
  const { data: categories = [] } = useCategories(userId);

  async function save({ title, categoryId, memo, link }: ItemFormValues) {
    if (!userId || !link?.url) return;
    await createItem(userId, {
      url: link.url,
      url_raw: link.urlRaw,
      platform: link.platform,
      is_closed: link.isClosed,
      title,
      category_id: categoryId,
      memo,
    });
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <ItemForm withLink categories={categories} submitLabel="저장" onSubmit={save} />
    </ThemedView>
  );
}

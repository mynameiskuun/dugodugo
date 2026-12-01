import { router } from 'expo-router';
import { useState } from 'react';

import { ThemedView } from '@/components/themed-view';
import { useSession } from '@/features/auth/session';
import { ItemForm, type ItemFormValues } from '@/features/items/components/item-form';
import { createItem, findExistingItem, useCategories, useItems } from '@/features/items/items-api';
import { DuplicateDialog } from '@/features/share/components/duplicate-dialog';

/**
 * 링크 붙여넣기로 새 항목 저장 (M2 완료 기준, iPhone 웹의 SHARE-01 대체 경로 — web-mvp 1장).
 * 대기열에 먼저 쓰므로 오프라인에서도 저장된다. 같은 링크가 있으면 먼저 묻는다 (SHARE-09).
 */
export default function NewItemScreen() {
  const userId = useSession((s) => s.session?.user.id);
  const { data: categories = [] } = useCategories(userId);
  const { items } = useItems(userId);
  const [duplicate, setDuplicate] = useState<{ existingId: string; values: ItemFormValues } | null>(null);

  async function create({ title, categoryId, memo, link }: ItemFormValues) {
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

  async function save(values: ItemFormValues) {
    if (!userId || !values.link?.url) return;
    const existingId = await findExistingItem(userId, values.link.url, items);
    if (existingId) setDuplicate({ existingId, values });
    else await create(values);
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <ItemForm withLink categories={categories} submitLabel="저장" onSubmit={save} />
      <DuplicateDialog
        visible={!!duplicate}
        onSaveAnyway={() => {
          const values = duplicate?.values;
          setDuplicate(null);
          if (values) void create(values);
        }}
        onOpenExisting={() => {
          const id = duplicate?.existingId;
          setDuplicate(null);
          if (id) router.replace({ pathname: '/items/[id]', params: { id } });
        }}
        onDismiss={() => setDuplicate(null)}
      />
    </ThemedView>
  );
}

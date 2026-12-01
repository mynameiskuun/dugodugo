import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { ThemedView } from '@/components/themed-view';
import { useSession } from '@/features/auth/session';
import { ItemForm, type ItemFormValues } from '@/features/items/components/item-form';
import { createItem, findExistingItem, useCategories, useItems } from '@/features/items/items-api';
import { attachToExisting, saveNewItem, type NewItemDeps, type NewItemResult } from '@/features/items/new-item-save';
import { DuplicateDialog } from '@/features/share/components/duplicate-dialog';
import { DraftShotStrip, useDraftShots } from '@/features/shots/components/draft-shot-strip';
import { draftFiles } from '@/features/shots/draft-shots';
import { addShots, currentShotsOf, shotsOf, useShots } from '@/features/shots/shots-api';

/**
 * 링크 붙여넣기로 새 항목 저장 (M2 완료 기준, iPhone 웹의 SHARE-01 대체 경로 — web-mvp 1장).
 * 스크린샷도 함께 고를 수 있다 (SHOT-01) — 저장할 때 아이템을 만들고 붙인다 (features/items/new-item-save.ts).
 * 대기열에 먼저 쓰므로 오프라인에서도 저장된다. 같은 링크가 있으면 먼저 묻는다 (SHARE-09).
 */
export default function NewItemScreen() {
  const userId = useSession((s) => s.session?.user.id);
  const { data: categories = [] } = useCategories(userId);
  const { items } = useItems(userId);
  const allShots = useShots(userId);
  const shots = useDraftShots();
  const [duplicate, setDuplicate] = useState<{ existingId: string; values: ItemFormValues } | null>(null);
  const saving = useRef(false);

  const deps = (uid: string): NewItemDeps => ({
    createItem: (data) => createItem(uid, data),
    addShots: (itemId, files, current) => addShots(uid, itemId, files, current),
    currentShotsOf: (itemId) => currentShotsOf(uid, itemId),
    cachedShotsOf: (itemId) => shotsOf(allShots, itemId),
  });

  /** 일부 장을 못 열었으면 상세로 가서 알린다. 아니면 이전 화면(보관함)으로 */
  function leave(result: NewItemResult, toDetail: boolean) {
    if (toDetail || result.note) {
      const note = result.note ? { note: result.note } : {};
      router.replace({ pathname: '/items/[id]', params: { id: result.id, ...note } });
    } else if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  async function run(task: () => Promise<void>) {
    if (saving.current) return;
    saving.current = true;
    try {
      await task();
    } finally {
      saving.current = false;
    }
  }

  function create({ title, categoryId, memo, link }: ItemFormValues) {
    if (!userId || !link?.url) return;
    const data = { url: link.url, url_raw: link.urlRaw, platform: link.platform, is_closed: link.isClosed, title, category_id: categoryId, memo };
    return run(async () => leave(await saveNewItem(deps(userId), data, draftFiles(shots.drafts)), false));
  }

  async function save(values: ItemFormValues) {
    if (!userId || !values.link?.url) return;
    const existingId = await findExistingItem(userId, values.link.url, items);
    if (existingId) setDuplicate({ existingId, values });
    else await create(values);
  }

  return (
    <ThemedView style={{ flex: 1 }}>
      <ItemForm withLink categories={categories} submitLabel="저장" onSubmit={save} attachments={<DraftShotStrip state={shots} />} />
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
          // 고른 스크린샷은 기존 항목에 붙인다 (공유 흐름과 같은 결정)
          if (id && userId) void run(async () => leave(await attachToExisting(deps(userId), id, draftFiles(shots.drafts)), true));
        }}
        onDismiss={() => setDuplicate(null)}
      />
    </ThemedView>
  );
}

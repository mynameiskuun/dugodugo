import type { Item } from './types';

/** ITEM-02 "탭하면 S-INPUT": 제목 없는 항목은 정보 입력 화면, 나머지는 상세 */
export function itemHref(item: Pick<Item, 'id' | 'status'>) {
  return item.status === 'pending'
    ? ({ pathname: '/items/[id]/input', params: { id: item.id, via: 'card' } } as const)
    : ({ pathname: '/items/[id]', params: { id: item.id } } as const);
}

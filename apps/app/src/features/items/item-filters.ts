/** CAT-03/04 홈 필터, ITEM-04 배너 개수. 순수 함수 (서버 목록 + 대기열 반영 결과에 적용) */
import type { Category, Item } from './types';

export type StatusFilter = 'all' | 'todo' | 'done';
/** 'all' 또는 카테고리 id */
export type CategoryFilter = string;
export type ItemFilter = { category: CategoryFilter; status: StatusFilter };

export const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'todo', label: '할 일' },
  { key: 'done', label: '가봤어요·해봤어요' },
];

function matchesStatus(item: Item, status: StatusFilter): boolean {
  if (status === 'todo') return !item.is_done;
  if (status === 'done') return item.is_done;
  return true;
}

/** CAT-03 × CAT-04 (AND), CAT-05 기본 정렬: 최근 저장순 */
export function filterItems(items: readonly Item[], filter: ItemFilter): Item[] {
  return items
    .filter((i) => (filter.category === 'all' || i.category_id === filter.category) && matchesStatus(i, filter.status))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}

export type CategoryChip = { key: CategoryFilter; label: string; count: number };

/** CAT-03: 전체 + 각 카테고리(sort_order 순), 개수는 현재 상태 필터와 AND로 센다 */
export function categoryChips(items: readonly Item[], categories: readonly Category[], status: StatusFilter): CategoryChip[] {
  const visible = items.filter((i) => matchesStatus(i, status));
  const counts = new Map<string, number>();
  for (const i of visible) if (i.category_id) counts.set(i.category_id, (counts.get(i.category_id) ?? 0) + 1);
  return [
    { key: 'all', label: '전체', count: visible.length },
    ...[...categories]
      .sort((a, b) => a.sort_order - b.sort_order)
      .map((c) => ({ key: c.id, label: c.name, count: counts.get(c.id) ?? 0 })),
  ];
}

/** CAT-03: 재실행 후 저장된 선택을 복원. 그 사이 카테고리가 삭제됐으면 전체로 */
export function resolveCategoryFilter(saved: CategoryFilter, categories: readonly Category[]): CategoryFilter {
  return saved === 'all' || categories.some((c) => c.id === saved) ? saved : 'all';
}

/** ITEM-04: 제목을 입력해야 검색되는 항목 수 */
export function pendingCount(items: readonly Item[]): number {
  return items.filter((i) => i.status === 'pending').length;
}

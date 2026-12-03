/** CAT-03 홈 필터, ITEM-04 배너 개수. 순수 함수 (서버 목록 + 대기열 반영 결과에 적용) */
import type { Category, Item } from './types';

/** 'all' 또는 카테고리 id */
export type CategoryFilter = string;

/** CAT-03 카테고리 필터, CAT-05 기본 정렬: 최근 저장순. (CAT-04 완료 상태 필터는 RECORD-01과 함께 삭제, 2026-12-03) */
export function filterItems(items: readonly Item[], category: CategoryFilter): Item[] {
  return items
    .filter((i) => category === 'all' || i.category_id === category)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}

export type CategoryChip = { key: CategoryFilter; label: string; count: number };

/** CAT-03: 전체 + 각 카테고리(sort_order 순)와 개수 */
export function categoryChips(items: readonly Item[], categories: readonly Category[]): CategoryChip[] {
  const counts = new Map<string, number>();
  for (const i of items) if (i.category_id) counts.set(i.category_id, (counts.get(i.category_id) ?? 0) + 1);
  return [
    { key: 'all', label: '전체', count: items.length },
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

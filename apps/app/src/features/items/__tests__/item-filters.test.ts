import { categoryChips, filterItems, pendingCount, resolveCategoryFilter } from '../item-filters';
import type { Category, Item } from '../types';

// 기대값 출처: PRD CAT-03 "홈 카테고리 칩 필터 (전체 + 각 카테고리, 개수 표시)",
// (CAT-04 상태 필터는 RECORD-01과 함께 삭제, 2026-12-03 결정)
// CAT-05 "정렬: 최근 저장순(기본)", ITEM-04 "제목을 입력해야 검색되는 항목이 N개 … N>0일 때만 표시"

const TRAVEL = 'c-travel';
const FOOD = 'c-food';
const CAREER = 'c-career';
const categories: Category[] = [
  { id: TRAVEL, name: '여행', sort_order: 0 },
  { id: FOOD, name: '맛집', sort_order: 2 },
  { id: CAREER, name: '커리어', sort_order: 3 },
];

function item(id: string, over: Partial<Item>): Item {
  return {
    id,
    url: `https://example.com/${id}`,
    url_raw: null,
    platform: 'web',
    is_closed: false,
    title: id,
    category_id: null,
    memo: null,
    status: 'ready',
    created_at: '2026-11-01T00:00:00.000Z',
    og_image_url: null,
    og_title_suggestion: null,
    ...over,
  };
}

const items: Item[] = [
  item('travel-todo', { category_id: TRAVEL, created_at: '2026-11-03T00:00:00.000Z' }),
  item('travel-old', { category_id: TRAVEL, created_at: '2026-11-01T00:00:00.000Z' }),
  item('food-todo', { category_id: FOOD, created_at: '2026-11-05T00:00:00.000Z' }),
  item('none-todo', { category_id: null, created_at: '2026-11-02T00:00:00.000Z' }),
  item('pending', { title: null, status: 'pending', category_id: null, created_at: '2026-11-04T00:00:00.000Z' }),
];

const ids = (list: Item[]) => list.map((i) => i.id);

describe('CAT-03 filterItems', () => {
  it('CAT-05: 기본은 최근 저장순', () => {
    expect(ids(filterItems(items, 'all'))).toEqual([
      'food-todo',
      'pending',
      'travel-todo',
      'none-todo',
      'travel-old',
    ]);
  });

  it('CAT-03: 카테고리 칩 선택 시 그 카테고리만', () => {
    expect(ids(filterItems(items, TRAVEL))).toEqual(['travel-todo', 'travel-old']);
  });

  it('CAT-03: 아이템이 없는 카테고리는 빈 목록', () => {
    expect(filterItems(items, CAREER)).toEqual([]);
  });

  it('원본 배열 순서를 바꾸지 않는다', () => {
    const before = ids(items);
    filterItems(items, 'all');
    expect(ids(items)).toEqual(before);
  });
});

describe('CAT-03 categoryChips (전체 + 각 카테고리, 개수)', () => {
  it('전체 + 카테고리 순서(sort_order)대로, 개수', () => {
    expect(categoryChips(items, categories)).toEqual([
      { key: 'all', label: '전체', count: 5 },
      { key: TRAVEL, label: '여행', count: 2 },
      { key: FOOD, label: '맛집', count: 1 },
      { key: CAREER, label: '커리어', count: 0 },
    ]);
  });

  it('sort_order가 뒤섞여 들어와도 정렬해서 보여준다', () => {
    const shuffled = [categories[2], categories[0], categories[1]];
    expect(categoryChips([], shuffled).map((c) => c.label)).toEqual(['전체', '여행', '맛집', '커리어']);
  });
});

describe('CAT-03 resolveCategoryFilter (저장된 선택 복원)', () => {
  it('저장된 카테고리가 아직 있으면 그대로', () => {
    expect(resolveCategoryFilter(FOOD, categories)).toBe(FOOD);
  });

  it('저장된 카테고리가 삭제됐으면 전체로', () => {
    expect(resolveCategoryFilter('c-deleted', categories)).toBe('all');
  });

  it('전체는 그대로', () => {
    expect(resolveCategoryFilter('all', categories)).toBe('all');
  });
});

describe('ITEM-04 pendingCount', () => {
  it('제목 없는 항목 수', () => {
    expect(pendingCount(items)).toBe(1);
  });

  it('없으면 0 (배너 숨김)', () => {
    expect(pendingCount(items.filter((i) => i.status === 'ready'))).toBe(0);
  });
});

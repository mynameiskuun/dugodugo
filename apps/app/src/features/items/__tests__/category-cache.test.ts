import { categoriesCacheKey, parseCachedCategories } from '../category-cache';

// 기대값 출처: PRD SHARE-07 "네트워크 없이 저장 가능" — 오프라인에서도 저장 폼의 카테고리(ITEM-01)와
// 홈 칩 필터(CAT-03)를 쓸 수 있어야 한다. 기기 값이 깨졌거나 다른 계정 것이면 쓰지 않는다.

const list = [
  { id: 'c1', name: '여행', sort_order: 0 },
  { id: 'c2', name: '맛집', sort_order: 2 },
];

describe('SHARE-07 parseCachedCategories', () => {
  it('저장된 목록을 그대로 돌려준다', () => {
    expect(parseCachedCategories(JSON.stringify(list))).toEqual(list);
  });

  it('빈 목록도 유효', () => {
    expect(parseCachedCategories('[]')).toEqual([]);
  });

  it.each([
    ['없음', null],
    ['깨진 JSON', '[{'],
    ['배열이 아님', '{"id":"c1"}'],
    ['필드 누락', JSON.stringify([{ id: 'c1', name: '여행' }])],
    ['타입이 다름', JSON.stringify([{ id: 'c1', name: '여행', sort_order: '0' }])],
  ])('부정: %s → 사용 안 함', (_name, raw) => {
    expect(parseCachedCategories(raw)).toBeUndefined();
  });

  it('부정: 사용자마다 다른 키를 쓴다 (계정 전환 시 남의 카테고리 사용 금지)', () => {
    expect(categoriesCacheKey('user-a')).not.toBe(categoriesCacheKey('user-b'));
  });
});

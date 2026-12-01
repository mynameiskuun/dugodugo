/**
 * CAT-02 화면 쪽 규칙. 기대값: PRD 7장 CAT-02 "이름 1~10자, 중복 불가, 최대 30개".
 * (서버가 최종 강제 — pgTAP 013·통합 테스트. 여기서는 화면이 같은 규칙으로 먼저 알려 주는지)
 */
import { categoryErrorOf, checkCategoryName, moveCategory } from '../category-rules';

const cats = (names: string[]) => names.map((name, i) => ({ id: `c${i}`, name, sort_order: i }));

describe('CAT-02 이름 검사', () => {
  it('경계: 1자·10자 허용, 0자·11자 거부 (앞뒤 공백은 지우고 센다)', () => {
    expect(checkCategoryName('가', [])).toEqual({ ok: true, value: '가' });
    expect(checkCategoryName(` ${'가'.repeat(10)} `, [])).toEqual({ ok: true, value: '가'.repeat(10) });
    expect(checkCategoryName('', [])).toEqual({ ok: false, reason: 'empty' });
    expect(checkCategoryName('   ', [])).toEqual({ ok: false, reason: 'empty' });
    expect(checkCategoryName('가'.repeat(11), [])).toEqual({ ok: false, reason: 'too_long' });
  });

  it('중복 불가 — 공백만 다른 이름도 같은 이름. 이름 변경 시 자기 이름은 중복이 아니다', () => {
    const list = cats(['여행', '맛집']);
    expect(checkCategoryName(' 여행', list)).toEqual({ ok: false, reason: 'duplicate' });
    expect(checkCategoryName('여행', list, 'c0')).toEqual({ ok: true, value: '여행' });
    expect(checkCategoryName('맛집', list, 'c0')).toEqual({ ok: false, reason: 'duplicate' });
  });

  it('경계: 29개면 추가 가능, 30개면 limit. 30개여도 이름 변경은 가능', () => {
    const names = (n: number) => cats(Array.from({ length: n }, (_, i) => `칸${i}`));
    expect(checkCategoryName('새것', names(29)).ok).toBe(true);
    expect(checkCategoryName('새것', names(30))).toEqual({ ok: false, reason: 'limit' });
    expect(checkCategoryName('새것', names(30), 'c0').ok).toBe(true);
  });
});

describe('CAT-02 서버 오류 → 문구 종류', () => {
  it.each([
    [{ code: '23505', message: 'duplicate key value violates unique constraint "categories_user_id_name_key"' }, 'duplicate'],
    [{ code: '23514', message: 'CATEGORY_LIMIT: 카테고리는 30개까지 만들 수 있어요' }, 'limit'],
    [{ code: '40001', message: 'CATEGORY_CHANGED: 카테고리 목록이 바뀌었어요' }, 'changed'],
    [{ code: '23514', message: 'new row for relation "categories" violates check constraint "categories_name_check"' }, 'too_long'],
    [{ code: '23514', message: 'new row for relation "categories" violates check constraint "categories_name_trimmed"' }, 'spaces'],
    [{ code: '23514', message: 'new row for relation "items" violates check constraint "other_check"' }, 'failed'],
    [{ message: 'Failed to fetch' }, 'failed'],
  ])('%j → %s', (e, want) => {
    expect(categoryErrorOf(e)).toBe(want);
  });
});

describe('CAT-02 이름 검사 — 유니코드 공백', () => {
  it('탭·전각 공백(U+3000)·NBSP도 앞뒤에서 지운다 (서버 categories_name_trimmed와 같은 범위)', () => {
    expect(checkCategoryName('\t여행　', [])).toEqual({ ok: true, value: '여행' });
    expect(checkCategoryName(' \n', [])).toEqual({ ok: false, reason: 'empty' });
    expect(checkCategoryName('　여행', cats(['여행']))).toEqual({ ok: false, reason: 'duplicate' });
  });
});

describe('CAT-02 순서 변경 (↑↓)', () => {
  const list = cats(['a', 'b', 'c']);
  it('한 칸 위·아래로 바꾼 전체 순서', () => {
    expect(moveCategory(list, 'c1', -1)).toEqual(['c1', 'c0', 'c2']);
    expect(moveCategory(list, 'c1', 1)).toEqual(['c0', 'c2', 'c1']);
  });
  it('맨 위에서 위로·맨 아래에서 아래로·없는 id는 null (요청하지 않음)', () => {
    expect(moveCategory(list, 'c0', -1)).toBeNull();
    expect(moveCategory(list, 'c2', 1)).toBeNull();
    expect(moveCategory(list, 'zz', 1)).toBeNull();
  });
});

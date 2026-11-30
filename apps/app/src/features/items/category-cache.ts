import type { Category } from './types';

/** 사용자별 키 — 계정을 바꾸면 다른 사람의 카테고리를 쓰지 않는다 */
export const categoriesCacheKey = (userId: string) => `moa.categories.${userId}`;

/** 기기에 둔 카테고리 목록 (SHARE-07: 오프라인에서도 칩 필터·입력 폼에 쓰기 위해). 형식이 맞을 때만 사용 */
export function parseCachedCategories(raw: string | null): Category[] | undefined {
  if (!raw) return undefined;
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return undefined;
    const ok = list.every(
      (c) => c && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.sort_order === 'number',
    );
    return ok ? (list as Category[]) : undefined;
  } catch {
    return undefined;
  }
}

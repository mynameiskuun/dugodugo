/**
 * CAT-02 카테고리 규칙 (PRD 7장): "이름 1~10자, 중복 불가, 최대 30개. 삭제 시 해당 아이템은 미분류로".
 * 서버(20261203000000_cat02_category_manage.sql)가 최종으로 강제하고, 화면은 같은 규칙으로 먼저 알려 준다.
 */
import type { Category } from '@/features/items/types';

export const CATEGORY_NAME_MAX = 10;
export const CATEGORY_MAX = 30;

export type CategoryError = 'empty' | 'spaces' | 'too_long' | 'duplicate' | 'limit' | 'changed' | 'failed';

export const CATEGORY_ERROR: Record<CategoryError, string> = {
  empty: '이름을 입력해 주세요',
  spaces: '이름 앞뒤에는 공백을 넣을 수 없어요',
  too_long: `이름은 ${CATEGORY_NAME_MAX}자까지예요`,
  duplicate: '같은 이름의 카테고리가 있어요',
  limit: `카테고리는 ${CATEGORY_MAX}개까지 만들 수 있어요`,
  changed: '다른 기기에서 카테고리가 바뀌었어요. 다시 시도해 주세요',
  failed: '저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요',
};

export type NameCheck = { ok: true; value: string } | { ok: false; reason: CategoryError };

/**
 * 이름 검사. 앞뒤 공백은 지우고 센다(서버도 공백 이름을 거부). 글자 수는 서버 char_length와 같은 코드 포인트 기준.
 * selfId = 이름을 바꾸는 카테고리 (자기 이름과는 중복이 아니다)
 */
export function checkCategoryName(raw: string, existing: readonly Pick<Category, 'id' | 'name'>[], selfId?: string): NameCheck {
  const value = raw.trim();
  if (!value) return { ok: false, reason: 'empty' };
  if ([...value].length > CATEGORY_NAME_MAX) return { ok: false, reason: 'too_long' };
  if (existing.some((c) => c.id !== selfId && c.name === value)) return { ok: false, reason: 'duplicate' };
  if (!selfId && existing.length >= CATEGORY_MAX) return { ok: false, reason: 'limit' };
  return { ok: true, value };
}

/** 서버 오류 → 화면 문구 종류 (PostgREST code·message) */
export function categoryErrorOf(e: { code?: string; message?: string } | null | undefined): CategoryError {
  const msg = e?.message ?? '';
  if (msg.includes('CATEGORY_LIMIT')) return 'limit';
  if (msg.includes('CATEGORY_CHANGED')) return 'changed';
  if (e?.code === '23505') return 'duplicate';
  if (e?.code === '23514') {
    // 화면은 앞뒤 공백을 먼저 지우므로 보통은 안 오지만, 제약별로 맞는 문구를 낸다
    if (msg.includes('categories_name_trimmed')) return 'spaces';
    if (msg.includes('categories_name_check')) return 'too_long';
  }
  return 'failed';
}

/** 한 칸 위·아래로 옮긴 뒤의 전체 id 순서. 맨 끝에서 더 못 가면 null */
export function moveCategory(list: readonly Pick<Category, 'id'>[], id: string, dir: -1 | 1): string[] | null {
  const i = list.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return null;
  const ids = list.map((c) => c.id);
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return ids;
}

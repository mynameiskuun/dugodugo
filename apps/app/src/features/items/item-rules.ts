/** ITEM-01/02, RECORD-01 규칙. 서버 check 제약(8장 items)·트리거(items_normalize_title)와 같은 기준. */

export const TITLE_MAX = 60;
export const MEMO_MAX = 500;

/** Postgres char_length와 같은 기준(코드포인트 수)으로 센다 */
export function charLength(s: string): number {
  return [...s].length;
}

export type TitleResult =
  | { ok: true; value: string | null; status: 'pending' | 'ready' }
  | { ok: false; reason: 'title_too_long' };

/** ITEM-01: 공백만 입력 = 미입력. ITEM-02: 미입력이면 pending */
export function validateTitle(raw: string): TitleResult {
  const value = raw.trim();
  if (value === '') return { ok: true, value: null, status: 'pending' };
  if (charLength(value) > TITLE_MAX) return { ok: false, reason: 'title_too_long' };
  return { ok: true, value, status: 'ready' };
}

export type MemoResult = { ok: true; value: string | null } | { ok: false; reason: 'memo_too_long' };

export function validateMemo(raw: string): MemoResult {
  if (charLength(raw) > MEMO_MAX) return { ok: false, reason: 'memo_too_long' };
  const value = raw.trim();
  return { ok: true, value: value === '' ? null : raw };
}

export const ITEM_ERROR: Record<'title_too_long' | 'memo_too_long', string> = {
  title_too_long: `제목은 ${TITLE_MAX}자까지 입력할 수 있어요`,
  memo_too_long: `메모는 ${MEMO_MAX}자까지 입력할 수 있어요`,
};

const VISIT_CATEGORIES = new Set(['여행', '데이트', '맛집']);

/** RECORD-01: 여행·데이트·맛집 = 가봤어요, 그 외(미분류 포함) = 해봤어요 */
export function doneLabel(categoryName: string | null | undefined): '가봤어요' | '해봤어요' {
  return categoryName && VISIT_CATEGORIES.has(categoryName) ? '가봤어요' : '해봤어요';
}

/** RECORD-01: 완료 시 누른 시각 기록, 다시 누르면 취소(날짜도 지움) */
export function toggleDone(item: { is_done: boolean }, now: Date): { is_done: boolean; done_at: string | null } {
  return item.is_done ? { is_done: false, done_at: null } : { is_done: true, done_at: now.toISOString() };
}

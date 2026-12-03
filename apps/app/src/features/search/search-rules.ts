/**
 * M6 검색 화면 규칙 (PRD 7.11). 서버 RPC `search`(20261204000000_m6_search.sql)가 찾고 정렬하며, 화면은 다음을 정한다:
 * - SEARCH-01 "1글자 이상부터" — 앞뒤 공백을 지운 검색어가 비면 요청하지 않는다
 * - SEARCH-02 일치 필드 문구 ("메모에서 일치", "공유 노트 · 제주 3박 4일")
 * - SEARCH-04 "입력 디바운스 250ms"
 */
export const SEARCH_DEBOUNCE_MS = 250;
export const SEARCH_PAGE_SIZE = 30;

export type MatchedField = 'title' | 'category' | 'memo' | 'ocr' | 'note_title' | 'note_memo' | 'note_item_title' | 'note_comment';

export type SearchRow = {
  kind: 'item' | 'note' | 'note_item';
  id: string;
  title: string;
  matched_field: MatchedField;
  note_id: string | null;
  note_title: string | null;
  created_at: string;
};

/** SEARCH-03 필터: 카테고리, 알림 있음 (완료만 필터는 RECORD-01과 함께 삭제, 2026-12-03) */
export type SearchFilters = { categoryId: string | null; hasReminder: boolean };
export const NO_FILTERS: SearchFilters = { categoryId: null, hasReminder: false };

/** 요청할 검색어 (없으면 null — 요청하지 않음) */
export function searchQueryOf(input: string): string | null {
  const q = input.trim();
  return q.length >= 1 ? q : null;
}

const FIELD_TEXT: Record<MatchedField, string> = {
  title: '제목에서 일치',
  category: '카테고리에서 일치',
  memo: '메모에서 일치',
  ocr: '스크린샷 글자에서 일치',
  note_title: '노트 제목에서 일치',
  note_memo: '노트 메모에서 일치',
  note_item_title: '항목 제목에서 일치',
  note_comment: '댓글에서 일치',
};

/** 결과 카드의 일치 표시: 공유 노트 결과는 "공유 노트 · {노트 제목}"을 앞에 붙인다 */
export function matchLabel(row: Pick<SearchRow, 'kind' | 'matched_field' | 'note_title'>): string {
  const field = FIELD_TEXT[row.matched_field] ?? '일치';
  return row.kind === 'item' ? field : `공유 노트 · ${row.note_title ?? ''} · ${field}`;
}

/** 필터가 하나라도 켜져 있으면 공유 노트 결과는 없다 (SEARCH-03 + M6 결정: 카테고리 필터도 내 아이템 기준) */
export function filtersExcludeNotes(f: SearchFilters): boolean {
  return f.categoryId !== null || f.hasReminder;
}

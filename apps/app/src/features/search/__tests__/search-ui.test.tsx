/**
 * S-SEARCH 화면 규칙. 기대값(PRD 7.11):
 * SEARCH-01 "1글자 이상부터 검색", SEARCH-02 "결과에 일치 필드 표시 ('메모에서 일치', '공유 노트 · 제주 3박 4일')",
 * SEARCH-03 "필터: 카테고리, 알림 있음, 완료만. 알림·완료 필터를 켜면 공유 노트 결과는 제외", SEARCH-04 "입력 디바운스 250ms".
 * 서버 검색 자체는 pgTAP 014·통합 테스트가 맡는다.
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';

import { useDebouncedValue } from '@/hooks/use-debounced-value';

import { SearchView, type SearchViewProps } from '../components/search-view';
import { filtersExcludeNotes, matchLabel, NO_FILTERS, SEARCH_DEBOUNCE_MS, searchQueryOf, type SearchRow } from '../search-rules';

const row = (over: Partial<SearchRow>): SearchRow => ({
  kind: 'item',
  id: 'i1',
  title: '성수 소금빵',
  matched_field: 'title',
  note_id: null,
  note_title: null,
  created_at: '2026-12-01T00:00:00Z',
  ...over,
});

describe('SEARCH-01 검색어', () => {
  it('경계: 1글자부터 요청, 빈 칸·공백만은 요청하지 않음, 앞뒤 공백은 지운다', () => {
    expect(searchQueryOf('빵')).toBe('빵');
    expect(searchQueryOf('  소금빵 ')).toBe('소금빵');
    expect(searchQueryOf('')).toBeNull();
    expect(searchQueryOf('   ')).toBeNull();
  });
});

describe('SEARCH-02 일치 필드 문구', () => {
  it.each([
    ['title', '제목에서 일치'],
    ['category', '카테고리에서 일치'],
    ['memo', '메모에서 일치'],
    ['ocr', '스크린샷 글자에서 일치'],
  ] as const)('내 항목 %s → %s', (field, text) => {
    expect(matchLabel(row({ matched_field: field }))).toBe(text);
  });

  it('공유 노트 결과는 "공유 노트 · {노트 제목}"', () => {
    expect(matchLabel(row({ kind: 'note', matched_field: 'note_memo', note_title: '제주 3박 4일' }))).toBe('공유 노트 · 제주 3박 4일 · 노트 메모에서 일치');
    expect(matchLabel(row({ kind: 'note_item', matched_field: 'note_comment', note_title: '제주 3박 4일' }))).toBe('공유 노트 · 제주 3박 4일 · 댓글에서 일치');
  });
});

describe('SEARCH-03 필터를 켜면 공유 노트 제외', () => {
  it('하나라도 켜면 true, 모두 꺼져 있으면 false', () => {
    expect(filtersExcludeNotes(NO_FILTERS)).toBe(false);
    expect(filtersExcludeNotes({ ...NO_FILTERS, hasReminder: true })).toBe(true);
    expect(filtersExcludeNotes({ ...NO_FILTERS, doneOnly: true })).toBe(true);
    expect(filtersExcludeNotes({ ...NO_FILTERS, categoryId: 'c1' })).toBe(true);
  });
});

describe('SEARCH-04 디바운스 250ms', () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] }));
  afterEach(() => jest.useRealTimers());

  it('입력이 멈춘 뒤 250ms가 지나야 바뀐다 (그 전에 다시 입력하면 처음부터)', async () => {
    expect(SEARCH_DEBOUNCE_MS).toBe(250);
    const { result, rerender } = await renderHook<string, { v: string }>((props) => useDebouncedValue(props.v, SEARCH_DEBOUNCE_MS), {
      initialProps: { v: '' },
    });
    await rerender({ v: '소' });
    await act(async () => jest.advanceTimersByTime(200));
    await rerender({ v: '소금' });
    await act(async () => jest.advanceTimersByTime(249));
    expect(result.current).toBe('');
    await act(async () => jest.advanceTimersByTime(1));
    expect(result.current).toBe('소금');
  });
});

describe('SEARCH-01~03 S-SEARCH 화면', () => {
  async function renderView(over: Partial<SearchViewProps> = {}) {
    const calls = { filters: [] as unknown[], opened: [] as string[], retried: 0 };
    const props: SearchViewProps = {
      query: '소금빵',
      onQuery: () => {},
      filters: NO_FILTERS,
      onFilters: (f) => void calls.filters.push(f),
      categories: [{ id: 'c1', name: '맛집', sort_order: 0 }],
      status: 'done',
      rows: [],
      pendingCount: 0,
      onOpen: (r) => void calls.opened.push(`${r.kind}:${r.id}`),
      onRetry: () => void calls.retried++,
      ...over,
    };
    await render(<SearchView {...props} />);
    return calls;
  }

  it('결과마다 제목과 일치 필드를 보여 주고, 누르면 그 결과를 연다', async () => {
    const calls = await renderView({
      rows: [row({ id: 'i1', matched_field: 'memo', title: '제주 여행' }), row({ kind: 'note', id: 'n1', title: '제주 3박 4일', matched_field: 'note_title', note_title: '제주 3박 4일' })],
    });
    expect(screen.getByText('메모에서 일치')).toBeOnTheScreen();
    expect(screen.getByText('공유 노트 · 제주 3박 4일 · 노트 제목에서 일치')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '제주 여행, 메모에서 일치' }));
    expect(calls.opened).toEqual(['item:i1']);
  });

  it('검색어가 없으면 안내, 결과가 없으면 "맞는 항목이 없어요", 실패하면 다시 시도', async () => {
    await renderView({ status: 'idle', query: '' });
    expect(screen.getByText('찾을 말을 입력해 주세요')).toBeOnTheScreen();
    await renderView({ status: 'done', rows: [] });
    expect(screen.getByText("'소금빵'에 맞는 항목이 없어요")).toBeOnTheScreen();
    const calls = await renderView({ status: 'error' });
    expect(screen.getByText('검색하지 못했어요. 연결을 확인해 주세요')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '다시 시도' }));
    expect(calls.retried).toBe(1);
  });

  it('필터 칩(2026-12-02 개편): [전체] + 카테고리만 — 알림 있음·완료만 칩은 없다, 카테고리는 다시 누르거나 [전체]로 끔, 켜면 노트 제외 안내', async () => {
    const calls = await renderView();
    expect(screen.queryByRole('button', { name: '알림 있음' })).toBeNull();
    expect(screen.queryByRole('button', { name: '완료만' })).toBeNull();
    expect(screen.getByRole('button', { name: '카테고리 전체' })).toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: '카테고리 맛집' }));
    expect(calls.filters).toEqual([{ ...NO_FILTERS, categoryId: 'c1' }]);
    expect(screen.queryByText(/공유 노트 제외/)).toBeNull();

    const on = await renderView({ filters: { ...NO_FILTERS, categoryId: 'c1' } });
    expect(screen.getByText('필터를 켜면 내 항목에서만 찾아요 (공유 노트 제외)')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '카테고리 전체' })).not.toBeSelected();
    await fireEvent.press(screen.getByRole('button', { name: '카테고리 맛집' }));
    await fireEvent.press(screen.getByRole('button', { name: '카테고리 전체' }));
    expect(on.filters).toEqual([NO_FILTERS, NO_FILTERS]);
  });

  it('ITEM-02: 제목 없는 항목이 있으면 검색되지 않는다고 알린다', async () => {
    await renderView({ rows: [row({})], pendingCount: 3 });
    expect(screen.getByText('제목을 입력하지 않은 항목 3개는 검색되지 않아요')).toBeOnTheScreen();
  });
});

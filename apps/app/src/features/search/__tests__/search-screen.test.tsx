/**
 * S-SEARCH 화면 연결 (app/(tabs)/search.tsx). 기대값: SEARCH-04 "입력 디바운스 250ms"(입력 중에는 요청하지 않음),
 * SEARCH-01 "1글자 이상", 결과를 누르면 내 항목은 상세로·공유 노트 결과는 그 노트(항목) 화면으로(M7).
 * 서버 경계(searchPage)만 메모리 구현으로 바꾸고, 보낸 요청과 이동한 화면을 단언한다.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import type { SearchRow } from '../search-rules';

const mockState = { requests: [] as string[], nav: [] as string[], rows: [] as SearchRow[] };

jest.mock('@/lib/supabase/client', () => ({ supabase: {} }));
jest.mock('@/features/auth/session', () => ({
  useSession: (sel: (s: { session: { user: { id: string } } }) => unknown) => sel({ session: { user: { id: 'u1' } } }),
}));
jest.mock('@/features/items/items-api', () => ({ useCategories: () => ({ data: [] }), useItems: () => ({ items: [] }) }));
jest.mock('../search-request', () => ({
  searchPage: async (_c: unknown, q: string, _f: unknown, offset: number) => {
    mockState.requests.push(`${q}@${offset}`);
    return mockState.rows;
  },
}));
jest.mock('expo-router', () => ({
  router: {
    push: (to: { pathname: string; params?: Record<string, string> } | string) =>
      mockState.nav.push(typeof to === 'string' ? to : `${to.pathname}?${new URLSearchParams(to.params).toString()}`),
  },
}));

// eslint-disable-next-line import/first
import SearchScreen from '@/app/(tabs)/search';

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

async function renderScreen() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await render(
    <QueryClientProvider client={qc}>
      <SearchScreen />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  mockState.requests = [];
  mockState.nav = [];
  mockState.rows = [];
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
});
afterEach(() => jest.useRealTimers());

describe('SEARCH-04 S-SEARCH 디바운스 연결', () => {
  it('글자를 이어서 입력하는 동안에는 요청하지 않고, 멈춘 뒤 250ms가 지나면 마지막 검색어로 한 번', async () => {
    await renderScreen();
    const input = screen.getByLabelText('검색어');
    for (const q of ['소', '소금', '소금빵']) {
      await fireEvent.changeText(input, q);
      await act(async () => jest.advanceTimersByTime(100));
    }
    expect(mockState.requests).toEqual([]);
    await act(async () => jest.advanceTimersByTime(150));
    expect(mockState.requests).toEqual(['소금빵@0']);
  });

  it('SEARCH-01: 공백만 입력하면 요청하지 않는다', async () => {
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('검색어'), '   ');
    await act(async () => jest.advanceTimersByTime(500));
    expect(mockState.requests).toEqual([]);
    expect(screen.getByText('찾을 말을 입력해 주세요')).toBeOnTheScreen();
  });
});

describe('SEARCH-02 결과 누르기', () => {
  it('내 항목은 상세로, 공유 노트 항목 결과는 그 노트 항목 화면으로(M7)', async () => {
    mockState.rows = [
      row({ id: 'i1', title: '성수 소금빵' }),
      row({ kind: 'note_item', id: 'ni1', title: '소금빵 투어', matched_field: 'note_item_title', note_id: 'n1', note_title: '제주 3박 4일' }),
      row({ kind: 'note', id: 'n2', title: '소금빵 지도', matched_field: 'note_title', note_id: 'n2', note_title: '소금빵 지도' }),
    ];
    await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('검색어'), '소금빵');
    await act(async () => jest.advanceTimersByTime(250));
    // 요청 결과가 화면에 그려질 때까지 기다린다
    await fireEvent.press(await screen.findByRole('button', { name: '성수 소금빵, 제목에서 일치' }));
    await fireEvent.press(screen.getByRole('button', { name: '소금빵 투어, 공유 노트 · 제주 3박 4일 · 항목 제목에서 일치' }));
    await fireEvent.press(screen.getByRole('button', { name: '소금빵 지도, 공유 노트 · 소금빵 지도 · 노트 제목에서 일치' }));
    expect(mockState.nav).toEqual(['/items/[id]?id=i1', '/notes/[id]/items/[itemId]?id=n1&itemId=ni1', '/notes/[id]?id=n2']);
  });
});

/**
 * CAT-02 카테고리 관리 실행(useCategoryActions): 서버 동작은 실제 Supabase 통합 테스트(categories.int.test.ts)가 맡고,
 * 여기서는 화면 상태 규칙을 단언한다 — 기대값: PRD CAT-02 "삭제 시 해당 아이템은 미분류로"(→ 보관함 목록도 다시 읽어야 바로 보인다),
 * 연타해도 요청 한 번, 실패 이유 표시, 실패해도 목록을 다시 읽음(다른 기기에서 바뀐 경우).
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { CategoryActionError } from '../categories-api';
import { useCategoryActions, type CategoryApi } from '../use-category-manager';

jest.mock('@/lib/supabase/client', () => ({ supabase: {} }));
jest.mock('@/features/items/items-api', () => ({ useCategories: () => ({ data: [] }), useItems: () => ({ items: [] }) }));

const U = 'user-a';
const cats = [
  { id: 'c0', name: '여행', sort_order: 0 },
  { id: 'c1', name: '맛집', sort_order: 1 },
];

function setup(api: Partial<CategoryApi> = {}) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  qc.setQueryData(['categories', U], cats);
  qc.setQueryData(['items', U], []);
  const calls: string[] = [];
  const full: CategoryApi = {
    add: async (_u, n) => void calls.push(`add:${n}`),
    rename: async (id, n) => void calls.push(`rename:${id}:${n}`),
    remove: async (id) => void calls.push(`remove:${id}`),
    reorder: async (ids) => void calls.push(`reorder:${ids.join(',')}`),
    ...api,
  };
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
  const stale = (key: string) => qc.getQueryState([key, U])?.isInvalidated ?? false;
  return { qc, calls, api: full, wrapper, stale };
}

describe('CAT-02 카테고리 관리 실행', () => {
  it('삭제하면 카테고리와 보관함 아이템 목록을 모두 다시 읽는다 (미분류로 바로 보이게)', async () => {
    const t = setup();
    const { result } = await renderHook(() => useCategoryActions(U, cats, t.api), { wrapper: t.wrapper });
    await act(async () => result.current.onDelete('c1'));
    expect(t.calls).toEqual(['remove:c1']);
    expect(t.stale('categories')).toBe(true);
    expect(t.stale('items')).toBe(true);
  });

  it('추가·이름 변경·순서 변경은 아이템 목록을 건드리지 않는다', async () => {
    const t = setup();
    const { result } = await renderHook(() => useCategoryActions(U, cats, t.api), { wrapper: t.wrapper });
    await act(async () => void (await result.current.onAdd('운동')));
    await act(async () => void (await result.current.onRename('c0', '해외여행')));
    await act(async () => result.current.onMove('c1', -1));
    expect(t.calls).toEqual(['add:운동', 'rename:c0:해외여행', 'reorder:c1,c0']);
    expect(t.stale('items')).toBe(false);
  });

  it('드래그로 놓은 순서는 전체 id를 한 번에 보낸다', async () => {
    const t = setup();
    const { result } = await renderHook(() => useCategoryActions(U, cats, t.api), { wrapper: t.wrapper });
    let ok = false;
    await act(async () => void (ok = await result.current.onReorder(['c1', 'c0'])));
    expect(ok).toBe(true);
    expect(t.calls).toEqual(['reorder:c1,c0']);
  });

  it('맨 위에서 위로는 요청하지 않는다', async () => {
    const t = setup();
    const { result } = await renderHook(() => useCategoryActions(U, cats, t.api), { wrapper: t.wrapper });
    await act(async () => result.current.onMove('c0', -1));
    expect(t.calls).toEqual([]);
  });

  it('다시 그려지기 전에 두 번 눌러도 요청은 한 번 (같은 이름이 두 번 가 "중복" 오류가 뜨지 않게)', async () => {
    let release = () => {};
    const t = setup({
      add: (_u, n) =>
        new Promise<void>((resolve) => {
          t.calls.push(`add:${n}`);
          release = resolve;
        }),
    });
    const { result } = await renderHook(() => useCategoryActions(U, cats, t.api), { wrapper: t.wrapper });
    let first: Promise<boolean> = Promise.resolve(false);
    let second: Promise<boolean> = Promise.resolve(false);
    await act(async () => {
      first = result.current.onAdd('운동');
      second = result.current.onAdd('운동');
    });
    await act(async () => release());
    expect(await first).toBe(true);
    expect(await second).toBe(false);
    expect(t.calls).toEqual(['add:운동']);
    expect(result.current.error).toBeNull();
  });

  it('서버가 거부하면 이유를 보여 주고 false, 목록은 다시 읽는다', async () => {
    const t = setup({
      add: async () => {
        throw new CategoryActionError('limit');
      },
    });
    const { result } = await renderHook(() => useCategoryActions(U, cats, t.api), { wrapper: t.wrapper });
    let ok = true;
    await act(async () => void (ok = await result.current.onAdd('서른하나')));
    expect(ok).toBe(false);
    expect(result.current.error).toBe('limit');
    expect(result.current.busy).toBe(false);
    expect(t.stale('categories')).toBe(true);
  });

  it('네트워크 오류 등 알 수 없는 오류는 failed', async () => {
    const t = setup({
      remove: async () => {
        throw new TypeError('Failed to fetch');
      },
    });
    const { result } = await renderHook(() => useCategoryActions(U, cats, t.api), { wrapper: t.wrapper });
    await act(async () => result.current.onDelete('c0'));
    expect(result.current.error).toBe('failed');
  });
});

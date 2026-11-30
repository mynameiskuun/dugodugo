import type { StateStorage } from 'zustand/middleware';

import { createHomeFilterStore } from '../filter-store';

// 기대값 출처: PRD CAT-03 "칩 선택 시 목록 즉시 필터, 선택 상태 앱 재실행 후에도 유지".
// 저장소는 기기 저장소(localStorage / kv-store)와 같은 인터페이스의 메모리 구현으로 대체한다 (브라우저 API 경계).

function memoryStorage(): StateStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

describe('CAT-03 홈 필터 선택 유지', () => {
  it('처음에는 전체 / 전체', () => {
    const store = createHomeFilterStore(memoryStorage());
    expect(store.getState()).toMatchObject({ category: 'all', status: 'all' });
  });

  it('선택한 카테고리·상태가 재실행(새 스토어) 후에도 복원된다', async () => {
    const storage = memoryStorage();
    const first = createHomeFilterStore(storage);
    first.getState().setCategory('c-travel');
    first.getState().setStatus('done');

    const reopened = createHomeFilterStore(storage);
    await reopened.persist.rehydrate();
    expect(reopened.getState()).toMatchObject({ category: 'c-travel', status: 'done' });
  });

  it('저장값에는 선택 상태만 들어간다 (함수·다른 상태는 저장하지 않음)', () => {
    const storage = memoryStorage();
    createHomeFilterStore(storage).getState().setCategory('c-food');
    const saved = JSON.parse([...storage.data.values()][0]);
    expect(saved.state).toEqual({ category: 'c-food', status: 'all' });
  });
});

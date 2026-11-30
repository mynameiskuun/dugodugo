import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

import { kvStorage } from '@/lib/kv-storage';

import type { CategoryFilter, StatusFilter } from './item-filters';

type HomeFilterState = {
  category: CategoryFilter;
  status: StatusFilter;
  setCategory: (category: CategoryFilter) => void;
  setStatus: (status: StatusFilter) => void;
};

export const HOME_FILTER_KEY = 'moa.home-filter';

/** CAT-03: 칩 선택 상태는 앱 재실행 후에도 유지 (CAT-04 상태 필터도 함께 저장) */
export function createHomeFilterStore(storage: StateStorage) {
  return create<HomeFilterState>()(
    persist(
      (set) => ({
        category: 'all',
        status: 'all',
        setCategory: (category) => set({ category }),
        setStatus: (status) => set({ status }),
      }),
      {
        name: HOME_FILTER_KEY,
        storage: createJSONStorage(() => storage),
        partialize: ({ category, status }) => ({ category, status }),
      },
    ),
  );
}

export const useHomeFilter = createHomeFilterStore(kvStorage);

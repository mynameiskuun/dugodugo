import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';

import { kvStorage } from '@/lib/kv-storage';

import type { CategoryFilter } from './item-filters';

type HomeFilterState = {
  category: CategoryFilter;
  setCategory: (category: CategoryFilter) => void;
};

export const HOME_FILTER_KEY = 'moa.home-filter';

/** CAT-03: 칩 선택 상태는 앱 재실행 후에도 유지 */
export function createHomeFilterStore(storage: StateStorage) {
  return create<HomeFilterState>()(
    persist(
      (set) => ({
        category: 'all',
        setCategory: (category) => set({ category }),
      }),
      {
        name: HOME_FILTER_KEY,
        storage: createJSONStorage(() => storage),
        partialize: ({ category }) => ({ category }),
      },
    ),
  );
}

export const useHomeFilter = createHomeFilterStore(kvStorage);

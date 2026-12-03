import { create } from 'zustand';

/** ＋ 추가 선택 창 단계: 어디에(보관함/공유 노트) → 무엇을(링크/스크린샷) 또는 어느 노트에 */
export type AddStep = 'root' | 'mine' | 'note';

type AddSheetState = {
  step: AddStep | null;
  /** 저장 뒤 알려 줄 한 줄 (예: 스크린샷 일부를 못 붙임). 상단 바 아래에 보이고 누르면 닫힌다 */
  notice: string | null;
  open: (step?: AddStep) => void;
  close: () => void;
  setNotice: (notice: string | null) => void;
};

export const useAddSheet = create<AddSheetState>()((set) => ({
  step: null,
  notice: null,
  open: (step = 'root') => set({ step }),
  close: () => set({ step: null }),
  setNotice: (notice) => set({ notice }),
}));

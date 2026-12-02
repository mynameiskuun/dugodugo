import { create } from 'zustand';

import { kvGetSync, kvSetSync } from '@/lib/kv-storage';

/** 화면 모드: null = 기기 설정을 따름. 사용자가 상단 바에서 바꾸면 이 기기에 기억한다 */
export type ThemePref = 'light' | 'dark' | null;

export const THEME_PREF_KEY = 'moa.theme';

function read(): ThemePref {
  try {
    const v = kvGetSync(THEME_PREF_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null; // 저장소를 못 열면(테스트 환경 등) 기기 설정을 따른다
  }
}

export const useThemePref = create<{ pref: ThemePref; set: (pref: ThemePref) => void }>()((set) => ({
  pref: read(),
  set: (pref) => {
    kvSetSync(THEME_PREF_KEY, pref);
    set({ pref });
  },
}));

/** 지금 보이는 모드의 반대로 바꾼다 */
export function nextThemePref(current: 'light' | 'dark'): ThemePref {
  return current === 'dark' ? 'light' : 'dark';
}

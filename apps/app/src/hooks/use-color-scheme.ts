import { useColorScheme as useRNColorScheme } from 'react-native';

import { useThemePref } from '@/lib/theme-pref';

/** 사용자가 고른 화면 모드가 있으면 그것, 없으면 기기 설정 */
export function useColorScheme() {
  const pref = useThemePref((s) => s.pref);
  const system = useRNColorScheme();
  return pref ?? system;
}

import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

import { useThemePref } from '@/lib/theme-pref';

const subscribe = () => () => {};

/**
 * 정적 렌더링(SSG) 결과와 첫 클라이언트 렌더가 어긋나지 않도록, 하이드레이션 전에는 light로 고정.
 * 그 뒤에는 사용자가 고른 화면 모드가 있으면 그것, 없으면 기기 설정
 */
export function useColorScheme() {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const pref = useThemePref((s) => s.pref);
  const scheme = useRNColorScheme();
  return hydrated ? (pref ?? scheme) : 'light';
}

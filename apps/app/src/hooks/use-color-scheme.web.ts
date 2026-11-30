import { useSyncExternalStore } from 'react';
import { useColorScheme as useRNColorScheme } from 'react-native';

const subscribe = () => () => {};

/** 정적 렌더링(SSG) 결과와 첫 클라이언트 렌더가 어긋나지 않도록, 하이드레이션 전에는 light로 고정 */
export function useColorScheme() {
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const scheme = useRNColorScheme();
  return hydrated ? scheme : 'light';
}

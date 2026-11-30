import type { StateStorage } from 'zustand/middleware';

const memory = new Map<string, string>();

/** 웹: localStorage. 정적 렌더링(SSG) 중에는 window가 없으므로 메모리로 대신한다 */
export const kvStorage: StateStorage =
  typeof window !== 'undefined' && window.localStorage
    ? window.localStorage
    : {
        getItem: (k) => memory.get(k) ?? null,
        setItem: (k, v) => void memory.set(k, v),
        removeItem: (k) => void memory.delete(k),
      };

export function kvGetSync(key: string): string | null {
  return kvStorage.getItem(key) as string | null;
}

export function kvSetSync(key: string, value: string | null): void {
  if (value === null) void kvStorage.removeItem(key);
  else void kvStorage.setItem(key, value);
}

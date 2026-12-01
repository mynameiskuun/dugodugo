import { useEffect, useState } from 'react';

/** 값이 ms 동안 바뀌지 않으면 그 값을 돌려준다 (입력 중에는 요청하지 않게 — SEARCH-04 디바운스) */
export function useDebouncedValue<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return settled;
}

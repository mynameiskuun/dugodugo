import { useRef, type ReactNode } from 'react';

import type { ShotPicker } from './shot-picker';

/**
 * SHOT-02 웹: 시스템 사진 선택기(`<input type="file" accept="image/*" multiple>`).
 * 사진 라이브러리 전체 접근 권한을 요청하지 않는다 — 사용자가 고른 파일만 받는다 (RULE-07).
 */
export function useShotPicker(onFiles: (files: File[]) => void): ShotPicker {
  const input = useRef<HTMLInputElement | null>(null);
  const element: ReactNode = (
    <input
      ref={input}
      type="file"
      accept="image/*"
      multiple
      aria-hidden
      tabIndex={-1}
      style={{ display: 'none' }}
      onChange={(e) => {
        const files = Array.from(e.currentTarget.files ?? []);
        e.currentTarget.value = ''; // 같은 파일을 다시 골라도 change가 오게
        if (files.length) onFiles(files);
      }}
    />
  );
  return { supported: true, open: () => input.current?.click(), element };
}

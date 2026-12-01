import type { ReactNode } from 'react';

export type ShotPicker = { supported: boolean; open: () => void; element: ReactNode };

/**
 * SHOT-02 사진 선택기 — 네이티브(보류 단계). 착수 시 expo-image-picker(iOS PHPicker `.screenshots` 필터 / Android Photo Picker)로 채운다.
 * 웹 구현은 shot-picker.web.tsx.
 */
export function useShotPicker(_onFiles: (files: Blob[]) => void): ShotPicker {
  return { supported: false, open: () => {}, element: null };
}

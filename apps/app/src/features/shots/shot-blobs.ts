/**
 * 업로드 전 스크린샷 이미지 저장소 — 네이티브(보류 단계).
 * 네이티브 착수 시 expo-file-system(앱 문서 폴더)으로 바꾼다. 지금은 메모리라 앱을 끄면 업로드 전 장이 사라진다.
 * 웹 구현은 shot-blobs.web.ts (IndexedDB).
 */
import type { ShotBlobStore } from './shot-blobs-types';

const memory = new Map<string, Blob>();

export const shotBlobs: ShotBlobStore = {
  put: async (id, blob) => void memory.set(id, blob),
  get: async (id) => memory.get(id) ?? null,
  remove: async (id) => void memory.delete(id),
  keys: async () => [...memory.keys()],
};

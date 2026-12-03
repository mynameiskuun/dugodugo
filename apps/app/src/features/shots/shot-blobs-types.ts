/** 업로드 전 스크린샷 이미지 저장소 (shotId → JPEG) */
export type ShotBlobStore = {
  put: (id: string, blob: Blob) => Promise<void>;
  get: (id: string) => Promise<Blob | null>;
  remove: (id: string) => Promise<void>;
  keys: () => Promise<string[]>;
};

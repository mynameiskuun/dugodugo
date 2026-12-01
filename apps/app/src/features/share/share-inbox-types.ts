/** 공유로 받은 이미지 (서비스 워커가 앞 10장만 보관, total = 받을 수 있는 크기로 공유된 장수, rejected = 너무 커서 받지 않은 장수) */
export type SharedFiles = { files: Blob[]; total: number; rejected: number };

export type ShareInbox = {
  take: (id: string) => Promise<SharedFiles | null>;
  remove: (id: string) => Promise<void>;
};

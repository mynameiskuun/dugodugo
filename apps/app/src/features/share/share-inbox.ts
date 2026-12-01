/**
 * 공유로 받은 이미지 보관함 — 네이티브(보류 단계). 착수 시 Android ACTION_SEND_MULTIPLE / iOS Share Extension(App Group)이 넣은 파일을 읽는다.
 * 웹 구현은 share-inbox.web.ts (서비스 워커가 넣은 IndexedDB).
 */
import type { ShareInbox } from './share-inbox-types';

export const shareInbox: ShareInbox = { take: async () => null, remove: async () => {} };

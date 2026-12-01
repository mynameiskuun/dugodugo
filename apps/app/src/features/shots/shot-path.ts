/**
 * SHOT-03 Storage 경로 (PRD 8장): shots 버킷 `{user_id}/{item_id}/{shot_id}.jpg`.
 * DB 트리거(item_shots_guard)가 같은 규칙을 강제하고, Storage 정책은 첫 폴더가 본인 id일 때만 허용한다.
 */
export const SHOTS_BUCKET = 'shots';

export function shotPath(userId: string, itemId: string, shotId: string): string {
  return `${userId}/${itemId}/${shotId}.jpg`;
}

/** 아이템 폴더 (아이템 삭제 시 이 폴더의 파일을 모두 지운다) */
export function itemFolder(userId: string, itemId: string): string {
  return `${userId}/${itemId}`;
}

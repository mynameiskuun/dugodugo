/**
 * SHOT-01 저장 전 스크린샷(초안): 링크 추가 화면에서 고른 이미지를 아이템을 만들기 전까지 기기에만 들고 있는다.
 * 저장할 때 아이템을 만든 뒤 addShots로 붙인다 (features/items/new-item-save.ts).
 *
 * 확장 여지 — 장마다 출처(origin)를 둔다:
 * - 'picked': 사용자가 사진 선택기로 고른 장 (지금 구현)
 * - 'link'  : (예정) 링크에서 자동으로 가져온 첫 장. 항상 맨 앞, 최대 1장, 다시 가져오면 바꿔 끼운다.
 *   ⚠ RULE-01(서버는 폐쇄형 SNS 요청 금지)·RULE-03(링크 썸네일은 기기에만, 서버 업로드 금지)과 충돌할 수 있어
 *   PRD 15장 오픈 이슈로 남겨 두었다. 규칙이 정리되기 전에는 'link' 장을 만드는 코드를 넣지 않는다.
 */
import { SHOT_MAX } from './shot-limits';

export type DraftShotOrigin = 'picked' | 'link';
export type DraftShot = { key: string; file: Blob; origin: DraftShotOrigin };

/**
 * 초안에 장을 더한다. 10장(SHOT_MAX)을 넘는 몫은 건너뛴다(skipped).
 * 'link' 장은 맨 앞 한 자리 — 이미 있으면 바꿔 끼우고, 자리가 없으면 뒤쪽 'picked' 장을 밀어내지 않고 건너뛴다.
 */
export function addDrafts(
  current: readonly DraftShot[],
  files: readonly Blob[],
  origin: DraftShotOrigin,
  newKey: () => string,
): { drafts: DraftShot[]; skipped: number } {
  if (origin === 'link') {
    const rest = current.filter((d) => d.origin !== 'link');
    const [file, ...extra] = files;
    if (!file || rest.length >= SHOT_MAX) return { drafts: [...current], skipped: files.length };
    return { drafts: [{ key: newKey(), file, origin }, ...rest], skipped: extra.length };
  }
  const room = Math.max(0, SHOT_MAX - current.length);
  const picked = files.slice(0, room).map((file) => ({ key: newKey(), file, origin }));
  return { drafts: [...current, ...picked], skipped: files.length - picked.length };
}

export function removeDraft(current: readonly DraftShot[], key: string): DraftShot[] {
  return current.filter((d) => d.key !== key);
}

/** 저장할 순서대로의 파일 (화면 순서 = 스크린샷 순서) */
export function draftFiles(drafts: readonly DraftShot[]): Blob[] {
  return drafts.map((d) => d.file);
}

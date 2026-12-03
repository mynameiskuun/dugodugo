/** SHOT-01 아이템당 스크린샷 0~10장 (DB 트리거 item_shots_guard도 같은 값으로 막는다) */
export const SHOT_MAX = 10;

/** 추가 결과 안내 문구. 다 붙였으면 null */
export function addShotsMessage({ failed, skipped }: { added: number; failed: number; skipped: number }): string | null {
  const parts: string[] = [];
  if (skipped > 0) parts.push(`스크린샷은 ${SHOT_MAX}장까지라 ${skipped}장은 붙이지 않았어요`);
  if (failed > 0) parts.push(`${failed}장은 열지 못했어요. 다른 사진을 골라 주세요`);
  return parts.length ? parts.join(' · ') : null;
}

/** SHOT-06 폐쇄형 아이템 입력 화면 안내 */
export const SHOT_KEEP_NOTICE = '원본이 삭제돼도 볼 수 있도록 보관용으로 붙여 두세요';

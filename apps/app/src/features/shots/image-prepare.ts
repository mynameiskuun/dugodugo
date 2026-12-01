/**
 * SHOT-03 업로드 전 리사이즈 — 네이티브(보류 단계). 착수 시 expo-image-manipulator로 긴 변 1600px·JPEG 80% 변환을 채운다.
 * 웹 구현은 image-prepare.web.ts(canvas). 크기 규칙은 resize.ts.
 */
export async function prepareShot(_file: Blob): Promise<Blob> {
  throw new Error('이 기기에서는 아직 스크린샷을 추가할 수 없어요');
}

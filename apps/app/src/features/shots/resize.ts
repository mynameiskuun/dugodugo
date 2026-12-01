/** SHOT-03 업로드 전 리사이즈 규칙: 긴 변 1600px, JPEG 80% (순수 함수 — 플랫폼 구현은 image-prepare*.ts) */
export const MAX_EDGE = 1600;
export const JPEG_QUALITY = 0.8;

/** 긴 변이 max를 넘으면 비율을 유지해 줄인다. 이미 작으면 그대로 (키우지 않는다) */
export function fitWithin(width: number, height: number, max = MAX_EDGE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) throw new Error('이미지 크기를 알 수 없어요');
  const long = Math.max(width, height);
  if (long <= max) return { width: Math.round(width), height: Math.round(height) };
  const scale = max / long;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

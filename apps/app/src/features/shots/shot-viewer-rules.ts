/** 스크린샷 전체 화면 보기 규칙 (순수 함수 — 화면은 shot-viewer.tsx) */

/** 확대 배율 (두 번 탭) */
export const VIEWER_ZOOM = 2.5;
/** 두 번 탭으로 보는 간격(ms) */
export const DOUBLE_TAP_MS = 300;
/** 넘기기로 보는 가로 이동(px) */
export const SWIPE_PX = 50;

/** 이전 탭 시각과 이번 탭 시각으로 두 번 탭인지 */
export function isDoubleTap(prevAt: number | null, now: number, within = DOUBLE_TAP_MS): boolean {
  return prevAt !== null && now - prevAt >= 0 && now - prevAt <= within;
}

/** 범위 안으로 (장이 없으면 0) */
export function clampIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return Math.min(Math.max(index, 0), count - 1);
}

type Point = { x: number; y: number };
type Box = { width: number; height: number };

/**
 * 확대 중 이동량을 이미지가 화면 밖으로 빠지지 않는 범위로 자른다.
 * 가운데 기준으로 zoom배 키우면 좌우로 (zoom-1)·너비/2 만큼 넘친다 → 이동은 그 안에서만.
 */
export function clampPan(t: Point, box: Box, zoom = VIEWER_ZOOM): Point {
  const mx = Math.max(((zoom - 1) * box.width) / 2, 0);
  const my = Math.max(((zoom - 1) * box.height) / 2, 0);
  return { x: Math.min(Math.max(t.x, -mx), mx), y: Math.min(Math.max(t.y, -my), my) };
}

/**
 * 두 번 탭한 지점(맞춤 상태 화면 안의 위치)이 확대 후 화면 가운데에 오도록 하는 이동량.
 * 가운데 c 기준 확대: 점 p → c + (p - c)·zoom. 가운데로 옮기려면 (c - p)·zoom 만큼 이동. 가장자리는 clampPan.
 */
export function zoomPanFor(tap: Point, box: Box, zoom = VIEWER_ZOOM): Point {
  const c = { x: box.width / 2, y: box.height / 2 };
  return clampPan({ x: (c.x - tap.x) * zoom, y: (c.y - tap.y) * zoom }, box, zoom);
}

/** 가로로 끈 거리(dx)로 다음에 볼 장. 왼쪽으로 밀면 다음, 오른쪽으로 밀면 이전. 끝에서는 그대로 */
export function swipeTarget(index: number, count: number, dx: number, threshold = SWIPE_PX): number {
  if (dx <= -threshold) return clampIndex(index + 1, count);
  if (dx >= threshold) return clampIndex(index - 1, count);
  return index;
}

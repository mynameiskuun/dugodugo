import { clampIndex, clampPan, isDoubleTap, swipeTarget, zoomPanFor, DOUBLE_TAP_MS, SWIPE_PX } from '../shot-viewer-rules';

// 스크린샷 원본 확대 보기 (2026-12-03 사용자 요청: 붙인 스크린샷을 확대해 확인) — 두 번 탭 확대, 밀어서 넘기기
describe('스크린샷 보기 — 두 번 탭', () => {
  it('첫 탭은 두 번 탭이 아니다', () => {
    expect(isDoubleTap(null, 1000)).toBe(false);
  });
  it(`${DOUBLE_TAP_MS}ms 이내면 두 번 탭, 경계 포함`, () => {
    expect(isDoubleTap(1000, 1000 + DOUBLE_TAP_MS)).toBe(true);
    expect(isDoubleTap(1000, 1100)).toBe(true);
  });
  it('간격이 길면 따로 누른 탭', () => {
    expect(isDoubleTap(1000, 1000 + DOUBLE_TAP_MS + 1)).toBe(false);
  });
  it('시계가 거꾸로 가면(이상한 값) 두 번 탭으로 보지 않는다', () => {
    expect(isDoubleTap(2000, 1000)).toBe(false);
  });
});

describe('스크린샷 보기 — 밀어서 넘기기', () => {
  it('왼쪽으로 충분히 밀면 다음 장, 오른쪽이면 이전 장', () => {
    expect(swipeTarget(1, 3, -SWIPE_PX)).toBe(2);
    expect(swipeTarget(1, 3, SWIPE_PX)).toBe(0);
  });
  it('조금만 밀면 그대로', () => {
    expect(swipeTarget(1, 3, -(SWIPE_PX - 1))).toBe(1);
    expect(swipeTarget(1, 3, SWIPE_PX - 1)).toBe(1);
  });
  it('첫 장·마지막 장에서 더 밀어도 넘어가지 않는다', () => {
    expect(swipeTarget(0, 3, 200)).toBe(0);
    expect(swipeTarget(2, 3, -200)).toBe(2);
  });
  it('한 장뿐이면 항상 그 장', () => {
    expect(swipeTarget(0, 1, -200)).toBe(0);
  });
});

describe('스크린샷 보기 — 확대 위치', () => {
  const box = { width: 400, height: 800 };
  it('가운데를 두 번 탭하면 이동 없이 가운데가 확대된다', () => {
    expect(zoomPanFor({ x: 200, y: 400 }, box, 2)).toEqual({ x: 0, y: 0 });
  });
  it('탭한 지점이 화면 가운데로 온다', () => {
    // 2배 확대 시 (300, 500) → 가운데(200,400) 기준 (400, 600). 가운데로 오려면 (-200, -200) 이동
    expect(zoomPanFor({ x: 300, y: 500 }, box, 2)).toEqual({ x: -200, y: -200 });
  });
  it('모서리를 탭해도 이미지 가장자리 밖은 보이지 않는다 (최대 (배율-1)·크기/2)', () => {
    expect(zoomPanFor({ x: 0, y: 0 }, box, 2)).toEqual({ x: 200, y: 400 });
    expect(zoomPanFor({ x: 400, y: 800 }, box, 2)).toEqual({ x: -200, y: -400 });
  });
  it('끌어서 옮길 때도 같은 범위로 자른다', () => {
    expect(clampPan({ x: 999, y: -999 }, box, 2)).toEqual({ x: 200, y: -400 });
    expect(clampPan({ x: 10, y: -20 }, box, 2)).toEqual({ x: 10, y: -20 });
  });
  it('확대하지 않으면(배율 1) 움직이지 않는다', () => {
    expect(clampPan({ x: 50, y: 50 }, box, 1)).toEqual({ x: 0, y: 0 });
  });
});

describe('스크린샷 보기 — 위치 보정', () => {
  it('범위를 벗어난 위치는 끝으로 맞춘다 (보는 중 다른 장이 지워진 경우)', () => {
    expect(clampIndex(5, 3)).toBe(2);
    expect(clampIndex(-1, 3)).toBe(0);
    expect(clampIndex(0, 0)).toBe(0);
  });
});

import { setAppBadge } from '../app-badge.web';

// 기대값 출처: PRD ITEM-05 "앱 아이콘 배지 = pending 개수, 개수 변경 시 즉시 갱신",
// web-mvp 1장 "Badging API(설치된 PWA, 지원 브라우저만) — 미지원 시 생략".

/** Badging API 흉내: 실제 배지 상태를 들고 있어 결과 상태로 단언한다 */
function fakeNavigator() {
  const state = { badge: null as number | null };
  return {
    state,
    nav: {
      setAppBadge: async (n?: number) => void (state.badge = n ?? null),
      clearAppBadge: async () => void (state.badge = null),
    },
  };
}

describe('ITEM-05 앱 아이콘 배지 (웹 Badging API)', () => {
  it('pending 개수가 배지 숫자가 되고, 바뀌면 바로 갱신된다', async () => {
    const { state, nav } = fakeNavigator();
    await setAppBadge(3, nav);
    expect(state.badge).toBe(3);
    await setAppBadge(2, nav);
    expect(state.badge).toBe(2);
  });

  it('0개면 배지를 지운다 (0이 표시되지 않는다)', async () => {
    const { state, nav } = fakeNavigator();
    await setAppBadge(1, nav);
    await setAppBadge(0, nav);
    expect(state.badge).toBeNull();
  });

  it('미지원 브라우저(API 없음·navigator 없음)에서는 아무 일 없이 끝난다', async () => {
    await expect(setAppBadge(3, {})).resolves.toBeUndefined();
    await expect(setAppBadge(3, undefined)).resolves.toBeUndefined();
  });

  it('브라우저가 거부해도(설치 안 된 PWA 등) 예외가 앱으로 새지 않는다', async () => {
    const nav = { setAppBadge: () => Promise.reject(new Error('NotAllowedError')) };
    await expect(setAppBadge(3, nav)).resolves.toBeUndefined();
  });
});

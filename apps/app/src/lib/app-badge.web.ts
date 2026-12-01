/**
 * ITEM-05 앱 아이콘 배지 (웹: Badging API). 설치된 PWA·지원 브라우저에서만 보이고, 미지원이면 아무것도 하지 않는다.
 */
type BadgeNavigator = {
  setAppBadge?: (count?: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

const defaultNavigator = (): BadgeNavigator | undefined =>
  typeof navigator === 'undefined' ? undefined : (navigator as unknown as BadgeNavigator);

/** count > 0이면 숫자 배지, 0이면 배지를 지운다 */
export async function setAppBadge(count: number, nav: BadgeNavigator | undefined = defaultNavigator()): Promise<void> {
  if (!nav) return;
  try {
    if (count > 0) await nav.setAppBadge?.(count);
    else await nav.clearAppBadge?.();
  } catch {
    // 권한·설치 상태에 따라 거부될 수 있다 — 배지는 보조 표시라 무시한다
  }
}

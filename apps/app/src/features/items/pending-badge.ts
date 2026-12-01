/** ITEM-05 앱 아이콘 배지 값. null = 지금은 바꾸지 않는다 */
import type { AuthRoute } from '@/features/auth/auth-route';

export function badgeValue({
  route,
  userId,
  fetched,
  count,
}: {
  route: AuthRoute;
  userId: string | undefined;
  /** 서버 목록을 한 번 받았는지 — 받기 전엔 업로드 대기분만 보여 숫자가 줄었다 늘어난다 */
  fetched: boolean;
  count: number;
}): number | null {
  if (route === 'login') return 0; // 로그아웃하면 지운다
  if (route !== 'app' || !userId || !fetched) return null;
  return count;
}

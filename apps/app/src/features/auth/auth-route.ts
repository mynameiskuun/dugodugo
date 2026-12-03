/** AUTH-01/02: 로그인·프로필 상태로 보여 줄 화면 그룹을 정한다. */

export type ProfileState = 'unknown' | 'missing' | 'exists' | 'error';

/** 프로필 조회 결과(React Query)를 상태로 바꾼다. 받은 프로필이 있으면 재조회 오류보다 우선한다. */
export function profileStateFrom({ data, isError }: { data: unknown; isError: boolean }): ProfileState {
  if (data) return 'exists';
  if (isError) return 'error';
  if (data === null) return 'missing';
  return 'unknown';
}

export type AuthRouteInput = {
  /** 저장된 세션 복원이 끝났는지 */
  sessionReady: boolean;
  signedIn: boolean;
  profile: ProfileState;
};

export type AuthRoute = 'loading' | 'login' | 'onboarding' | 'app' | 'error';

export function resolveAuthRoute({ sessionReady, signedIn, profile }: AuthRouteInput): AuthRoute {
  if (!sessionReady) return 'loading';
  if (!signedIn) return 'login';
  switch (profile) {
    case 'unknown':
      return 'loading';
    case 'error':
      return 'error';
    case 'missing':
      return 'onboarding';
    case 'exists':
      return 'app';
  }
}

export type SettledRoute = Exclude<AuthRoute, 'loading'>;
export type AuthTarget = '/' | '/login' | '/onboarding/profile';

/**
 * 로그인 상태가 바뀐 순간 갈 곳 (직전 확정 상태 → 새 상태). 페이지 처음 열 때(직전 없음)는 null — initialRouteTarget이 맡는다.
 * Stack.Protected가 알아서 고르는 화면에 맡기면 신규 가입자가 프로필 입력 대신 /share로 가는 등 엉뚱한 곳으로 갔다(2026-12-01 발견).
 * 사이에 끼는 'loading'(프로필 조회 중)은 상태로 치지 않는다 — 호출하는 쪽이 마지막 확정 상태를 들고 있는다.
 */
export function authTransitionTarget(prev: SettledRoute | null, next: AuthRoute): AuthTarget | null {
  if (prev === null || next === 'loading' || next === 'error' || prev === next) return null;
  if (next === 'app') return prev === 'error' ? null : '/';
  if (next === 'onboarding') return '/onboarding/profile';
  return '/login';
}

const HOME: Record<Exclude<SettledRoute, 'error'>, AuthTarget> = {
  app: '/',
  onboarding: '/onboarding/profile',
  login: '/login',
};

/**
 * 페이지를 처음 열어 상태가 처음 확정됐을 때 갈 곳. 지금 주소를 이 상태에서 열 수 있으면 null(딥링크 유지).
 * 웹 OAuth 로그인은 항상 새 페이지 로드(직전 상태 없음)라 authTransitionTarget이 옮기지 않는다. 그때 요청 주소(`/`)가 막혀 있으면
 * 라우터가 열 수 있는 화면(내용 없는 /share)을 스스로 골라 신규 가입자가 빠져나오지 못했다(2026-12-03 발견).
 * - 로그인 전에도 열리는 진입 주소: 내용 있는 /share(공유 수신), /invite/…, /privacy, /terms
 * - 내용 없는 /share는 진입 주소가 아니다(라우터가 고른 대체 화면이거나, 열어도 할 일이 없다)
 */
export function initialRouteTarget(
  route: SettledRoute,
  { pathname, hasShare }: { pathname: string; hasShare: boolean },
): AuthTarget | null {
  if (route === 'error') return null;
  const home = HOME[route];
  if (pathname === home) return null;
  if (pathname === '/privacy' || pathname === '/terms' || pathname.startsWith('/invite/')) return null;
  if (pathname === '/share') return hasShare ? null : home;
  if (route === 'app') return pathname === '/login' || pathname === '/onboarding/profile' ? home : null;
  return home;
}

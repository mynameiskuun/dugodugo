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

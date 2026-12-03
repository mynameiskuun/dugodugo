import {
  authTransitionTarget,
  initialRouteTarget,
  profileStateFrom,
  resolveAuthRoute,
  type AuthRoute,
  type SettledRoute,
} from '../auth-route';

describe('AUTH-02 profileStateFrom — 프로필 조회 결과 해석', () => {
  it('조회 전·조회 중(data undefined, 오류 없음) → unknown', () => {
    expect(profileStateFrom({ data: undefined, isError: false })).toBe('unknown');
  });
  it('행 없음(null) → missing (온보딩 대상)', () => {
    expect(profileStateFrom({ data: null, isError: false })).toBe('missing');
  });
  it('행 있음 → exists', () => {
    expect(profileStateFrom({ data: { id: 'u1' }, isError: false })).toBe('exists');
  });
  it('조회 실패 → error (무한 로딩 방지)', () => {
    expect(profileStateFrom({ data: undefined, isError: true })).toBe('error');
  });
  it('이전에 받은 프로필이 있으면 재조회 실패여도 exists를 유지한다 (일시적 네트워크 오류로 화면이 바뀌지 않게)', () => {
    expect(profileStateFrom({ data: { id: 'u1' }, isError: true })).toBe('exists');
  });
});

// AUTH-01 로그인 → AUTH-02 프로필(표시 이름) 입력 → 앱. 프로필 없이 앱에 들어가면 안 된다.
describe('AUTH-01/02 resolveAuthRoute', () => {
  it('세션 확인 전에는 아무 화면도 확정하지 않는다 (로그인 화면 깜빡임 방지)', () => {
    expect(resolveAuthRoute({ sessionReady: false, signedIn: false, profile: 'unknown' })).toBe('loading');
    expect(resolveAuthRoute({ sessionReady: false, signedIn: true, profile: 'exists' })).toBe('loading');
  });

  it('로그아웃 상태 → 로그인', () => {
    expect(resolveAuthRoute({ sessionReady: true, signedIn: false, profile: 'unknown' })).toBe('login');
    // 이전 사용자의 프로필 캐시가 남아 있어도 로그아웃이면 로그인으로
    expect(resolveAuthRoute({ sessionReady: true, signedIn: false, profile: 'exists' })).toBe('login');
  });

  it('로그인했지만 프로필 조회 중 → loading', () => {
    expect(resolveAuthRoute({ sessionReady: true, signedIn: true, profile: 'unknown' })).toBe('loading');
  });

  it('로그인했고 프로필이 없음 → 온보딩(프로필 입력)', () => {
    expect(resolveAuthRoute({ sessionReady: true, signedIn: true, profile: 'missing' })).toBe('onboarding');
  });

  it('로그인했지만 프로필 조회 실패 → error (재시도 화면)', () => {
    expect(resolveAuthRoute({ sessionReady: true, signedIn: true, profile: 'error' })).toBe('error');
  });

  it('로그아웃 상태면 프로필 오류여도 로그인으로', () => {
    expect(resolveAuthRoute({ sessionReady: true, signedIn: false, profile: 'error' })).toBe('login');
  });

  it('로그인했고 프로필이 있음 → 앱', () => {
    expect(resolveAuthRoute({ sessionReady: true, signedIn: true, profile: 'exists' })).toBe('app');
  });
});

/**
 * AUTH-01·02 "로그인 → 프로필 입력 → 보관함" 이동. 기대값: PRD 6.3·AUTH-02(신규 가입은 프로필 입력, 기존 사용자는 보관함),
 * 로그아웃하면 로그인 화면. 2026-12-01 발견: 라우터가 알아서 고르게 두면 신규 가입자가 /share로 갔다.
 * 사이에 끼는 'loading'은 호출 쪽이 건너뛰므로, 아래 시나리오는 "확정 상태만 차례로 넣어" 최종 목적지를 단언한다.
 */
describe('AUTH-01·02 로그인 상태가 바뀐 순간의 목적지 (authTransitionTarget)', () => {
  /** 실제 상태 흐름(로딩 포함)을 넣어 이동 목록을 얻는다 — _layout의 useAuthTransitionRedirect와 같은 규칙 */
  function run(routes: AuthRoute[]) {
    let settled: SettledRoute | null = null;
    const moves: string[] = [];
    for (const r of routes) {
      if (r === 'loading') continue;
      const t = authTransitionTarget(settled, r);
      settled = r;
      if (t) moves.push(t);
    }
    return moves;
  }

  it('신규 가입: 로그인 → (프로필 조회 중) → 프로필 입력 → 보관함', () => {
    expect(run(['loading', 'login', 'loading', 'onboarding', 'app'])).toEqual(['/onboarding/profile', '/']);
  });

  it('기존 사용자: 로그인 화면에서 로그인 → (조회 중) → 보관함', () => {
    expect(run(['loading', 'login', 'loading', 'app'])).toEqual(['/']);
  });

  it('OAuth로 돌아와 처음 열 때(로딩 → 앱)는 옮기지 않는다 — 주소 그대로(공유·초대 등 딥링크 유지)', () => {
    expect(run(['loading', 'app'])).toEqual([]);
    expect(run(['loading', 'login'])).toEqual([]);
  });

  it('로그아웃하면 로그인 화면, 프로필 입력 중 로그아웃도 로그인 화면', () => {
    expect(run(['loading', 'app', 'login'])).toEqual(['/login']);
    expect(run(['loading', 'onboarding', 'login'])).toEqual(['/login']);
  });

  it('같은 상태가 다시 오거나(재조회) 오류 화면이면 옮기지 않는다, 오류에서 다시 시도해 앱이 되면 그 자리 그대로', () => {
    expect(run(['loading', 'app', 'loading', 'app'])).toEqual([]);
    expect(run(['loading', 'app', 'error'])).toEqual([]);
    expect(run(['loading', 'error', 'app'])).toEqual([]);
  });
});

/**
 * 페이지를 처음 열어 처음 확정될 때(웹 OAuth 복귀는 항상 새 페이지 로드). 기대값: AUTH-02(신규 가입은 프로필 입력, 기존 사용자는 보관함),
 * AUTH-03 웹 대응·NOTE-02(공유 수신·초대 링크는 로그인 전에도 그 화면), 약관은 공개 URL.
 * 2026-12-03 발견: 신규 가입자가 OAuth로 돌아오면 `/`가 막혀 내용 없는 /share에 갇혔다.
 */
describe('AUTH-01·02 처음 열 때 지금 주소가 열 수 없는 곳이면 그 상태의 첫 화면 (initialRouteTarget)', () => {
  const at = (pathname: string, hasShare = false) => ({ pathname, hasShare });

  it('신규 가입자가 OAuth로 돌아옴(`/`) → 프로필 입력', () => {
    expect(initialRouteTarget('onboarding', at('/'))).toBe('/onboarding/profile');
  });

  it('신규 가입자가 라우터가 고른 내용 없는 /share에 있으면 → 프로필 입력', () => {
    expect(initialRouteTarget('onboarding', at('/share'))).toBe('/onboarding/profile');
  });

  it('로그아웃 상태로 `/`·보호된 화면·내용 없는 /share → 로그인 화면', () => {
    expect(initialRouteTarget('login', at('/'))).toBe('/login');
    expect(initialRouteTarget('login', at('/items/abc'))).toBe('/login');
    expect(initialRouteTarget('login', at('/onboarding/profile'))).toBe('/login');
    expect(initialRouteTarget('login', at('/share'))).toBe('/login');
  });

  it('기존 사용자가 OAuth로 돌아옴(`/`)·딥링크 → 그대로', () => {
    expect(initialRouteTarget('app', at('/'))).toBeNull();
    expect(initialRouteTarget('app', at('/items/abc'))).toBeNull();
    expect(initialRouteTarget('app', at('/notes/n1'))).toBeNull();
  });

  it('기존 사용자가 로그인·프로필 입력 주소로 들어오면 → 보관함', () => {
    expect(initialRouteTarget('app', at('/login'))).toBe('/');
    expect(initialRouteTarget('app', at('/onboarding/profile'))).toBe('/');
  });

  it('이미 그 상태의 첫 화면이면 옮기지 않는다', () => {
    expect(initialRouteTarget('login', at('/login'))).toBeNull();
    expect(initialRouteTarget('onboarding', at('/onboarding/profile'))).toBeNull();
  });

  it('공유 내용이 있는 /share, 초대 링크, 약관은 어느 상태에서도 그대로 (딥링크 유지)', () => {
    for (const route of ['login', 'onboarding', 'app'] as const) {
      expect(initialRouteTarget(route, at('/share', true))).toBeNull();
      expect(initialRouteTarget(route, at('/invite/tok123'))).toBeNull();
      expect(initialRouteTarget(route, at('/privacy'))).toBeNull();
      expect(initialRouteTarget(route, at('/terms'))).toBeNull();
    }
  });

  it('오류 화면(프로필 조회 실패)에서는 옮기지 않는다', () => {
    expect(initialRouteTarget('error', at('/'))).toBeNull();
  });
});

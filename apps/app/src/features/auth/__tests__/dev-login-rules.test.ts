import { devLoginAvailable, isLocalSupabaseUrl } from '../dev-login-rules';

// 기대값 출처: 개발 편의 기능의 안전 조건 — 운영·스테이징(클라우드 Supabase)과 운영 빌드에서는
// 테스트 계정 로그인이 절대 보이지 않아야 한다 (AUTH-01 로그인 수단은 카카오·Google뿐).

describe('isLocalSupabaseUrl', () => {
  it.each([
    'http://127.0.0.1:54321',
    'http://localhost:54321',
    'http://[::1]:54321',
    'http://192.168.0.22:54321',
    'http://10.0.2.2:54321',
    'http://172.16.0.5:54321',
    'http://172.31.255.1:54321',
    'http://my-pc.local:54321',
  ])('로컬·사설망: %s', (url) => {
    expect(isLocalSupabaseUrl(url)).toBe(true);
  });

  it.each([
    ['클라우드 프로젝트', 'https://abcdefgh.supabase.co'],
    ['공인 IP', 'http://8.8.8.8:54321'],
    ['172.15 (사설 대역 밖)', 'http://172.15.0.1:54321'],
    ['172.32 (사설 대역 밖)', 'http://172.32.0.1:54321'],
    ['192.169 (사설 대역 밖)', 'http://192.169.0.1:54321'],
    ['localhost를 흉내 낸 도메인', 'https://localhost.evil.com'],
    ['127로 시작하는 도메인', 'https://127.0.0.1.nip.io'],
    ['잘못된 주소', 'not a url'],
    ['없음', undefined],
  ])('아님: %s', (_name, url) => {
    expect(isLocalSupabaseUrl(url)).toBe(false);
  });
});

describe('devLoginAvailable', () => {
  const local = 'http://127.0.0.1:54321';

  it('개발 빌드 + 로컬 + 비밀번호 있음 → 표시', () => {
    expect(devLoginAvailable({ isDev: true, url: local, password: 'pw' })).toBe(true);
  });

  it('부정: 운영 빌드면 로컬이어도 숨김', () => {
    expect(devLoginAvailable({ isDev: false, url: local, password: 'pw' })).toBe(false);
  });

  it('부정: 클라우드 Supabase면 개발 빌드여도 숨김', () => {
    expect(devLoginAvailable({ isDev: true, url: 'https://abcdefgh.supabase.co', password: 'pw' })).toBe(false);
  });

  it('부정: 비밀번호가 설정되지 않았으면 숨김 (.env.local 미생성)', () => {
    expect(devLoginAvailable({ isDev: true, url: local, password: undefined })).toBe(false);
    expect(devLoginAvailable({ isDev: true, url: local, password: '' })).toBe(false);
  });
});

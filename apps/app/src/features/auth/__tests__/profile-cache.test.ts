import { profileStateFrom, resolveAuthRoute } from '../auth-route';
import { parseCachedProfile } from '../profile-cache';

// 기대값 출처: PRD SHARE-07 "네트워크 없이 저장 가능" + AUTH-02 게이트(프로필이 있어야 앱).
// 오프라인 재실행 시 서버 조회는 실패하지만, 기기에 둔 같은 사용자의 프로필로 앱에 들어가야 한다.

const A = 'aaaaaaaa-0000-0000-0000-000000000001';
const cached = JSON.stringify({ id: A, display_name: '지수', avatar_color: '#208AEF', timezone: 'Asia/Seoul' });

describe('SHARE-07 parseCachedProfile', () => {
  it('같은 사용자의 저장된 프로필을 돌려준다', () => {
    expect(parseCachedProfile(cached, A)).toEqual({ id: A, display_name: '지수', avatar_color: '#208AEF', timezone: 'Asia/Seoul' });
  });

  it('부정: 다른 계정의 프로필이면 쓰지 않는다 (계정 전환 후 남의 프로필로 입장 금지)', () => {
    expect(parseCachedProfile(cached, 'bbbbbbbb-0000-0000-0000-000000000002')).toBeUndefined();
  });

  it.each([
    ['없음', null],
    ['깨진 JSON', '{oops'],
    ['필수 필드 누락', JSON.stringify({ id: A })],
  ])('부정: %s → 사용 안 함', (_name, raw) => {
    expect(parseCachedProfile(raw, A)).toBeUndefined();
  });
});

describe('SHARE-07 오프라인 재실행 게이트', () => {
  it('저장된 프로필이 있으면 서버 조회가 실패해도 앱으로 들어간다', () => {
    const profile = profileStateFrom({ data: parseCachedProfile(cached, A), isError: true });
    expect(resolveAuthRoute({ sessionReady: true, signedIn: true, profile })).toBe('app');
  });

  it('저장된 프로필이 없고 서버 조회가 실패하면 재시도 화면 (기존 동작 유지)', () => {
    const profile = profileStateFrom({ data: parseCachedProfile(null, A), isError: true });
    expect(resolveAuthRoute({ sessionReady: true, signedIn: true, profile })).toBe('error');
  });
});

import { guidePages, shouldShowPushPrimer } from '../onboarding-rules';

describe('SET-03 사용 안내', () => {
  it.each([
    ['android', false],
    ['ios', false],
    ['other', false],
    ['android', true],
    ['ios', true],
  ] as const)('3장 이내 (%s, standalone=%s)', (os, standalone) => {
    expect(guidePages({ os, standalone }).length).toBeLessThanOrEqual(3);
  });

  it('SET-03: Android는 공유 목록에서 길게 눌러 고정하는 방법을 안내한다', () => {
    const share = guidePages({ os: 'android', standalone: true }).find((p) => p.key === 'share');
    expect(share?.body).toContain('길게 눌러 고정');
  });

  it('홈 화면 앱으로 실행 중이면 설치 안내는 뺀다', () => {
    expect(guidePages({ os: 'ios', standalone: true }).map((p) => p.key)).toEqual(['share', 'add']);
    expect(guidePages({ os: 'ios', standalone: false })[0].key).toBe('install');
  });
});

describe('SET-04 알림 권한 설명 화면', () => {
  it('아직 묻지 않았고(default) 본 적 없을 때만 띄운다', () => {
    expect(shouldShowPushPrimer('default', false)).toBe(true);
    expect(shouldShowPushPrimer('default', true)).toBe(false);
    expect(shouldShowPushPrimer('granted', false)).toBe(false);
    expect(shouldShowPushPrimer('denied', false)).toBe(false);
    expect(shouldShowPushPrimer('unsupported', false)).toBe(false);
  });
});

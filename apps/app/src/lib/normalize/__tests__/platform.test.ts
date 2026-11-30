import { analyzeUrl, detectPlatform, shortLinkResolution } from '../index';

// 기대값 출처: PRD 4장 플랫폼 분류표 (폐쇄형 = Instagram, Threads, Facebook, TikTok, X, LinkedIn)
describe('NORM-04 detectPlatform — 폐쇄형', () => {
  it.each([
    ['https://www.instagram.com/reel/C9x/', 'instagram'],
    ['https://instagr.am/p/C9x/', 'instagram'],
    ['https://www.threads.net/@u/post/C1a', 'threads'],
    ['https://www.threads.com/@u/post/C1a', 'threads'],
    ['https://www.facebook.com/share/r/abc/', 'facebook'],
    ['https://m.facebook.com/story.php?id=1', 'facebook'],
    ['https://fb.watch/abc/', 'facebook'],
    ['https://www.tiktok.com/@u/video/1', 'tiktok'],
    ['https://vm.tiktok.com/ZSq8Lm2Ab/', 'tiktok'],
    ['https://vt.tiktok.com/ZSq8Lm2Ab/', 'tiktok'],
    ['https://x.com/u/status/1', 'x'],
    ['https://twitter.com/u/status/1', 'x'],
    ['https://t.co/abc', 'x'],
    ['https://www.linkedin.com/posts/abc', 'linkedin'],
    ['https://lnkd.in/abc', 'linkedin'],
  ])('%s → %s, is_closed=true', (url, platform) => {
    expect(detectPlatform(url)).toEqual({ platform, isClosed: true });
  });
});

describe('NORM-04 detectPlatform — 개방형', () => {
  it.each([
    ['https://www.youtube.com/watch?v=1', 'youtube'],
    ['https://youtu.be/1', 'youtube'],
    ['https://m.youtube.com/shorts/1', 'youtube'],
    ['https://blog.naver.com/id/1', 'naver_blog'],
    ['https://m.blog.naver.com/id/1', 'naver_blog'],
    ['https://someone.tistory.com/12', 'tistory'],
    ['https://brunch.co.kr/@w/1', 'brunch'],
    ['https://www.coupang.com/vp/products/1', 'coupang'],
    ['https://link.coupang.com/a/abc', 'coupang'],
    ['https://www.musinsa.com/products/1', 'musinsa'],
    ['https://news.example.co.kr/article/1', 'web'],
    ['https://naver.me/abc', 'web'],
  ])('%s → %s, is_closed=false', (url, platform) => {
    expect(detectPlatform(url)).toEqual({ platform, isClosed: false });
  });

  it('미확인 도메인은 개방형 기본 (PRD 분류표 마지막 행)', () => {
    expect(detectPlatform('https://unknown-site.dev/x')).toEqual({ platform: 'web', isClosed: false });
  });
});

describe('NORM-04 호스트 판별은 접미사 위장에 속지 않는다 (RULE-01 안전장치)', () => {
  it.each([
    'https://instagram.com.evil.example/p/1',
    'https://notinstagram.com/p/1',
    'https://x.com.attacker.dev/u/status/1',
    'https://faketiktok.com/@u/video/1',
  ])('%s 는 폐쇄형 플랫폼으로 판별하지 않는다', (url) => {
    expect(detectPlatform(url).isClosed).toBe(false);
  });

  it.each([
    ['https://www.instagram.com./p/1', 'instagram'],
    ['https://www.instagram%2Ecom./p/1', 'instagram'],
    ['https://vm.tiktok.com./x', 'tiktok'],
    ['https://x.com../u/status/1', 'x'],
  ])('끝에 점이 붙은 호스트(FQDN) %s 도 폐쇄형 %s 로 판별한다', (url, platform) => {
    expect(detectPlatform(url)).toEqual({ platform, isClosed: true });
  });

  it('끝에 점이 붙은 폐쇄형 단축 링크도 server 해제 대상이 아니다', () => {
    expect(shortLinkResolution('https://vm.tiktok.com./x')).toBe('device');
    expect(shortLinkResolution('https://t.co./abc')).toBe('device');
  });

  it('대문자 호스트도 폐쇄형으로 판별한다 (판별 누락 → 서버가 폐쇄형에 요청하는 사고 방지)', () => {
    expect(detectPlatform('https://WWW.INSTAGRAM.COM/p/1')).toEqual({ platform: 'instagram', isClosed: true });
  });

  it('URL이 아니면 web/개방형으로 두되 예외를 던지지 않는다', () => {
    expect(detectPlatform('not a url')).toEqual({ platform: 'web', isClosed: false });
  });
});

// web-mvp.md NORM-03: 개방형 단축 링크만 서버 해제 허용, 폐쇄형 단축 링크는 해제하지 않음, youtu.be는 해제 불필요
describe('NORM-03 shortLinkResolution', () => {
  it.each([
    ['https://naver.me/xAbC', 'server'],
    ['https://link.coupang.com/a/bXyZ', 'server'],
    ['https://bit.ly/3abc', 'server'],
    ['https://vm.tiktok.com/ZSq8Lm2Ab/', 'device'],
    ['https://vt.tiktok.com/ZSq8Lm2Ab/', 'device'],
    ['https://t.co/abc', 'device'],
    ['https://lnkd.in/abc', 'device'],
    ['https://fb.me/abc', 'device'],
    ['https://youtu.be/Qm4dT7sLk2E', 'none'],
    ['https://www.instagram.com/reel/C9x/', 'none'],
    ['https://blog.naver.com/id/1', 'none'],
    ['not a url', 'none'],
  ])('%s → %s', (url, expected) => {
    expect(shortLinkResolution(url)).toBe(expected);
  });

  it('폐쇄형 플랫폼 URL은 어떤 것도 server 해제 대상이 되지 않는다 (RULE-01)', () => {
    const closed = [
      'https://vm.tiktok.com/a/',
      'https://t.co/a',
      'https://lnkd.in/a',
      'https://fb.me/a',
      'https://fb.watch/a/',
      'https://www.instagram.com/p/a/',
      'https://www.threads.net/@u/post/a',
      'https://x.com/u/status/1',
    ];
    for (const url of closed) {
      expect(shortLinkResolution(url)).not.toBe('server');
    }
  });
});

describe('NORM-01~04 analyzeUrl — 공유 텍스트 한 번에 처리', () => {
  it('TikTok 공유 텍스트: URL 추출 → 원문 보관 → 폐쇄형 판별 → 기기 해제 대상', () => {
    expect(analyzeUrl('5분 완성 라떼 #홈카페 https://vm.tiktok.com/ZSq8Lm2Ab/')).toEqual({
      url: 'https://vm.tiktok.com/ZSq8Lm2Ab/',
      urlRaw: 'https://vm.tiktok.com/ZSq8Lm2Ab/',
      platform: 'tiktok',
      isClosed: true,
      shortLink: 'device',
      memoSuggestion: '5분 완성 라떼 #홈카페',
    });
  });

  it('YouTube 공유: 정규화된 url과 공유받은 원문 url_raw를 모두 남긴다', () => {
    expect(analyzeUrl('https://youtu.be/Qm4dT7sLk2E?si=Xb81')).toEqual({
      url: 'https://www.youtube.com/watch?v=Qm4dT7sLk2E',
      urlRaw: 'https://youtu.be/Qm4dT7sLk2E?si=Xb81',
      platform: 'youtube',
      isClosed: false,
      shortLink: 'none',
      memoSuggestion: '',
    });
  });

  it('X 단축 링크(t.co)는 x.com으로 바꾸지 않아 폐쇄형 단축 링크 정보가 남는다', () => {
    expect(analyzeUrl('https://t.co/AbC123?amp=1')).toEqual({
      url: 'https://t.co/AbC123',
      urlRaw: 'https://t.co/AbC123?amp=1',
      platform: 'x',
      isClosed: true,
      shortLink: 'device',
      memoSuggestion: '',
    });
  });

  it('URL이 없는 텍스트는 링크 없는 아이템 + 메모 초깃값 (PRD 12장 엣지 케이스)', () => {
    expect(analyzeUrl('주말에 가 볼 카페 성수동')).toEqual({
      url: null,
      urlRaw: null,
      platform: null,
      isClosed: false,
      shortLink: 'none',
      memoSuggestion: '주말에 가 볼 카페 성수동',
    });
  });
});

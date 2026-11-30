import { normalizeUrl } from '../index';

// 기대값 출처: PRD 7.3 "정규화 규칙" 표. 표의 입력·결과를 그대로 옮긴다.
describe('NORM-02 normalizeUrl — PRD 정규화 표', () => {
  it.each([
    [
      'Instagram: query 전부 제거, /reel/ 유지',
      'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2',
      'https://www.instagram.com/reel/C9xR2mKp7Ab/',
    ],
    [
      'YouTube: youtu.be → watch?v=, si 제거',
      'https://youtu.be/Qm4dT7sLk2E?si=Xb81',
      'https://www.youtube.com/watch?v=Qm4dT7sLk2E',
    ],
    [
      'X: query 제거',
      'https://x.com/user/status/185993?s=46',
      'https://x.com/user/status/185993',
    ],
    [
      'Threads: threads.net → threads.com, query 제거',
      'https://www.threads.net/@u/post/C1a?xmt=..',
      'https://www.threads.com/@u/post/C1a',
    ],
    [
      '네이버 블로그: m.blog → blog',
      'https://m.blog.naver.com/id/2236',
      'https://blog.naver.com/id/2236',
    ],
  ])('%s', (_name, input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });
});

describe('NORM-02 Instagram', () => {
  it.each([
    ['/p/ 경로 유지', 'https://www.instagram.com/p/Cabc123/?utm_source=ig_web_copy_link', 'https://www.instagram.com/p/Cabc123/'],
    ['/tv/ 경로 유지', 'https://www.instagram.com/tv/Cxyz/?igsh=a', 'https://www.instagram.com/tv/Cxyz/'],
    ['www 없는 호스트 → www', 'https://instagram.com/reel/C9xR2mKp7Ab/', 'https://www.instagram.com/reel/C9xR2mKp7Ab/'],
    ['끝 슬래시가 없어도 같은 결과', 'https://www.instagram.com/reel/C9xR2mKp7Ab', 'https://www.instagram.com/reel/C9xR2mKp7Ab/'],
    ['query에 원래 남겨야 할 값이 있어도 전부 제거', 'https://www.instagram.com/p/Cabc123/?img_index=2', 'https://www.instagram.com/p/Cabc123/'],
    ['instagr.am 단축 도메인 → www.instagram.com', 'https://instagr.am/p/Cabc123', 'https://www.instagram.com/p/Cabc123/'],
    ['끝에 점이 붙은 호스트도 같은 URL로', 'https://www.instagram.com./reel/C9xR2mKp7Ab/', 'https://www.instagram.com/reel/C9xR2mKp7Ab/'],
  ])('%s', (_name, input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it('같은 게시물의 공유 링크 변형들이 하나의 URL로 모인다 (SHARE-09 중복 감지 전제)', () => {
    const variants = [
      'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2',
      'https://instagram.com/reel/C9xR2mKp7Ab?utm_source=ig_web_copy_link',
      'https://www.INSTAGRAM.com/reel/C9xR2mKp7Ab/#comments',
    ];
    expect(new Set(variants.map(normalizeUrl)).size).toBe(1);
  });
});

describe('NORM-02 TikTok', () => {
  it('전체 URL은 query 제거', () => {
    expect(normalizeUrl('https://www.tiktok.com/@cafe.lover/video/7301234567890123456?is_from_webapp=1&sender_device=pc')).toBe(
      'https://www.tiktok.com/@cafe.lover/video/7301234567890123456',
    );
  });

  it('m.tiktok.com / tiktok.com → www.tiktok.com', () => {
    expect(normalizeUrl('https://m.tiktok.com/@u/video/1?lang=ko')).toBe('https://www.tiktok.com/@u/video/1');
    expect(normalizeUrl('https://tiktok.com/@u/video/1')).toBe('https://www.tiktok.com/@u/video/1');
  });

  it('해제하지 못한 단축 링크(vm.tiktok.com)는 호스트를 바꾸지 않고 query만 제거 (web-mvp NORM-03)', () => {
    expect(normalizeUrl('https://vm.tiktok.com/ZSq8Lm2Ab/?k=1')).toBe('https://vm.tiktok.com/ZSq8Lm2Ab/');
  });
});

describe('NORM-02 YouTube', () => {
  it.each([
    ['t 파라미터만 유지', 'https://www.youtube.com/watch?v=Qm4dT7sLk2E&list=PL1&t=42s&si=x', 'https://www.youtube.com/watch?v=Qm4dT7sLk2E&t=42s'],
    ['youtu.be의 t도 유지', 'https://youtu.be/Qm4dT7sLk2E?t=90', 'https://www.youtube.com/watch?v=Qm4dT7sLk2E&t=90'],
    ['m.youtube.com → www', 'https://m.youtube.com/watch?v=Qm4dT7sLk2E&feature=share', 'https://www.youtube.com/watch?v=Qm4dT7sLk2E'],
    ['youtube.com → www', 'https://youtube.com/watch?v=Qm4dT7sLk2E', 'https://www.youtube.com/watch?v=Qm4dT7sLk2E'],
    ['shorts는 /shorts/{id} 유지, query 제거', 'https://youtube.com/shorts/Ab12Cd34Ef5?si=zz&feature=share', 'https://www.youtube.com/shorts/Ab12Cd34Ef5'],
    ['그 밖의 경로(/live/)는 t만 유지', 'https://www.youtube.com/live/Xy12?si=a&t=10&feature=share', 'https://www.youtube.com/live/Xy12?t=10'],
    ['id 없는 youtu.be는 youtube.com 루트로', 'https://youtu.be/?si=a', 'https://www.youtube.com/'],
  ])('%s', (_name, input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });
});

describe('NORM-02 X', () => {
  it('t.co 단축 링크는 호스트 유지, query만 제거 (해제 전이라 x.com으로 바꾸면 다른 URL이 됨)', () => {
    expect(normalizeUrl('https://t.co/AbC123?amp=1')).toBe('https://t.co/AbC123');
  });

  it.each([
    ['twitter.com → x.com', 'https://twitter.com/user/status/185993', 'https://x.com/user/status/185993'],
    ['mobile.twitter.com → x.com', 'https://mobile.twitter.com/user/status/185993?s=20', 'https://x.com/user/status/185993'],
    ['www.x.com → x.com', 'https://www.x.com/user/status/185993?t=abc', 'https://x.com/user/status/185993'],
  ])('%s', (_name, input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });
});

describe('NORM-02 네이버 블로그', () => {
  it('추적 파라미터는 제거하고 다른 파라미터는 유지', () => {
    expect(normalizeUrl('https://m.blog.naver.com/PostView.naver?blogId=id&logNo=2236&utm_source=share&ref=kakao')).toBe(
      'https://blog.naver.com/PostView.naver?blogId=id&logNo=2236',
    );
  });
});

describe('NORM-02 Threads', () => {
  it('threads.net (www 없음) → www.threads.com', () => {
    expect(normalizeUrl('https://threads.net/@u/post/C1a')).toBe('https://www.threads.com/@u/post/C1a');
  });
  it('이미 threads.com이면 query만 제거', () => {
    expect(normalizeUrl('https://www.threads.com/@u/post/C1a?igshid=1')).toBe('https://www.threads.com/@u/post/C1a');
  });
});

describe('NORM-02 공통 규칙', () => {
  it.each(['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid', 'gclid', 'igsh', 'si', 's', 'ref'])(
    '추적 파라미터 %s 제거, 다른 파라미터는 유지',
    (param) => {
      expect(normalizeUrl(`https://example.com/post?id=7&${param}=zzz`)).toBe('https://example.com/post?id=7');
    },
  );

  it('파라미터 이름이 비슷하기만 한 것은 지우지 않는다 (sort, refresh, user_id)', () => {
    expect(normalizeUrl('https://shop.example.com/list?sort=new&refresh=1&user_id=3')).toBe(
      'https://shop.example.com/list?sort=new&refresh=1&user_id=3',
    );
  });

  it('프래그먼트 제거', () => {
    expect(normalizeUrl('https://brunch.co.kr/@writer/12#comment')).toBe('https://brunch.co.kr/@writer/12');
  });

  it('호스트 소문자화, 경로 대소문자는 유지', () => {
    expect(normalizeUrl('https://Example.COM/Path/ABC')).toBe('https://example.com/Path/ABC');
  });

  it('추적 파라미터만 있으면 ? 도 남기지 않는다', () => {
    expect(normalizeUrl('https://example.com/a?utm_source=x&fbclid=y')).toBe('https://example.com/a');
  });

  it('같은 입력을 두 번 정규화해도 결과가 같다 (멱등)', () => {
    const inputs = [
      'https://youtu.be/Qm4dT7sLk2E?si=Xb81&t=5',
      'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2',
      'https://m.blog.naver.com/id/2236?utm_source=x',
      'https://example.com/a?b=1#c',
    ];
    for (const input of inputs) {
      const once = normalizeUrl(input);
      expect(normalizeUrl(once)).toBe(once);
    }
  });

  it('URL로 해석할 수 없는 문자열은 공백만 정리해 그대로 돌려준다 (저장은 막지 않음)', () => {
    expect(normalizeUrl('  not a url  ')).toBe('not a url');
  });
});

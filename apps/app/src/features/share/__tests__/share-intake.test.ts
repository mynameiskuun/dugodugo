import { hasShareParams, parseShare } from '../share-intake';

// 기대값 출처: PRD NORM-01 "5분 완성 라떼 #홈카페 https://vm.tiktok.com/x/ → URL만 추출, 앞 문구는 메모 초깃값으로 제안",
// NORM-02 정규화 표(Instagram query 제거, YouTube youtu.be → watch?v=, X twitter.com → x.com),
// 12장 "URL이 없는 텍스트 공유 → 링크 없는 아이템 생성, 공유 텍스트를 메모 초깃값으로",
// ITEM-01 "메모(0~500자)", web-mvp 1장 SHARE-02 "PWA Web Share Target (manifest.share_target → /share)".

describe('SHARE-02 웹 공유 수신 해석 (NORM-01 적용)', () => {
  it('NORM-01: 공유 텍스트의 URL만 링크로, 앞 문구는 메모 초깃값으로', () => {
    const r = parseShare({ text: '5분 완성 라떼 #홈카페 https://vm.tiktok.com/x/' });
    expect(r).toEqual({
      kind: 'link',
      link: expect.objectContaining({ urlRaw: 'https://vm.tiktok.com/x/', platform: 'tiktok', isClosed: true }),
      memo: '5분 완성 라떼 #홈카페',
    });
  });

  it('NORM-02: url 파라미터로 온 Instagram 링크는 정규화 URL로 (query 제거)', () => {
    const r = parseShare({ url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2' });
    expect(r.kind === 'link' && r.link.url).toBe('https://www.instagram.com/reel/C9xR2mKp7Ab/');
    expect(r.kind === 'link' && r.link.urlRaw).toBe('https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2');
    expect(r.kind === 'link' && r.memo).toBeNull();
  });

  it('NORM-02: YouTube 앱처럼 제목은 title, 링크는 text로 오면 링크는 정규화, 제목은 메모 초깃값', () => {
    const r = parseShare({ title: '제주 카페 브이로그', text: 'https://youtu.be/Qm4dT7sLk2E?si=Xb81' });
    expect(r).toEqual({
      kind: 'link',
      link: expect.objectContaining({ url: 'https://www.youtube.com/watch?v=Qm4dT7sLk2E', platform: 'youtube', isClosed: false }),
      memo: '제주 카페 브이로그',
    });
  });

  it('SHARE-02: text에 url 파라미터와 같은 URL이 또 있어도 메모에 남지 않는다 (NORM-02 twitter.com → x.com)', () => {
    const r = parseShare({
      text: '이 게시물 봐 https://twitter.com/user/status/185993?s=46',
      url: 'https://twitter.com/user/status/185993?s=46',
    });
    expect(r.kind === 'link' && r.link.url).toBe('https://x.com/user/status/185993');
    expect(r.kind === 'link' && r.memo).toBe('이 게시물 봐');
  });

  it('SHARE-02: 링크 칸 우선순위는 url → text → title, 나머지 칸의 다른 URL은 메모에 문구로 남는다', () => {
    const all = parseShare({
      url: 'https://x.com/a/status/1',
      text: '브이로그 https://youtu.be/AAA',
      title: 'https://blog.naver.com/b/1',
    });
    expect(all.kind === 'link' && all.link.url).toBe('https://x.com/a/status/1');
    expect(all.kind === 'link' && all.memo).toBe('https://blog.naver.com/b/1 브이로그 https://youtu.be/AAA');

    const noUrlParam = parseShare({ text: '브이로그 https://youtu.be/AAA', title: 'https://blog.naver.com/b/1' });
    expect(noUrlParam.kind === 'link' && noUrlParam.link.platform).toBe('youtube');
    expect(noUrlParam.kind === 'link' && noUrlParam.memo).toBe('https://blog.naver.com/b/1 브이로그');

    const titleOnly = parseShare({ title: '네이버 글 https://m.blog.naver.com/id/2236' });
    expect(titleOnly.kind === 'link' && titleOnly.link.url).toBe('https://blog.naver.com/id/2236');
  });

  it('NORM-01: "(링크)"처럼 괄호로 감싼 URL은 빈 괄호를 남기지 않는다', () => {
    const r = parseShare({ text: '제주 카페 (https://www.youtube.com/shorts/abc) 꼭 가기' });
    expect(r.kind === 'link' && r.memo).toBe('제주 카페 꼭 가기');
  });

  it('SHARE-02: url 칸에 URL이 아닌 문구가 오면 텍스트 공유로 보고 메모에 넣는다', () => {
    expect(parseShare({ url: '그냥 문구', text: '메모' })).toEqual({ kind: 'text', memo: '메모 그냥 문구' });
  });

  it('NORM-01: title과 text가 같은 문구면 메모 초깃값에 한 번만 넣는다', () => {
    const r = parseShare({ title: '라떼 레시피', text: '라떼 레시피 https://www.youtube.com/shorts/abc' });
    expect(r.kind === 'link' && r.memo).toBe('라떼 레시피');
  });

  it('12장: URL이 없는 텍스트는 링크 없는 아이템 — 공유 텍스트가 메모 초깃값', () => {
    expect(parseShare({ title: '', text: '  성수동 소금빵 맛집\n꼭 가보기 ' })).toEqual({
      kind: 'text',
      memo: '성수동 소금빵 맛집 꼭 가보기',
    });
  });

  it('NORM-01: http(s)가 아닌 주소는 링크로 보지 않는다', () => {
    expect(parseShare({ text: 'ftp://example.com/file' })).toEqual({ kind: 'text', memo: 'ftp://example.com/file' });
  });

  it('SHARE-02: 아무 내용도 없으면 empty (빈 아이템을 만들지 않는다)', () => {
    expect(parseShare({})).toEqual({ kind: 'empty' });
    expect(parseShare({ title: '  ', text: '', url: '' })).toEqual({ kind: 'empty' });
  });

  it('ITEM-01 경계: 메모 초깃값은 500자까지만 (501자째부터 자른다, 이모지는 1자)', () => {
    const r = parseShare({ text: '😀'.repeat(501) });
    expect(r.kind === 'text' && [...(r.memo ?? '')].length).toBe(500);
    const exact = parseShare({ text: '가'.repeat(500) });
    expect(exact.kind === 'text' && exact.memo).toBe('가'.repeat(500));
  });

  it('SHARE-02: 같은 키가 여러 번 오면(배열) 첫 값을 쓴다', () => {
    const r = parseShare({ url: ['https://x.com/a/status/1', 'https://x.com/b/status/2'] });
    expect(r.kind === 'link' && r.link.url).toBe('https://x.com/a/status/1');
  });

  it('SHARE-02 hasShareParams: 공백만 있으면 공유 내용 없음', () => {
    expect(hasShareParams({ title: ' ', text: '' })).toBe(false);
    expect(hasShareParams({ text: '메모' })).toBe(true);
  });
});

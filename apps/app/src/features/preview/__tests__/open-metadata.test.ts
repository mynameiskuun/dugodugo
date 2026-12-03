/**
 * PREVIEW-01 / RULE-01: Edge Function `fetch_open_metadata`의 핵심 로직 (supabase/functions/_shared/open-metadata.ts).
 * 기대값: PRD 4장 RULE-01·02, 플랫폼 분류표, 7.6 PREVIEW-01(5초 타임아웃), 9장 API(`is_closed` 도메인이면 요청 없이 skipped).
 * 네트워크는 가짜 fetch로 바꿔 "어떤 주소에 요청했는지"를 결과로 확인한다.
 */
import {
  CLOSED_DOMAINS,
  fetchOpenMetadata,
  parseOpenGraph,
  type FetchLike,
} from '../../../../../../supabase/functions/_shared/open-metadata';
import { CLOSED_PLATFORMS, DOMAINS } from '@/lib/normalize/platform';

type Route = { status?: number; headers?: Record<string, string>; body?: string | Uint8Array<ArrayBuffer>; error?: Error };

/** 주소별 응답을 정해 두고 요청한 주소를 기록하는 가짜 fetch */
function fakeFetch(routes: Record<string, Route>) {
  const requested: string[] = [];
  const fetch: FetchLike = async (url) => {
    requested.push(url);
    const r = routes[url];
    if (!r) throw new Error(`예상하지 못한 요청: ${url}`);
    if (r.error) throw r.error;
    return new Response(r.body ?? '', { status: r.status ?? 200, headers: r.headers ?? { 'content-type': 'text/html; charset=utf-8' } });
  };
  return { fetch, requested };
}

const html = (head: string) => `<!doctype html><html><head>${head}</head><body>본문</body></html>`;

describe('RULE-01 폐쇄형 SNS에는 서버가 요청하지 않는다', () => {
  it.each([
    'https://www.instagram.com/reel/C9xR2mKp7Ab/',
    'https://instagr.am/p/abc/',
    'https://www.threads.net/@moa/post/xyz',
    'https://www.threads.com/@moa/post/xyz',
    'https://m.facebook.com/story.php?id=1',
    'https://fb.watch/abc/',
    'https://www.tiktok.com/@moa/video/123',
    'https://vm.tiktok.com/ZMabc/',
    'https://x.com/moa/status/1',
    'https://twitter.com/moa/status/1',
    'https://t.co/abc',
    'https://www.linkedin.com/posts/abc',
    'https://lnkd.in/abc',
    'https://WWW.INSTAGRAM.COM/p/abc/',
    'https://instagram.com./p/abc/',
  ])('%s → 요청 0건, skipped', async (url) => {
    const { fetch, requested } = fakeFetch({});
    await expect(fetchOpenMetadata(url, { fetch })).resolves.toEqual({ skipped: true, reason: 'closed' });
    expect(requested).toEqual([]);
  });

  it('개방형 링크가 폐쇄형으로 리다이렉트하면 그 페이지는 요청하지 않는다', async () => {
    const { fetch, requested } = fakeFetch({
      'https://bit.ly/abc': { status: 301, headers: { location: 'https://www.instagram.com/reel/C9xR2mKp7Ab/' } },
    });
    await expect(fetchOpenMetadata('https://bit.ly/abc', { fetch })).resolves.toEqual({ skipped: true, reason: 'closed' });
    expect(requested).toEqual(['https://bit.ly/abc']);
  });

  it('리다이렉트 여러 단계 중 어디에서든 폐쇄형이 나오면 멈춘다', async () => {
    const { fetch, requested } = fakeFetch({
      'https://naver.me/a': { status: 302, headers: { location: 'https://han.gl/b' } },
      'https://han.gl/b': { status: 302, headers: { location: '//t.co/c' } },
    });
    await expect(fetchOpenMetadata('https://naver.me/a', { fetch })).resolves.toEqual({ skipped: true, reason: 'closed' });
    expect(requested).toEqual(['https://naver.me/a', 'https://han.gl/b']);
  });

  it('서버의 폐쇄형 도메인 목록은 앱의 플랫폼 판별(NORM-04) 폐쇄형 도메인과 같다', () => {
    const appClosed = DOMAINS.filter(([p]) => (CLOSED_PLATFORMS as readonly string[]).includes(p)).flatMap(([, d]) => d);
    expect([...CLOSED_DOMAINS].sort()).toEqual([...appClosed].sort());
  });
});

describe('PREVIEW-01 개방형 og 메타데이터', () => {
  it('og:title·og:image·og:site_name을 돌려준다', async () => {
    const { fetch } = fakeFetch({
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ': {
        body: html(
          '<meta property="og:site_name" content="YouTube"><meta property="og:title" content="Rick Astley - Never Gonna Give You Up">' +
            '<meta property="og:image" content="https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg">',
        ),
      },
    });
    await expect(fetchOpenMetadata('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { fetch })).resolves.toEqual({
      title: 'Rick Astley - Never Gonna Give You Up',
      image_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
      site_name: 'YouTube',
    });
  });

  it('개방형 단축 링크는 리다이렉트를 따라가 최종 페이지의 og를 읽고, 상대 경로 이미지는 최종 주소 기준으로 바꾼다', async () => {
    const { fetch, requested } = fakeFetch({
      'https://naver.me/xAbC12': { status: 302, headers: { location: 'https://blog.naver.com/moa/223456789' } },
      'https://blog.naver.com/moa/223456789': {
        body: html('<meta property="og:title" content="성수 카페 투어"><meta property="og:image" content="/thumb/1.jpg">'),
      },
    });
    const result = await fetchOpenMetadata('https://naver.me/xAbC12', { fetch });
    expect(result).toEqual({ title: '성수 카페 투어', image_url: 'https://blog.naver.com/thumb/1.jpg', site_name: null });
    expect(requested).toEqual(['https://naver.me/xAbC12', 'https://blog.naver.com/moa/223456789']);
  });

  it('og:title이 없으면 <title>을 쓴다', () => {
    expect(parseOpenGraph(html('<title>\n  무신사 스탠다드  </title>'), 'https://www.musinsa.com/')).toEqual({
      title: '무신사 스탠다드',
      image_url: null,
      site_name: null,
    });
  });

  it('속성 순서·따옴표·HTML 엔티티와 무관하게 읽고, 같은 태그가 여럿이면 처음 값을 쓴다', () => {
    const page = html(
      `<meta content='Tom &amp; Jerry &#39;특집&#x27;' property='og:title'>` +
        '<meta property="og:title" content="두 번째">' +
        '<META PROPERTY="og:image:secure_url" CONTENT="https://img.example.com/a.png">',
    );
    expect(parseOpenGraph(page, 'https://example.com/post')).toEqual({
      title: "Tom & Jerry '특집'",
      image_url: 'https://img.example.com/a.png',
      site_name: null,
    });
  });

  it('javascript:·data: 이미지 주소는 버린다', () => {
    for (const img of ['javascript:alert(1)', 'data:image/png;base64,AAAA']) {
      expect(parseOpenGraph(html(`<meta property="og:image" content="${img}">`), 'https://example.com/').image_url).toBeNull();
    }
  });

  it('제목은 300자에서 자른다 (DB에는 입력 제안값으로만 저장)', () => {
    const long = '가'.repeat(301);
    expect(parseOpenGraph(html(`<meta property="og:title" content="${long}">`), 'https://example.com/').title).toBe('가'.repeat(300));
  });

  it('EUC-KR 페이지도 한글을 읽는다 (Content-Type charset)', async () => {
    // "한글" = EUC-KR C7 D1 B1 DB
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('<html><head><meta property="og:title" content="'),
      0xc7, 0xd1, 0xb1, 0xdb,
      ...new TextEncoder().encode('"></head></html>'),
    ]);
    const { fetch } = fakeFetch({ 'https://news.example.co.kr/1': { body: bytes, headers: { 'content-type': 'text/html; charset=EUC-KR' } } });
    await expect(fetchOpenMetadata('https://news.example.co.kr/1', { fetch })).resolves.toMatchObject({ title: '한글' });
  });

  it('EUC-KR 페이지도 한글을 읽는다 (<meta charset>)', async () => {
    const bytes = new Uint8Array([
      ...new TextEncoder().encode('<html><head><meta charset="euc-kr"><title>'),
      0xc7, 0xd1, 0xb1, 0xdb,
      ...new TextEncoder().encode('</title></head></html>'),
    ]);
    const { fetch } = fakeFetch({ 'https://news.example.co.kr/2': { body: bytes, headers: { 'content-type': 'text/html' } } });
    await expect(fetchOpenMetadata('https://news.example.co.kr/2', { fetch })).resolves.toMatchObject({ title: '한글' });
  });
});

describe('PREVIEW-01 실패해도 저장을 막지 않는다 (빈 값 + 사유, 예외 없음)', () => {
  const EMPTY = { title: null, image_url: null, site_name: null };

  it.each([
    ['404', { status: 404 }, 'http'],
    ['HTML이 아님', { headers: { 'content-type': 'image/jpeg' }, body: 'xx' }, 'not_html'],
    ['네트워크 오류', { error: new TypeError('fetch failed') }, 'network'],
    ['Location 없는 리다이렉트', { status: 302, headers: {} }, 'http'],
  ] as const)('%s → failed', async (_, route, failed) => {
    const { fetch } = fakeFetch({ 'https://example.com/a': route as Route });
    await expect(fetchOpenMetadata('https://example.com/a', { fetch })).resolves.toEqual({ ...EMPTY, failed });
  });

  it('리다이렉트가 5번을 넘으면 멈춘다', async () => {
    const routes: Record<string, Route> = {};
    for (let i = 0; i < 10; i++) routes[`https://example.com/${i}`] = { status: 302, headers: { location: `/${i + 1}` } };
    const { fetch, requested } = fakeFetch(routes);
    await expect(fetchOpenMetadata('https://example.com/0', { fetch })).resolves.toEqual({ ...EMPTY, failed: 'redirects' });
    expect(requested).toHaveLength(6); // 처음 1번 + 리다이렉트 5번
  });

  it('잘못된 주소는 요청하지 않는다', async () => {
    const { fetch, requested } = fakeFetch({});
    await expect(fetchOpenMetadata('링크 아님', { fetch })).resolves.toEqual({ skipped: true, reason: 'invalid' });
    expect(requested).toEqual([]);
  });

  describe('5초 타임아웃 (PRD 9장)', () => {
    // 스트림 내부 스케줄링(마이크로태스크·setImmediate)은 진짜로 둔다 — 가짜로 바꾸면 이후 테스트의 스트림 읽기가 멈춘다
    const fakeTimers = () => jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
    afterEach(() => jest.useRealTimers());

    it('응답이 5초 안에 오지 않으면 timeout — 4.999초에는 아직 기다린다', async () => {
      fakeTimers();
      const hanging: FetchLike = (_url, init) =>
        new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
      let settled = false;
      const p = fetchOpenMetadata('https://slow.example.com/', { fetch: hanging }).finally(() => (settled = true));
      await jest.advanceTimersByTimeAsync(4_999);
      expect(settled).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await expect(p).resolves.toEqual({ ...EMPTY, failed: 'timeout' });
    });

    it('본문을 읽는 도중에 5초가 지나도 timeout', async () => {
      fakeTimers();
      const slowBody: FetchLike = async () =>
        new Response(new ReadableStream({ start: (c) => c.enqueue(new TextEncoder().encode('<html><head>')) /* 닫지 않음 */ }), {
          headers: { 'content-type': 'text/html' },
        });
      const p = fetchOpenMetadata('https://slow.example.com/', { fetch: slowBody });
      await jest.advanceTimersByTimeAsync(5_000);
      await expect(p).resolves.toEqual({ ...EMPTY, failed: 'timeout' });
    });
  });

  /** 64KB 청크를 이어 보내는 응답. heads[i] = i번째 청크에 넣을 문자열(없으면 공백 64KB) */
  function chunked(heads: Record<number, string>, totalChunks: number) {
    const enc = new TextEncoder();
    const state = { pulled: 0 };
    const fetch: FetchLike = async () =>
      new Response(
        new ReadableStream({
          pull(c) {
            const i = state.pulled++;
            if (i >= totalChunks) return c.close();
            c.enqueue(heads[i] !== undefined ? enc.encode(heads[i]) : new Uint8Array(64 * 1024).fill(0x20));
          },
        }),
        { headers: { 'content-type': 'text/html' } },
      );
    return { fetch, state };
  }

  it('YouTube처럼 og 태그가 0.9MB 지점에 있어도 읽는다', async () => {
    // 64KB × 14 ≈ 0.9MB 뒤에 og 태그 (2026-12-01 실제 YouTube 응답: og:title이 약 864KB 지점)
    const { fetch } = chunked({ 0: '<html><head><script>', 14: '</script><meta property="og:title" content="Never Gonna Give You Up"></head>' }, 30);
    await expect(fetchOpenMetadata('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { fetch })).resolves.toMatchObject({
      title: 'Never Gonna Give You Up',
    });
  });

  it('</head>가 나오면 거기서 읽기를 멈춘다 (나머지 본문은 받지 않음)', async () => {
    const { fetch, state } = chunked({ 0: '<html><head><title>짧은 페이지</title></he', 1: 'ad><body>' }, 100);
    await expect(fetchOpenMetadata('https://example.com/', { fetch })).resolves.toMatchObject({ title: '짧은 페이지' });
    expect(state.pulled).toBeLessThanOrEqual(4); // 청크 경계에 걸친 </head>도 찾는다
  });

  it('</head>가 없으면 최대 2MB까지만 읽는다 — 그 뒤의 태그는 읽지 않는다', async () => {
    const { fetch, state } = chunked({ 0: '<html><head><meta property="og:site_name" content="앞">', 40: '<meta property="og:title" content="뒤">' }, 100);
    const result = await fetchOpenMetadata('https://big.example.com/', { fetch });
    expect(result).toEqual({ title: null, image_url: null, site_name: '앞' });
    expect(state.pulled).toBeLessThan(40); // 2MB = 64KB × 32 (+ 스트림이 미리 당겨 오는 몇 개)
  });
});

describe('SSRF 방지: 내부·사설 주소에는 요청하지 않는다', () => {
  it.each([
    'http://localhost/',
    'http://127.0.0.1/',
    'http://2130706433/', // = 127.0.0.1
    'http://10.0.0.5/',
    'http://172.16.0.1/',
    'http://192.168.0.10/',
    'http://169.254.169.254/latest/meta-data/', // 클라우드 메타데이터
    'http://100.64.0.1/',
    'http://[::1]/',
    'http://intranet/',
    'http://printer.local/',
    'http://db.internal/',
    'https://example.com:8443/',
    'ftp://example.com/file',
    'https://user:pass@example.com/',
  ])('%s → 요청 0건', async (url) => {
    const { fetch, requested } = fakeFetch({});
    await expect(fetchOpenMetadata(url, { fetch })).resolves.toEqual({ skipped: true, reason: 'blocked' });
    expect(requested).toEqual([]);
  });

  it('공개 주소가 내부 주소로 리다이렉트해도 따라가지 않는다', async () => {
    const { fetch, requested } = fakeFetch({
      'https://example.com/r': { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } },
    });
    await expect(fetchOpenMetadata('https://example.com/r', { fetch })).resolves.toEqual({ skipped: true, reason: 'blocked' });
    expect(requested).toEqual(['https://example.com/r']);
  });

  it('리다이렉트 응답의 Location을 따라갈 때도 사람인 척하지 않는 같은 User-Agent를 보낸다', async () => {
    const agents: string[] = [];
    const fetch: FetchLike = async (url, init) => {
      agents.push(init.headers['user-agent']);
      return url.endsWith('/r')
        ? new Response('', { status: 302, headers: { location: '/end' } })
        : new Response(html('<title>끝</title>'), { headers: { 'content-type': 'text/html' } });
    };
    await fetchOpenMetadata('https://example.com/r', { fetch });
    expect(agents).toHaveLength(2);
    expect(new Set(agents).size).toBe(1);
    expect(agents[0]).toMatch(/DugodugoLinkPreview/);
    // RULE-01 "크롤러 위장 금지": 브라우저·다른 서비스 봇인 척하지 않는다
    expect(agents[0]).not.toMatch(/googlebot|facebookexternalhit|twitterbot|kakaotalk-scrap|Chrome\/|Safari\/|Firefox\//i);
  });
});

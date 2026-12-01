/**
 * PREVIEW-01 / PREVIEW-03 / RULE-01 서버 로직의 경계값·방어선 (supabase/functions/_shared/open-metadata.ts).
 * 기대값: RULE-01(폐쇄형 요청 금지, 위장 금지), PREVIEW-03 "로그인 페이지 응답 시 블록", PRD 9장 "타임아웃 5초",
 * M4 완료 기준 "폐쇄형 미리보기 요청이 서버 로그에 0건".
 */
import {
  fetchOpenMetadata,
  guardedFetch,
  isLoginPage,
  type FetchLike,
} from '../../../../../../supabase/functions/_shared/open-metadata';

type Route = { status?: number; headers?: Record<string, string>; body?: string | Uint8Array<ArrayBuffer> };

function fakeFetch(routes: Record<string, Route>) {
  const requested: string[] = [];
  const fetch: FetchLike = async (url) => {
    requested.push(url);
    const r = routes[url];
    if (!r) throw new Error(`예상하지 못한 요청: ${url}`);
    return new Response(r.body ?? '', { status: r.status ?? 200, headers: r.headers ?? { 'content-type': 'text/html' } });
  };
  return { fetch, requested };
}

const html = (head: string) => `<!doctype html><html><head>${head}</head><body></body></html>`;
const EMPTY = { title: null, image_url: null, site_name: null };

describe('RULE-01 경계: 폐쇄형 도메인과 이름만 비슷한 개방형 사이트는 막지 않는다', () => {
  it.each([
    'https://www.netflix.com/title/1', // x.com으로 끝나지만 다른 사이트
    'https://www.dropbox.com/s/abc',
    'https://notinstagram.com/p/1',
    'https://mytiktok.com/v/1',
    'https://instagram.com.example.org/p/1', // 폐쇄형 이름을 앞에 붙인 다른 도메인
    'https://thet.co.kr/news/1',
  ])('%s → 요청한다', async (url) => {
    const { fetch, requested } = fakeFetch({ [url]: { body: html('<title>ok</title>') } });
    await expect(fetchOpenMetadata(url, { fetch })).resolves.toMatchObject({ title: 'ok' });
    expect(requested).toEqual([url]);
  });
});

describe('SSRF 경계값', () => {
  it.each(['http://172.31.255.255/', 'http://100.127.0.1/', 'http://0.0.0.0/', 'http://224.0.0.1/', 'http://10.255.255.255/'])(
    '%s → 차단',
    async (url) => {
      const { fetch, requested } = fakeFetch({});
      await expect(fetchOpenMetadata(url, { fetch })).resolves.toEqual({ skipped: true, reason: 'blocked' });
      expect(requested).toEqual([]);
    },
  );

  it.each([
    'http://172.32.0.1/',
    'http://172.15.255.255/',
    'http://100.128.0.1/',
    'http://8.8.8.8/',
    'http://example.com:80/',
    'https://example.com:443/',
  ])('%s → 공인 주소·기본 포트라 요청한다', async (url) => {
    const target = new URL(url).href;
    const { fetch, requested } = fakeFetch({ [target]: { body: html('<title>ok</title>') } });
    await expect(fetchOpenMetadata(url, { fetch })).resolves.toMatchObject({ title: 'ok' });
    expect(requested).toEqual([target]);
  });
});

describe('PREVIEW-01 기타 경계', () => {
  afterEach(() => jest.useRealTimers());

  it('5초는 리다이렉트를 포함한 전체 시간이다 (3초 + 3초 → timeout)', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
    const slow: FetchLike = (url, init) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => {
          resolve(
            url.endsWith('/1')
              ? new Response('', { status: 302, headers: { location: '/2' } })
              : new Response(html('<title>늦음</title>'), { headers: { 'content-type': 'text/html' } }),
          );
        }, 3_000);
        init.signal.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new Error('aborted'));
        });
      });
    const p = fetchOpenMetadata('https://example.com/1', { fetch: slow });
    await jest.advanceTimersByTimeAsync(6_000);
    await expect(p).resolves.toEqual({ ...EMPTY, failed: 'timeout' });
  });

  it('Content-Type이 없으면 HTML로 보고 읽는다', async () => {
    // 문자열 본문은 Response가 text/plain을 붙이므로 바이트로 보내 Content-Type이 정말 없게 한다
    const body = new TextEncoder().encode(html('<title>타입 없음</title>'));
    const { fetch } = fakeFetch({ 'https://example.com/n': { headers: {}, body } });
    await expect(fetchOpenMetadata('https://example.com/n', { fetch })).resolves.toMatchObject({ title: '타입 없음' });
  });
});

describe('PREVIEW-03 로그인 페이지 응답은 미리보기로 쓰지 않는다', () => {
  it('회원 전용 링크가 로그인 화면으로 넘어가면 빈 값 + failed:login (로그인 화면 제목·로고를 제안하지 않음)', async () => {
    const { fetch } = fakeFetch({
      'https://naver.me/cafe1': { status: 302, headers: { location: 'https://cafe.naver.com/moa/1' } },
      'https://cafe.naver.com/moa/1': { status: 302, headers: { location: 'https://nid.naver.com/nidlogin.login?url=x' } },
      'https://nid.naver.com/nidlogin.login?url=x': {
        body: html('<title>네이버 : 로그인</title><meta property="og:image" content="https://nid.naver.com/logo.png">'),
      },
    });
    await expect(fetchOpenMetadata('https://naver.me/cafe1', { fetch })).resolves.toEqual({ ...EMPTY, failed: 'login' });
  });

  it.each([
    ['https://nid.naver.com/nidlogin.login', true],
    ['https://accounts.google.com/v3/signin/identifier', true],
    ['https://accounts.kakao.com/login/', true],
    ['https://login.example.com/', true],
    ['https://shop.example.com/member/login.php', true],
    ['https://shop.example.com/signin', true],
    ['https://blog.example.com/posts/login-tips', false], // 글 주소에 login이 들어간 것은 로그인 화면이 아님
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', false],
    ['https://blog.naver.com/moa/223456789', false],
  ])('%s → 로그인 화면 %s', (url, expected) => {
    expect(isLoginPage(new URL(url))).toBe(expected);
  });
});

describe('나가는 요청 감시 (guardedFetch) — 마지막 방어선 + "폐쇄형 요청 0건" 로그 근거', () => {
  const init = () => ({ method: 'GET' as const, redirect: 'manual' as const, signal: new AbortController().signal, headers: {} });

  it('폐쇄형·내부 주소는 실제 네트워크 호출 없이 거부하고 blocked 로그를 남긴다', async () => {
    const { fetch, requested } = fakeFetch({});
    const log: { host: string; blocked: boolean }[] = [];
    const guarded = guardedFetch(fetch, (e) => log.push(e));
    await expect(guarded('https://www.instagram.com/reel/C9xR2mKp7Ab/', init())).rejects.toThrow(/blocked/);
    await expect(guarded('https://instagram.com./p/1', init())).rejects.toThrow(/blocked/);
    await expect(guarded('http://169.254.169.254/', init())).rejects.toThrow(/blocked/);
    expect(requested).toEqual([]);
    expect(log).toEqual([
      { host: 'www.instagram.com', blocked: true },
      { host: 'instagram.com', blocked: true },
      { host: '169.254.169.254', blocked: true },
    ]);
  });

  it('리다이렉트를 따라갈 때 실제로 요청한 모든 호스트가 로그에 남는다', async () => {
    const { fetch } = fakeFetch({
      'https://bit.ly/abc': { status: 301, headers: { location: 'https://blog.naver.com/moa/1' } },
      'https://blog.naver.com/moa/1': { body: html('<title>글</title>') },
    });
    const log: { host: string; blocked: boolean }[] = [];
    await fetchOpenMetadata('https://bit.ly/abc', { fetch: guardedFetch(fetch, (e) => log.push(e)) });
    expect(log).toEqual([
      { host: 'bit.ly', blocked: false },
      { host: 'blog.naver.com', blocked: false },
    ]);
  });

  it('개방형 → 폐쇄형 리다이렉트: 로그에 폐쇄형 호스트 요청이 없다', async () => {
    const { fetch } = fakeFetch({ 'https://bit.ly/x': { status: 301, headers: { location: 'https://x.com/moa/status/1' } } });
    const log: { host: string; blocked: boolean }[] = [];
    await expect(fetchOpenMetadata('https://bit.ly/x', { fetch: guardedFetch(fetch, (e) => log.push(e)) })).resolves.toEqual({
      skipped: true,
      reason: 'closed',
    });
    expect(log).toEqual([{ host: 'bit.ly', blocked: false }]);
  });
});

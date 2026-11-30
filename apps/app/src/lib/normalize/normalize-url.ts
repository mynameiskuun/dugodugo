import { canonicalHost, detectPlatform, hostMatches } from './platform';

/** 공통 제거 파라미터 (PRD 7.3 "공통" 행). utm_ 은 접두사 일치 */
const TRACKING_PARAMS = new Set(['fbclid', 'gclid', 'igsh', 'si', 's', 'ref']);

function isTrackingParam(name: string): boolean {
  return name.startsWith('utm_') || TRACKING_PARAMS.has(name);
}

function keepOnly(u: URL, names: string[]): void {
  const kept: [string, string][] = [];
  for (const name of names) {
    const v = u.searchParams.get(name);
    if (v !== null) kept.push([name, v]);
  }
  u.search = kept.length ? `?${new URLSearchParams(kept).toString()}` : '';
}

function withTrailingSlash(path: string): string {
  return path.endsWith('/') ? path : `${path}/`;
}

/** NORM-02: 플랫폼별 정규화. URL이 아니면 공백만 정리해 돌려준다(저장은 막지 않는다). */
export function normalizeUrl(raw: string): string {
  const input = raw.trim();
  let u: URL;
  try {
    u = new URL(input);
  } catch {
    return input;
  }

  u.hash = '';
  u.hostname = canonicalHost(u.hostname); // URL 파서가 이미 소문자화. 끝의 점만 제거
  const host = u.hostname;
  const { platform } = detectPlatform(u.toString());

  switch (platform) {
    case 'instagram':
      u.hostname = 'www.instagram.com';
      u.search = '';
      u.pathname = withTrailingSlash(u.pathname);
      break;

    case 'tiktok':
      // 단축 링크(vm/vt)는 해제 전이라 호스트를 유지한다 (NORM-03)
      if (host === 'tiktok.com' || host === 'm.tiktok.com') u.hostname = 'www.tiktok.com';
      u.search = '';
      break;

    case 'youtube':
      normalizeYoutube(u, host);
      break;

    case 'x':
      if (!hostMatches(host, 't.co')) u.hostname = 'x.com';
      u.search = '';
      break;

    case 'threads':
      u.hostname = 'www.threads.com';
      u.search = '';
      break;

    case 'naver_blog':
      if (host === 'm.blog.naver.com') u.hostname = 'blog.naver.com';
      removeTracking(u);
      break;

    default:
      removeTracking(u);
  }

  return u.toString();
}

function normalizeYoutube(u: URL, host: string): void {
  if (hostMatches(host, 'youtu.be')) {
    const id = u.pathname.split('/').filter(Boolean)[0];
    if (id) {
      const t = u.searchParams.get('t');
      u.hostname = 'www.youtube.com';
      u.pathname = '/watch';
      u.search = '';
      u.searchParams.set('v', id);
      if (t !== null) u.searchParams.set('t', t);
      return;
    }
  }
  u.hostname = 'www.youtube.com';
  if (u.pathname === '/watch') keepOnly(u, ['v', 't']);
  else if (u.pathname.startsWith('/shorts/')) u.search = '';
  else keepOnly(u, ['t']);
}

function removeTracking(u: URL): void {
  const kept = [...u.searchParams].filter(([name]) => !isTrackingParam(name));
  u.search = kept.length ? `?${new URLSearchParams(kept).toString()}` : '';
}

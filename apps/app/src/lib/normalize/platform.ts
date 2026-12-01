/**
 * NORM-04 플랫폼 판별 (PRD 4장 플랫폼 분류표).
 * 폐쇄형 판별은 RULE-01(서버가 폐쇄형 SNS에 요청하지 않음)의 근거가 되므로, 애매하면 폐쇄형 쪽으로 판별한다.
 */

export const CLOSED_PLATFORMS = ['instagram', 'threads', 'facebook', 'tiktok', 'x', 'linkedin'] as const;
export const OPEN_PLATFORMS = ['youtube', 'naver_blog', 'tistory', 'brunch', 'coupang', 'musinsa', 'web'] as const;

export type ClosedPlatform = (typeof CLOSED_PLATFORMS)[number];
export type Platform = ClosedPlatform | (typeof OPEN_PLATFORMS)[number];

/**
 * 플랫폼별 도메인. 호스트가 도메인과 같거나 `.도메인`으로 끝나면 일치.
 * 폐쇄형 도메인은 서버 `supabase/functions/_shared/open-metadata.ts`의 CLOSED_DOMAINS와 같아야 한다(RULE-01, 테스트로 검사).
 */
export const DOMAINS: readonly [Platform, readonly string[]][] = [
  ['instagram', ['instagram.com', 'instagr.am']],
  ['threads', ['threads.net', 'threads.com']],
  ['facebook', ['facebook.com', 'fb.com', 'fb.watch', 'fb.me']],
  ['tiktok', ['tiktok.com']],
  ['x', ['x.com', 'twitter.com', 't.co']],
  ['linkedin', ['linkedin.com', 'lnkd.in']],
  ['youtube', ['youtube.com', 'youtu.be', 'youtube-nocookie.com']],
  ['naver_blog', ['blog.naver.com']],
  ['tistory', ['tistory.com']],
  ['brunch', ['brunch.co.kr']],
  ['coupang', ['coupang.com']],
  ['musinsa', ['musinsa.com']],
];

/** URL 파서가 소문자화한 호스트에서 끝의 점(FQDN 표기)을 뗀다 — `instagram.com.`도 instagram으로 판별 (RULE-01) */
export function canonicalHost(hostname: string): string {
  return hostname.replace(/\.+$/, '');
}

export function parseHost(url: string): string | null {
  try {
    return canonicalHost(new URL(url.trim()).hostname);
  } catch {
    return null;
  }
}

export function hostMatches(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

export function isClosedPlatform(platform: Platform): platform is ClosedPlatform {
  return (CLOSED_PLATFORMS as readonly string[]).includes(platform);
}

export function detectPlatform(url: string): { platform: Platform; isClosed: boolean } {
  const host = parseHost(url);
  if (host) {
    for (const [platform, domains] of DOMAINS) {
      if (domains.some((d) => hostMatches(host, d))) return { platform, isClosed: isClosedPlatform(platform) };
    }
  }
  return { platform: 'web', isClosed: false };
}

/**
 * NORM-03 단축 링크 해제 방식 (web-mvp.md NORM-03).
 * - `none`: 단축 링크가 아니거나, youtu.be처럼 네트워크 없이 정규화할 수 있음
 * - `server`: 개방형 단축 링크 — 서버 요청 허용 대상 (허용 목록 방식)
 * - `device`: 폐쇄형 단축 링크 — 서버 요청 금지(RULE-01)
 *
 * **결정(2026-12-01, web-mvp W-1): 단축 링크는 플랫폼과 무관하게 해제하지 않고 받은 주소 그대로 저장한다.**
 * 같은 게시물인지는 사용자가 썸네일을 보고 판단한다. 개방형 단축 링크도 미리보기 조회 때만 서버가 리다이렉트를 따라간다.
 */
export type ShortLinkResolution = 'none' | 'server' | 'device';

const CLOSED_SHORT_HOSTS = ['vm.tiktok.com', 'vt.tiktok.com', 't.co', 'lnkd.in', 'fb.me'];
/** 서버 해제를 허용하는 개방형 단축 링크. 목록에 없는 단축 링크는 해제하지 않는다 */
const OPEN_SHORT_HOSTS = ['naver.me', 'link.coupang.com', 'bit.ly', 'han.gl', 'me2.do'];

export function shortLinkResolution(url: string): ShortLinkResolution {
  const host = parseHost(url);
  if (!host) return 'none';
  if (CLOSED_SHORT_HOSTS.some((d) => hostMatches(host, d))) return 'device';
  if (OPEN_SHORT_HOSTS.some((d) => hostMatches(host, d))) return 'server';
  return 'none';
}

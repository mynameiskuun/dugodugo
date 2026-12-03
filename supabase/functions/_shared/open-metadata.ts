/**
 * PREVIEW-01 개방형 링크의 og 메타데이터 조회 — Edge Function `fetch_open_metadata`의 핵심 로직.
 *
 * - RULE-01: 폐쇄형 SNS 도메인에는 요청하지 않는다. 리다이렉트는 직접 한 단계씩 따라가며 **매 단계** 다시 검사한다
 *   (개방형 링크가 폐쇄형으로 넘겨도 그 페이지는 요청하지 않는다).
 * - RULE-02: oEmbed는 쓰지 않는다. og 태그(없으면 <title>)만 읽는다.
 * - SSRF 방지: http(s)·기본 포트·공인 주소만. 5초 안에, 응답 앞부분만 읽는다(`</head>`가 나오면 멈춤, 최대 2MB —
 *   YouTube는 og 태그가 약 0.9MB 지점에 있다).
 *
 * Deno(Edge Function)와 Jest(앱 테스트) 양쪽에서 쓰도록 웹 표준 API만 쓰고 네트워크(fetch)는 주입받는다.
 * 이 파일은 다른 파일을 import하지 않는다 (Deno는 `.ts` 확장자 import, 앱 TS 설정은 확장자 없는 import라 서로 맞지 않음).
 */

/**
 * 폐쇄형 SNS 도메인 (PRD 4장 플랫폼 분류표). 앱 `apps/app/src/lib/normalize/platform.ts`의 폐쇄형 도메인과 같아야 한다
 * — 앱 테스트 `open-metadata.test.ts`가 두 목록이 같은지 검사한다.
 */
export const CLOSED_DOMAINS: readonly string[] = [
  'instagram.com',
  'instagr.am',
  'threads.net',
  'threads.com',
  'facebook.com',
  'fb.com',
  'fb.watch',
  'fb.me',
  'tiktok.com',
  'x.com',
  'twitter.com',
  't.co',
  'linkedin.com',
  'lnkd.in',
];

export type OpenMetadata = { title: string | null; image_url: string | null; site_name: string | null };
export type SkipReason = 'closed' | 'blocked' | 'invalid';
/** login: 최종 페이지가 로그인 화면 (PREVIEW-03 "로그인 페이지 응답") — 로그인 화면 제목·로고를 제안·썸네일로 쓰지 않는다 */
export type FailReason = 'timeout' | 'network' | 'http' | 'not_html' | 'redirects' | 'login';
export type MetadataResult = { skipped: true; reason: SkipReason } | (OpenMetadata & { failed?: FailReason });

type FetchInit = { method: 'GET'; redirect: 'manual'; signal: AbortSignal; headers: Record<string, string> };
export type FetchLike = (url: string, init: FetchInit) => Promise<Response>;

export type FetchOptions = {
  fetch: FetchLike;
  /** 전체(리다이렉트·본문 읽기 포함) 제한 시간. PRD 9장: 5초 */
  timeoutMs?: number;
  /** 이만큼만 읽는다. `</head>`가 먼저 나오면 거기서 멈춘다 */
  maxBytes?: number;
  maxRedirects?: number;
  /** 네트워크·읽기 실패의 원인 (운영 로그용) */
  onError?: (stage: 'fetch' | 'read', error: unknown) => void;
};

export const USER_AGENT = 'Mozilla/5.0 (compatible; DugodugoLinkPreview/1.0)';
const TITLE_MAX = 300;
const URL_MAX = 2048;

const hostMatches = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);
const canonicalHost = (hostname: string) => hostname.toLowerCase().replace(/\.+$/, '');

export function isClosedHost(hostname: string): boolean {
  const host = canonicalHost(hostname);
  return CLOSED_DOMAINS.some((d) => hostMatches(host, d));
}

function isPrivateIPv4(host: string): boolean | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return null;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) || // CGNAT
    (a === 169 && b === 254) || // 링크 로컬·클라우드 메타데이터
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    a >= 224 // 멀티캐스트·예약
  );
}

/** 서버가 요청해서는 안 되는 주소면 이유를 돌려준다 (SSRF 방지). DNS 이름이 사설 IP로 풀리는 경우는 막지 못한다 */
export function blockedReason(url: URL): 'scheme' | 'port' | 'credentials' | 'private' | null {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return 'scheme';
  if (url.port && url.port !== '80' && url.port !== '443') return 'port';
  if (url.username || url.password) return 'credentials';
  const host = canonicalHost(url.hostname);
  if (host.startsWith('[')) return 'private'; // IPv6 리터럴은 모두 막는다
  const v4 = isPrivateIPv4(host);
  if (v4 !== null) return v4 ? 'private' : null;
  if (!host.includes('.')) return 'private'; // localhost 등 단일 이름
  if (['.localhost', '.local', '.internal', '.lan', '.home.arpa'].some((s) => host.endsWith(s))) return 'private';
  return null;
}

// ─── 로그인 페이지 판별 (PREVIEW-03) ─────────────────────────

const LOGIN_HOSTS = ['nid.naver.com', 'accounts.google.com', 'accounts.kakao.com', 'logins.daum.net', 'login.coupang.com'];
const LOGIN_HOST_PREFIXES = ['login.', 'logins.', 'signin.', 'accounts.', 'auth.', 'sso.'];
const LOGIN_PATH = /(^|\/)(log-?in|sign-?in|nidlogin[^/]*|auth\/login|member\/login)(\/|\.|$)/i;

/** 개방형 링크가 회원 전용이라 로그인 화면으로 넘어간 경우 (예: 회원 전용 카페 → 네이버 로그인) */
export function isLoginPage(url: URL): boolean {
  const host = canonicalHost(url.hostname);
  if (LOGIN_HOSTS.some((d) => hostMatches(host, d))) return true;
  if (LOGIN_HOST_PREFIXES.some((p) => host.startsWith(p))) return true;
  return LOGIN_PATH.test(url.pathname);
}

// ─── 나가는 요청 감시 (마지막 방어선 + 로그) ──────────────────

export class BlockedRequestError extends Error {}

/**
 * 실제로 나가는 요청마다 호스트를 기록하고, 폐쇄형·내부 주소면 요청하지 않고 예외를 던진다.
 * fetchOpenMetadata가 먼저 검사하므로 정상이라면 막히는 일이 없다 — 버그가 생겨도 폐쇄형 요청이 나가지 않게 하는 마지막 방어선이자,
 * M4 완료 기준("폐쇄형 요청 0건")을 서버 로그로 확인하는 근거(요청한 모든 호스트가 남는다).
 */
export function guardedFetch(fetch: FetchLike, log: (entry: { host: string; blocked: boolean }) => void): FetchLike {
  return (url, init) => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return Promise.reject(new BlockedRequestError('invalid url'));
    }
    const host = canonicalHost(parsed.hostname);
    if (isClosedHost(host) || blockedReason(parsed)) {
      log({ host, blocked: true });
      return Promise.reject(new BlockedRequestError(`blocked request to ${host}`));
    }
    log({ host, blocked: false });
    return fetch(url, init);
  };
}

// ─── HTML 해석 ────────────────────────────────────────────────

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (all, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith('#x')) return safeCodePoint(parseInt(lower.slice(2), 16)) ?? all;
    if (lower.startsWith('#')) return safeCodePoint(parseInt(lower.slice(1), 10)) ?? all;
    return ENTITIES[lower] ?? all;
  });
}

function safeCodePoint(n: number): string | null {
  return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : null;
}

function cleanText(raw: string | undefined): string | null {
  if (!raw) return null;
  const text = decodeEntities(raw).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  const chars = Array.from(text);
  return chars.length > TITLE_MAX ? chars.slice(0, TITLE_MAX).join('') : text;
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  for (let m = re.exec(tag); m; m = re.exec(tag)) out[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? '';
  return out;
}

function absoluteImage(raw: string | undefined, base: string): string | null {
  if (!raw) return null;
  try {
    const url = new URL(decodeEntities(raw.trim()), base);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const href = url.href;
    return href.length <= URL_MAX ? href : null;
  } catch {
    return null;
  }
}

/** og:title·og:image·og:site_name. og:title이 없으면 <title>. 상대 경로 이미지는 최종 페이지 주소 기준으로 바꾼다 */
export function parseOpenGraph(html: string, pageUrl: string): OpenMetadata {
  const og: Record<string, string> = {};
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const a = attributes(tag);
    const key = (a.property ?? a.name ?? '').toLowerCase();
    if (!key.startsWith('og:') || a.content == null) continue;
    if (!(key in og)) og[key] = a.content; // 처음 나온 값
  }
  const titleTag = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  return {
    title: cleanText(og['og:title']) ?? cleanText(titleTag),
    image_url: absoluteImage(og['og:image'] ?? og['og:image:url'] ?? og['og:image:secure_url'], pageUrl),
    site_name: cleanText(og['og:site_name']),
  };
}

/** 응답 바이트 → 문자열. charset은 Content-Type → <meta charset> 순, 모르면 UTF-8 (EUC-KR 사이트 대응) */
export function decodeHtml(bytes: Uint8Array, contentType: string | null): string {
  const fromHeader = /charset=["']?([\w-]+)/i.exec(contentType ?? '')?.[1];
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 4096));
  const fromMeta = /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1];
  for (const label of [fromHeader, fromMeta, 'utf-8']) {
    if (!label) continue;
    try {
      return new TextDecoder(label).decode(bytes);
    } catch {
      // 모르는 charset → 다음 후보
    }
  }
  return new TextDecoder().decode(bytes);
}

// ─── 조회 ────────────────────────────────────────────────────

const EMPTY: OpenMetadata = { title: null, image_url: null, site_name: null };
const fail = (failed: FailReason): MetadataResult => ({ ...EMPTY, failed });

class Timeout extends Error {}

async function readLimited(res: Response, maxBytes: number, signal: AbortSignal): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array();
  const reader = res.body.getReader();
  const aborted = new Promise<never>((_, reject) => {
    if (signal.aborted) reject(new Timeout());
    signal.addEventListener('abort', () => reject(new Timeout()), { once: true });
  });
  const chunks: Uint8Array[] = [];
  let total = 0;
  let tail = ''; // 청크 경계에 걸친 `</head>`도 찾도록 앞 청크 끝 몇 글자를 남긴다
  const latin1 = new TextDecoder('latin1');
  try {
    while (total < maxBytes) {
      const { done, value } = await Promise.race([reader.read(), aborted]);
      if (done || !value) break;
      chunks.push(value);
      total += value.byteLength;
      const text = tail + latin1.decode(value);
      if (/<\/head\s*>/i.test(text)) break; // og·title은 <head> 안에 있다
      tail = text.slice(-16);
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  const out = new Uint8Array(Math.min(total, maxBytes));
  let offset = 0;
  for (const c of chunks) {
    const part = c.subarray(0, out.length - offset);
    out.set(part, offset);
    offset += part.length;
    if (offset >= out.length) break;
  }
  return out;
}

/**
 * 개방형 링크의 og 메타데이터. 폐쇄형·차단 주소면 **요청 없이** skipped.
 * 실패해도 throw하지 않고 빈 값 + failed 사유를 돌려준다 (PRD 10장: 미리보기 실패가 저장을 막지 않는다).
 */
export async function fetchOpenMetadata(input: string, options: FetchOptions): Promise<MetadataResult> {
  const { fetch, timeoutMs = 5_000, maxBytes = 2 * 1024 * 1024, maxRedirects = 5, onError } = options;

  let current: URL;
  try {
    current = new URL(input.trim());
  } catch {
    return { skipped: true, reason: 'invalid' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    for (let hop = 0; ; hop++) {
      if (isClosedHost(current.hostname)) return { skipped: true, reason: 'closed' };
      if (blockedReason(current)) return { skipped: true, reason: 'blocked' };

      let res: Response;
      try {
        res = await fetch(current.href, {
          method: 'GET',
          redirect: 'manual',
          signal: controller.signal,
          headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml', 'accept-language': 'ko,en;q=0.8' },
        });
      } catch (e) {
        if (!controller.signal.aborted) onError?.('fetch', e);
        return fail(controller.signal.aborted ? 'timeout' : 'network');
      }

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        res.body?.cancel().catch(() => {});
        if (!location) return fail('http');
        if (hop >= maxRedirects) return fail('redirects');
        try {
          current = new URL(location, current);
        } catch {
          return fail('http');
        }
        continue; // 다음 단계도 폐쇄형·차단 검사부터
      }

      if (!res.ok) {
        res.body?.cancel().catch(() => {});
        return fail('http');
      }
      const contentType = res.headers.get('content-type');
      if (contentType && !/html/i.test(contentType)) {
        res.body?.cancel().catch(() => {});
        return fail('not_html');
      }

      if (isLoginPage(current)) {
        res.body?.cancel().catch(() => {});
        return fail('login');
      }

      try {
        const bytes = await readLimited(res, maxBytes, controller.signal);
        return parseOpenGraph(decodeHtml(bytes, contentType), current.href);
      } catch (e) {
        if (e instanceof Timeout || controller.signal.aborted) return fail('timeout');
        onError?.('read', e);
        return fail('network');
      }
    }
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 공유 수신 내용 해석 (SHARE-02 웹 대체: PWA Web Share Target GET /share?title&text&url).
 * 순수 함수. URL 추출·정규화는 NORM-01~04(`analyzeUrl`)를 그대로 쓴다.
 */
import { MEMO_MAX } from '@/features/items/item-rules';
import { analyzeUrl, extractUrl, type AnalyzedShare } from '@/lib/normalize';

/** expo-router 검색 파라미터는 같은 키가 여러 번 오면 배열이 된다 */
type Param = string | string[] | undefined;
export type ShareParams = { title?: Param; text?: Param; url?: Param };

export type ShareIntake =
  /** 받은 내용이 없다 */
  | { kind: 'empty' }
  /** 링크가 있다 → 링크 아이템. memo는 URL을 뺀 나머지 문구(NORM-01 "메모 초깃값") */
  | { kind: 'link'; link: AnalyzedShare & { url: string }; memo: string | null }
  /** URL 없는 텍스트 → 링크 없는 아이템, 공유 텍스트를 메모 초깃값으로 (PRD 12장 엣지 케이스) */
  | { kind: 'text'; memo: string };

const first = (p: Param): string => (Array.isArray(p) ? (p[0] ?? '') : (p ?? '')).trim();
const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

/** 메모 최대 길이(코드포인트 기준, 서버 char_length와 같음)로 자른다 */
function clampMemo(s: string): string | null {
  const chars = [...s];
  const out = (chars.length > MEMO_MAX ? chars.slice(0, MEMO_MAX).join('') : s).trim();
  return out === '' ? null : out;
}

/**
 * 링크는 url 파라미터 → text → title 순으로 첫 URL을 쓴다 (앱마다 URL을 넣는 칸이 다르다).
 * 메모 초깃값은 title·text에서 그 URL을 뺀 나머지 문구.
 */
export function parseShare(params: ShareParams): ShareIntake {
  const title = first(params.title);
  const text = first(params.text);
  const url = first(params.url);

  const raw = extractUrl(url).url ?? extractUrl(text).url ?? extractUrl(title).url;
  // URL을 뺀 뒤 같은 문구가 title·text에 함께 남는 앱이 있어 한 번만 쓴다
  const withoutUrl = (p: string) => collapse(raw ? p.split(raw).join(' ').replace(/\(\s*\)/g, ' ') : p);
  const parts = [...new Set([title, text, raw ? '' : url].map(withoutUrl).filter(Boolean))];
  const memo = clampMemo(parts.join(' '));

  if (!raw) return memo ? { kind: 'text', memo } : { kind: 'empty' };

  const link = analyzeUrl(raw) as AnalyzedShare & { url: string };
  return { kind: 'link', link, memo };
}

/** 로그아웃 상태에서 받은 공유를 로그인 뒤까지 보관할 때 쓰는 직렬화 (AUTH-03 웹 대응) */
export function shareParamsToStash(params: ShareParams): { title: string; text: string; url: string } {
  return { title: first(params.title), text: first(params.text), url: first(params.url) };
}

export function hasShareParams(params: ShareParams): boolean {
  return !!(first(params.title) || first(params.text) || first(params.url));
}

/**
 * URL 정규화 (PRD 7.3 NORM-01~04). 순수 함수만 둔다.
 * 네트워크가 필요한 단축 링크 해제(NORM-03)는 여기서 "어디서 해제할지"만 판별하고,
 * 실제 해제는 개방형 = Edge Function, 폐쇄형 = 네이티브 기기(웹은 해제하지 않음)에서 한다.
 */
import { extractUrl } from './extract-url';
import { normalizeUrl } from './normalize-url';
import { detectPlatform, shortLinkResolution, type Platform, type ShortLinkResolution } from './platform';

export { extractUrl } from './extract-url';
export { normalizeUrl } from './normalize-url';
export {
  CLOSED_PLATFORMS,
  OPEN_PLATFORMS,
  detectPlatform,
  isClosedPlatform,
  shortLinkResolution,
  type ClosedPlatform,
  type Platform,
  type ShortLinkResolution,
} from './platform';

export type AnalyzedShare = {
  /** 정규화 URL → items.url */
  url: string | null;
  /** 공유받은 원문 URL → items.url_raw */
  urlRaw: string | null;
  platform: Platform | null;
  isClosed: boolean;
  shortLink: ShortLinkResolution;
  /** URL을 뺀 나머지 문구 → 메모 초깃값 제안 */
  memoSuggestion: string;
};

/** NORM-01~04를 순서대로 적용한다 (PRD 10장 파이프라인 1·3단계, 단축 링크 해제 전). */
export function analyzeUrl(sharedText: string): AnalyzedShare {
  const { url: raw, rest } = extractUrl(sharedText);
  if (!raw) {
    return { url: null, urlRaw: null, platform: null, isClosed: false, shortLink: 'none', memoSuggestion: rest };
  }
  const url = normalizeUrl(raw);
  const { platform, isClosed } = detectPlatform(url);
  return { url, urlRaw: raw, platform, isClosed, shortLink: shortLinkResolution(url), memoSuggestion: rest };
}

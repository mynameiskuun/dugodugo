/**
 * URL 정규화 (PRD 7.3 NORM-01~04). M1에서 구현한다.
 * 이 모듈은 순수 함수만 둔다 — 네트워크가 필요한 단축 링크 해제(NORM-03)는 기기 네이티브 계층에서 처리.
 */

const URL_PATTERN = /https?:\/\/[^\s<>"']+/i;

/** NORM-01: 공유 텍스트에서 첫 번째 http(s) URL을 추출하고, 나머지 문구는 메모 초깃값으로 돌려준다. */
export function extractUrl(text: string): { url: string | null; rest: string } {
  const match = text.match(URL_PATTERN);
  if (!match) return { url: null, rest: text.trim() };
  const rest = (text.slice(0, match.index) + text.slice(match.index! + match[0].length))
    .replace(/\s+/g, ' ')
    .trim();
  return { url: match[0], rest };
}

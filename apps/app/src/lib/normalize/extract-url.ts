const URL_PATTERN = /https?:\/\/[^\s<>"']+/i;
const TRAILING_PUNCTUATION = /[.,!?;:…]+$/;

/** URL 끝에 붙은 문장부호와 짝이 맞지 않는 닫는 괄호를 떼어 낸다. */
function trimTrailing(url: string): string {
  let out = url;
  for (;;) {
    const before = out;
    out = out.replace(TRAILING_PUNCTUATION, '');
    if (out.endsWith(')') && count(out, '(') < count(out, ')')) out = out.slice(0, -1);
    if (out === before) return out;
  }
}

function count(s: string, ch: string): number {
  return s.split(ch).length - 1;
}

/** NORM-01: 공유 텍스트에서 첫 번째 http(s) URL을 추출하고, 나머지 문구는 메모 초깃값으로 돌려준다. */
export function extractUrl(text: string): { url: string | null; rest: string } {
  const match = URL_PATTERN.exec(text);
  if (!match) return { url: null, rest: collapse(text) };
  const url = trimTrailing(match[0]);
  const start = match.index;
  const rest = text.slice(0, start) + text.slice(start + url.length);
  return { url, rest: collapse(stripWrapper(rest, start)) };
}

/** "(https://…)" 처럼 URL을 감싼 괄호가 남으면 함께 지운다. */
function stripWrapper(rest: string, start: number): string {
  if (rest[start - 1] === '(' && rest[start] === ')') return rest.slice(0, start - 1) + rest.slice(start + 1);
  return rest;
}

function collapse(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

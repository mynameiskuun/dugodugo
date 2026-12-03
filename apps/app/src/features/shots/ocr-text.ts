/** SHOT-04 OCR 결과 정리 (순수 함수) — 줄 단위 공백 정리, 빈 줄 제거, 길이 제한. 빈 결과는 null */
export const OCR_TEXT_MAX = 5000;

export function normalizeOcrText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (!lines.length) return null;
  const text = lines.join('\n');
  const chars = Array.from(text);
  return chars.length > OCR_TEXT_MAX ? chars.slice(0, OCR_TEXT_MAX).join('') : text;
}

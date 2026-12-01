/**
 * PREVIEW-01 개방형 og 메타데이터 — 앱 쪽 규칙 (순수 함수).
 * 서버 Edge Function `fetch_open_metadata`(supabase/functions)를 부르기 전 판단과, 응답을 아이템에 반영할 값으로 바꾸는 일.
 */
import { charLength, TITLE_MAX } from '@/features/items/item-rules';
import type { Item, MetaPatch } from '@/features/items/types';
import { detectPlatform } from '@/lib/normalize';

type Target = Pick<Item, 'id' | 'url' | 'is_closed' | 'og_image_url' | 'og_title_suggestion'>;

/**
 * 서버 조회 대상인지: 링크가 있고, 개방형이며(저장값 + 주소 재판별 둘 다), 아직 og 값이 없다.
 * 폐쇄형은 서버가 요청하지 않으므로(RULE-01) 앱도 부르지 않는다 — 서버 쪽 검사와 이중 방어.
 */
export function needsOpenMetadata(item: Target): boolean {
  if (!item.url || item.is_closed) return false;
  if (detectPlatform(item.url).isClosed) return false;
  return item.og_image_url == null && item.og_title_suggestion == null;
}

const isHttpUrl = (v: unknown): v is string => typeof v === 'string' && /^https?:\/\//i.test(v) && v.length <= 2048;
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

/**
 * Edge Function 응답 → 아이템에 저장할 값. 저장할 것이 없으면(폐쇄형 skipped, 실패, 빈 값) null.
 * 응답 모양이 이상하면 버린다.
 */
export function metaPatchFrom(response: unknown): MetaPatch | null {
  if (!response || typeof response !== 'object') return null;
  const r = response as Record<string, unknown>;
  if (r.skipped === true) return null;
  const patch: MetaPatch = {};
  const title = text(r.title);
  if (title) patch.og_title_suggestion = title;
  if (isHttpUrl(r.image_url)) patch.og_image_url = r.image_url;
  return Object.keys(patch).length ? patch : null;
}

/**
 * S-INPUT 제목 칸 초깃값 (PRD 4장: 개방형 제목은 입력 칸의 초깃값으로만 쓴다). 제목 최대 60자에 맞춰 자른다.
 * 사용자가 [완료]를 눌러야 아이템 제목이 된다.
 */
export function titleSuggestion(og: string | null | undefined): string | null {
  const t = og?.replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return charLength(t) > TITLE_MAX ? Array.from(t).slice(0, TITLE_MAX).join('').trimEnd() : t;
}

// ─── 같은 아이템을 반복 조회하지 않게 (기기 기록) ───────────────

/** 아이템 id → 다시 물어도 되는 시각(ISO) */
export type Attempts = Record<string, string>;
/** 서버가 답한 아이템(og 없음·차단·폐쇄형 등)은 이 기간 동안 다시 묻지 않는다 */
export const RETRY_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
/** 서버가 상대 사이트에 닿지 못한 일시 실패(timeout·network)는 짧게 기다렸다 다시 묻는다 */
export const RETRY_TRANSIENT_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS_KEPT = 500;

/** 응답에 따라 다음 조회까지 기다릴 시간 */
export function retryDelayFor(response: unknown): number {
  const failed = response && typeof response === 'object' ? (response as Record<string, unknown>).failed : undefined;
  return failed === 'timeout' || failed === 'network' ? RETRY_TRANSIENT_MS : RETRY_AFTER_MS;
}

export function parseAttempts(raw: string | null): Attempts {
  if (!raw) return {};
  try {
    const v: unknown = JSON.parse(raw);
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, t]) => typeof t === 'string')) as Attempts;
  } catch {
    return {};
  }
}

export function attemptedRecently(attempts: Attempts, id: string, now: Date): boolean {
  const next = Date.parse(attempts[id] ?? '');
  return Number.isFinite(next) && now.getTime() < next;
}

/** 기록 추가(delayMs 뒤에 다시 물어도 됨). 기한이 지난 기록과 넘치는 기록은 지운다 */
export function recordAttempt(attempts: Attempts, id: string, now: Date, delayMs = RETRY_AFTER_MS): Attempts {
  const fresh = Object.entries({ ...attempts, [id]: new Date(now.getTime() + delayMs).toISOString() })
    .filter(([, next]) => Date.parse(next) > now.getTime())
    .sort(([, a], [, b]) => (a < b ? 1 : -1))
    .slice(0, MAX_ATTEMPTS_KEPT);
  return Object.fromEntries(fresh);
}

/** 이번에 조회할 아이템 (목록 순서 = 최근 저장순, 한 번에 limit개, 기다리는 중인 것은 뺀다) */
export function pickMetadataTargets<T extends Target>(items: readonly T[], attempts: Attempts, now: Date, limit = 5): T[] {
  return items.filter((i) => needsOpenMetadata(i) && !attemptedRecently(attempts, i.id, now)).slice(0, limit);
}

/** AUTH-02 프로필 규칙. 서버 check 제약(8장 profiles)과 같은 기준을 쓴다. */

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 12;

export const AVATAR_COLORS = ['#208AEF', '#E5484D', '#30A46C', '#F76B15', '#8E4EC6', '#D6409F', '#0D9488', '#B8860B'] as const;
export type AvatarColor = (typeof AVATAR_COLORS)[number];

/** Postgres char_length와 같은 기준(코드포인트 수)으로 센다 */
function charLength(s: string): number {
  return [...s].length;
}

export type DisplayNameResult = { ok: true; value: string } | { ok: false; reason: 'too_short' | 'too_long' };

export function validateDisplayName(raw: string): DisplayNameResult {
  const value = raw.trim();
  const len = charLength(value);
  if (len < DISPLAY_NAME_MIN) return { ok: false, reason: 'too_short' };
  if (len > DISPLAY_NAME_MAX) return { ok: false, reason: 'too_long' };
  return { ok: true, value };
}

export function isAvatarColor(c: string): c is AvatarColor {
  return (AVATAR_COLORS as readonly string[]).includes(c);
}

/** 사용자 ID로 기본 아바타 색을 고른다 (같은 사용자는 항상 같은 색) */
export function defaultAvatarColor(userId: string): AvatarColor {
  let h = 0;
  for (const ch of userId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length];
}

export const DISPLAY_NAME_ERROR: Record<'too_short' | 'too_long', string> = {
  too_short: `표시 이름은 ${DISPLAY_NAME_MIN}자 이상 입력해 주세요`,
  too_long: `표시 이름은 ${DISPLAY_NAME_MAX}자까지 입력할 수 있어요`,
};

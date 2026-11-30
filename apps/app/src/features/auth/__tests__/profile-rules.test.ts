import { AVATAR_COLORS, defaultAvatarColor, isAvatarColor, validateDisplayName } from '../profile-rules';

// 기대값 출처: PRD AUTH-02 "표시 이름(2~12자)", 8장 profiles.display_name check (char_length 2~12)
describe('AUTH-02 validateDisplayName', () => {
  it.each([
    ['2자 (하한)', '지수', '지수'],
    ['12자 (상한)', '가'.repeat(12), '가'.repeat(12)],
    ['영문', 'Jisoo', 'Jisoo'],
    ['앞뒤 공백은 제거하고 판단', '  지수  ', '지수'],
  ])('허용: %s', (_name, input, value) => {
    expect(validateDisplayName(input)).toEqual({ ok: true, value });
  });

  it.each([
    ['빈 문자열', ''],
    ['공백만', '     '],
    ['1자', '가'],
    ['공백 제거 후 1자', '  가  '],
  ])('너무 짧음: %s', (_name, input) => {
    expect(validateDisplayName(input)).toEqual({ ok: false, reason: 'too_short' });
  });

  it('13자는 너무 김', () => {
    expect(validateDisplayName('가'.repeat(13))).toEqual({ ok: false, reason: 'too_long' });
  });

  it('이모지는 Postgres char_length처럼 코드포인트 1개로 센다 (서버에서 거부되지 않도록)', () => {
    // '😀'는 JS length 2, char_length 1 → 12개는 서버 기준 12자이므로 허용돼야 한다
    expect(validateDisplayName('😀'.repeat(12))).toEqual({ ok: true, value: '😀'.repeat(12) });
    expect(validateDisplayName('😀'.repeat(13))).toEqual({ ok: false, reason: 'too_long' });
  });
});

describe('AUTH-02 아바타 색', () => {
  it('팔레트의 모든 색이 서버 check(#RRGGBB) 형식을 만족한다', () => {
    for (const c of AVATAR_COLORS) expect(c).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });

  it('팔레트 밖의 값은 거부', () => {
    expect(isAvatarColor('#123456')).toBe(false);
    expect(isAvatarColor('blue')).toBe(false);
    expect(isAvatarColor(AVATAR_COLORS[0])).toBe(true);
  });

  it('기본 색은 팔레트 안의 값이다 (빈 ID 포함)', () => {
    expect(isAvatarColor(defaultAvatarColor('aaaaaaaa-0000-0000-0000-000000000001'))).toBe(true);
    expect(isAvatarColor(defaultAvatarColor(''))).toBe(true);
  });

  it('여러 사용자에게 색이 고르게 나뉜다 (한 색으로 몰리지 않음)', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`);
    const used = new Set(ids.map(defaultAvatarColor));
    expect(used.size).toBe(AVATAR_COLORS.length);
  });
});

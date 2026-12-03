import { validateMemo, validateTitle } from '../item-rules';

// 기대값 출처: PRD ITEM-01 "제목(필수, 1~60자) … 제목 공백만 입력 시 미입력으로 처리", "메모(0~500자)",
// ITEM-02 "제목 없는 아이템 = pending", 8장 items.title check (char_length 1~60), memo (<= 500)
describe('ITEM-01/02 validateTitle', () => {
  it.each([
    ['0자 → 미입력(pending)', '', null],
    ['공백만 → 미입력(pending)', '   ', null],
    ['전각 공백·탭·줄바꿈만 → 미입력', ' \t\n　', null],
  ])('%s', (_name, input, value) => {
    expect(validateTitle(input)).toEqual({ ok: true, value, status: 'pending' });
  });

  it.each([
    ['1자 (하한)', '가', '가'],
    ['60자 (상한)', '가'.repeat(60), '가'.repeat(60)],
    ['앞뒤 공백은 제거하고 판단 (공백 포함 62자 → 60자)', ` ${'가'.repeat(60)} `, '가'.repeat(60)],
    ['이모지는 코드포인트 1개 = 1자 (60개)', '😀'.repeat(60), '😀'.repeat(60)],
  ])('허용: %s', (_name, input, value) => {
    expect(validateTitle(input)).toEqual({ ok: true, value, status: 'ready' });
  });

  it.each([
    ['61자', '가'.repeat(61)],
    ['이모지 61개', '😀'.repeat(61)],
  ])('거부: %s', (_name, input) => {
    expect(validateTitle(input)).toEqual({ ok: false, reason: 'title_too_long' });
  });
});

describe('ITEM-01 validateMemo', () => {
  it.each([
    ['0자', '', null],
    ['공백만 → 비움', '  ', null],
    ['500자 (상한)', '가'.repeat(500), '가'.repeat(500)],
  ])('허용: %s', (_name, input, value) => {
    expect(validateMemo(input)).toEqual({ ok: true, value });
  });

  it('허용: 이모지 500개 — 코드포인트 기준 (UTF-16 길이 1000)', () => {
    const memo = '😀'.repeat(500);
    expect(validateMemo(memo)).toEqual({ ok: true, value: memo });
  });

  it('거부: 이모지 501개', () => {
    expect(validateMemo('😀'.repeat(501))).toEqual({ ok: false, reason: 'memo_too_long' });
  });

  it('거부: 501자', () => {
    expect(validateMemo('가'.repeat(501))).toEqual({ ok: false, reason: 'memo_too_long' });
  });
});

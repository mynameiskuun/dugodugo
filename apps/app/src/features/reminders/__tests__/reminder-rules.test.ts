/**
 * M8 알림 화면 규칙. 기대값: REM-06(예정 = 발송 시각순), REM-08(배지 = 7일 이내 예정 수), RESURF-03(14일 이내 최대 2개),
 * REM-01(날짜는 오늘 이후, 시점 당일·1·3·7일 전, 반복 7·14·30일), REM-02 문구 "알림 시각이 이미 지났어요".
 */
import {
  badgeCount,
  draftFrom,
  formatFireAt,
  homeUpcoming,
  inputFromDraft,
  isValidDate,
  REMINDER_ERROR,
  reminderErrorOf,
  reminderSummary,
  scheduled,
  todayIn,
  type Reminder,
} from '../reminder-rules';

const NOW = new Date('2026-12-01T03:00:00Z'); // 서울 12:00
const DAY = 24 * 60 * 60 * 1000;
let seq = 0;
function rem(offsetMs: number, patch: Partial<Reminder> = {}): Reminder {
  seq += 1;
  return {
    id: `r${seq}`,
    item_id: `i${seq}`,
    type: 'repeat',
    target_date: null,
    lead_days: null,
    every_days: 7,
    next_fire_at: new Date(NOW.getTime() + offsetMs).toISOString(),
    fired: false,
    enabled: true,
    ...patch,
  };
}

describe('REM-06 예정된 알림', () => {
  it('발송 시각순, 이미 나간 날짜 알림·꺼진 알림은 빠진다', () => {
    const a = rem(3 * DAY);
    const b = rem(1 * DAY);
    const firedDate = rem(-DAY, { type: 'date', fired: true });
    const off = rem(2 * DAY, { enabled: false });
    expect(scheduled([a, b, firedDate, off]).map((r) => r.id)).toEqual([b.id, a.id]);
  });
});

describe('REM-08 탭 배지 = 7일 이내 예정 수', () => {
  it('경계: 정확히 7일 뒤는 포함, 7일 + 1분은 제외', () => {
    expect(badgeCount([rem(7 * DAY), rem(7 * DAY + 60_000), rem(60_000)], NOW)).toBe(2);
  });
  it('나간 알림·꺼진 알림은 세지 않는다', () => {
    expect(badgeCount([rem(DAY, { fired: true }), rem(DAY, { enabled: false })], NOW)).toBe(0);
  });
  it('알림이 없으면 0', () => {
    expect(badgeCount([], NOW)).toBe(0);
  });
});

describe('RESURF-03 홈 다가오는 알림', () => {
  it('14일 이내 중 가장 이른 2개', () => {
    const r = [rem(10 * DAY), rem(2 * DAY), rem(14 * DAY), rem(5 * DAY)];
    expect(homeUpcoming(r, NOW).map((x) => x.next_fire_at)).toEqual([r[1].next_fire_at, r[3].next_fire_at]);
  });
  it('경계: 14일 뒤는 포함, 14일 + 1분은 제외', () => {
    expect(homeUpcoming([rem(14 * DAY + 60_000)], NOW)).toEqual([]);
    expect(homeUpcoming([rem(14 * DAY)], NOW)).toHaveLength(1);
  });
});

describe('REM-01 편집값 확인', () => {
  const today = '2026-12-01';
  it('날짜 기준: 오늘·이후 날짜 + 시점 → 서버 입력', () => {
    expect(inputFromDraft({ type: 'date', date: '2026-12-01', lead: 0, every: 7 }, today)).toEqual({
      ok: true,
      input: { type: 'date', target_date: '2026-12-01', lead_days: 0 },
    });
    expect(inputFromDraft({ type: 'date', date: '2026-12-24', lead: 7, every: 7 }, today)).toEqual({
      ok: true,
      input: { type: 'date', target_date: '2026-12-24', lead_days: 7 },
    });
  });
  it('어제 날짜 → in_past ("알림 시각이 이미 지났어요")', () => {
    const r = inputFromDraft({ type: 'date', date: '2026-11-30', lead: 0, every: 7 }, today);
    expect(r).toEqual({ ok: false, reason: 'in_past' });
    expect(REMINDER_ERROR.in_past).toBe('알림 시각이 이미 지났어요');
  });
  it.each(['2026-02-30', '2026-13-01', '20261224', ''])('없는 날짜 %p → invalid', (date) => {
    expect(inputFromDraft({ type: 'date', date, lead: 0, every: 7 }, today)).toEqual({ ok: false, reason: 'invalid' });
  });
  it.each([2, 5, -1])('목록에 없는 시점 %i일 전 → invalid', (lead) => {
    expect(inputFromDraft({ type: 'date', date: '2026-12-24', lead, every: 7 }, today)).toEqual({ ok: false, reason: 'invalid' });
  });
  it.each([7, 14, 30])('반복 %i일 → 서버 입력', (every) => {
    expect(inputFromDraft({ type: 'repeat', date: '', lead: 0, every }, today)).toEqual({ ok: true, input: { type: 'repeat', every_days: every } });
  });
  it.each([1, 10, 31])('목록에 없는 주기 %i일 → invalid', (every) => {
    expect(inputFromDraft({ type: 'repeat', date: '', lead: 0, every }, today)).toEqual({ ok: false, reason: 'invalid' });
  });
  it('윤년 2월 29일은 있는 날짜', () => {
    expect(isValidDate('2028-02-29')).toBe(true);
    expect(isValidDate('2027-02-29')).toBe(false);
  });
});

describe('편집 시작값 (REM-07 변경)', () => {
  it('알림이 없으면 날짜 기준·오늘·당일', () => {
    expect(draftFrom(null, '2026-12-01')).toEqual({ type: 'date', date: '2026-12-01', lead: 0, every: 7 });
  });
  it('있는 알림의 값으로 시작', () => {
    expect(draftFrom(rem(DAY, { type: 'date', target_date: '2026-12-24', lead_days: 3, every_days: null }), '2026-12-01')).toEqual({
      type: 'date',
      date: '2026-12-24',
      lead: 3,
      every: 7,
    });
    expect(draftFrom(rem(DAY, { every_days: 30 }), '2026-12-01')).toMatchObject({ type: 'repeat', every: 30 });
  });
});

describe('표시', () => {
  it('요약: 날짜 기준 "12월 24일 · 1일 전", 반복 "매주"·"2주마다"·"매달"', () => {
    expect(reminderSummary({ type: 'date', target_date: '2026-12-24', lead_days: 1, every_days: null })).toBe('12월 24일 · 1일 전');
    expect(reminderSummary({ type: 'date', target_date: '2026-12-24', lead_days: 0, every_days: null })).toBe('12월 24일 · 당일');
    expect(reminderSummary({ type: 'repeat', target_date: null, lead_days: null, every_days: 14 })).toBe('2주마다');
    expect(reminderSummary({ type: 'repeat', target_date: null, lead_days: null, every_days: 30 })).toBe('매달');
  });
  it('발송 시각은 사용자 시간대로: 00:00Z = 서울 09:00 = 뉴욕 전날 19:00', () => {
    expect(formatFireAt('2026-12-24T00:00:00Z', 'Asia/Seoul')).toBe('12월 24일 09:00');
    expect(formatFireAt('2026-12-24T00:00:00Z', 'America/New_York')).toBe('12월 23일 19:00');
    expect(formatFireAt('2027-01-09T00:00:00Z', 'Asia/Seoul')).toBe('1월 9일 09:00'); // 한 자리 월·일에 0을 붙이지 않는다
  });
  it('오늘 날짜도 사용자 시간대 기준 (UTC 15시 = 서울 다음 날)', () => {
    expect(todayIn('Asia/Seoul', new Date('2026-12-01T15:30:00Z'))).toBe('2026-12-02');
    expect(todayIn('America/New_York', new Date('2026-12-01T03:00:00Z'))).toBe('2026-11-30');
  });
});

describe('서버 오류 → 문구', () => {
  it.each([
    ['REMINDER_IN_PAST: 알림 시각이 이미 지났어요', 'in_past'],
    ['REMINDER_INVALID: 날짜를 골라 주세요', 'invalid'],
    ['REMINDER_ITEM_NOT_FOUND: 항목을 찾을 수 없어요', 'not_found'],
    ['permission denied', 'failed'],
  ])('%s → %s', (message, want) => {
    expect(reminderErrorOf({ message })).toBe(want);
  });
});

/**
 * M8 알림 화면 규칙 (PRD 7.13 REM, 7.7 RESURF-03). 발송 시각 계산은 서버(set_reminder)가 한다 — 앱은 보여 주기·고르기만.
 */

/** REM-01 날짜 기준 시점 */
export const LEAD_OPTIONS = [
  { days: 0, label: '당일' },
  { days: 1, label: '1일 전' },
  { days: 3, label: '3일 전' },
  { days: 7, label: '1주 전' },
] as const;

/** REM-01 반복 주기 */
export const EVERY_OPTIONS = [
  { days: 7, label: '매주' },
  { days: 14, label: '2주마다' },
  { days: 30, label: '매달' },
] as const;

/** REM-08 하단 탭 배지 = 7일 이내 예정 알림 수 */
export const BADGE_DAYS = 7;
/** RESURF-03 홈 "다가오는 알림" = 14일 이내 예정 알림 최대 2개 */
export const HOME_DAYS = 14;
export const HOME_MAX = 2;
/** REM-06 받은 알림 최근 50개 */
export const RECEIVED_LIMIT = 50;

export type ReminderType = 'date' | 'repeat';

export type Reminder = {
  id: string;
  item_id: string;
  type: string;
  target_date: string | null;
  lead_days: number | null;
  every_days: number | null;
  next_fire_at: string;
  fired: boolean;
  enabled: boolean;
};

export type Delivery = { id: string; item_id: string | null; fire_at: string; reason: string | null; sent_at: string | null };

export type ReminderInput =
  | { type: 'date'; target_date: string; lead_days: number }
  | { type: 'repeat'; every_days: number };

const DAY_MS = 24 * 60 * 60 * 1000;

/** 아직 나갈 알림 (켜져 있고, 날짜 기준이면 아직 안 나간 것) — 발송 시각순 (REM-06 예정된 알림) */
export function scheduled(reminders: readonly Reminder[]): Reminder[] {
  return reminders
    .filter((r) => r.enabled && !r.fired)
    .sort((a, b) => Date.parse(a.next_fire_at) - Date.parse(b.next_fire_at) || a.id.localeCompare(b.id));
}

/** 지금부터 days일 안에 나갈 예정 알림 (경계 포함: 정확히 days일 뒤도 포함) */
export function scheduledWithin(reminders: readonly Reminder[], now: Date, days: number): Reminder[] {
  const until = now.getTime() + days * DAY_MS;
  return scheduled(reminders).filter((r) => Date.parse(r.next_fire_at) <= until);
}

/** REM-08 탭 배지 숫자 */
export function badgeCount(reminders: readonly Reminder[], now: Date): number {
  return scheduledWithin(reminders, now, BADGE_DAYS).length;
}

/** RESURF-03 홈 다가오는 알림 */
export function homeUpcoming(reminders: readonly Reminder[], now: Date): Reminder[] {
  return scheduledWithin(reminders, now, HOME_DAYS).slice(0, HOME_MAX);
}

/** 'YYYY-MM-DD' → 'M월 D일' */
export function monthDayLabel(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  return m ? `${Number(m[2])}월 ${Number(m[3])}일` : date;
}

/** 설정 요약: "12월 24일 · 1일 전" / "매주" */
export function reminderSummary(r: Pick<Reminder, 'type' | 'target_date' | 'lead_days' | 'every_days'>): string {
  if (r.type === 'date' && r.target_date) {
    const lead = LEAD_OPTIONS.find((o) => o.days === r.lead_days)?.label ?? `${r.lead_days}일 전`;
    return `${monthDayLabel(r.target_date)} · ${lead}`;
  }
  return EVERY_OPTIONS.find((o) => o.days === r.every_days)?.label ?? '반복';
}

/** 발송 시각 표시 (사용자 시간대): "12월 23일 09:00" */
export function formatFireAt(iso: string, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  // en-CA는 시각과 함께 쓰면 월·일을 두 자리로 낸다 → 숫자로 바꿔 '12월 9일'
  return `${Number(get('month'))}월 ${Number(get('day'))}일 ${get('hour')}:${get('minute')}`;
}

/** 사용자 시간대의 오늘 'YYYY-MM-DD' (날짜 입력의 최솟값) */
export function todayIn(timeZone: string | undefined, now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** 날짜 입력값 확인 (YYYY-MM-DD, 실제 있는 날짜) */
export function isValidDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** S-REM 편집 중인 값 */
export type ReminderDraft = { type: ReminderType; date: string; lead: number; every: number };

/** 편집 시작값: 있는 알림이면 그 값, 없으면 날짜 기준·오늘·당일 / 반복은 매주 */
export function draftFrom(r: Reminder | null, today: string): ReminderDraft {
  return {
    type: r?.type === 'repeat' ? 'repeat' : 'date',
    date: r?.type === 'date' && r.target_date ? r.target_date : today,
    lead: r?.lead_days ?? 0,
    every: r?.every_days ?? 7,
  };
}

/** 편집값 → 서버 입력. 날짜 형식이 틀리거나 오늘 이전이면 오류 (발송 시각이 지났는지는 서버가 판정 — REM-02) */
export function inputFromDraft(d: ReminderDraft, today: string): { ok: true; input: ReminderInput } | { ok: false; reason: ReminderError } {
  if (d.type === 'repeat') {
    if (!EVERY_OPTIONS.some((o) => o.days === d.every)) return { ok: false, reason: 'invalid' };
    return { ok: true, input: { type: 'repeat', every_days: d.every } };
  }
  if (!isValidDate(d.date) || !LEAD_OPTIONS.some((o) => o.days === d.lead)) return { ok: false, reason: 'invalid' };
  if (d.date < today) return { ok: false, reason: 'in_past' }; // REM-01 "날짜(오늘 이후)"
  return { ok: true, input: { type: 'date', target_date: d.date, lead_days: d.lead } };
}

export type ReminderError ='in_past' | 'invalid' | 'not_found' | 'not_uploaded' | 'failed';

export const REMINDER_ERROR: Record<ReminderError, string> = {
  in_past: '알림 시각이 이미 지났어요', // PRD REM-02
  invalid: '날짜와 알림 시점을 확인해 주세요',
  not_found: '항목을 찾을 수 없어요',
  not_uploaded: '업로드가 끝난 뒤 알림을 설정할 수 있어요',
  failed: '알림을 저장하지 못했어요. 다시 시도해 주세요',
};

/** 서버 오류 → 사유 (set_reminder는 메시지 앞에 코드를 붙인다) */
export function reminderErrorOf(error: { message?: string } | null | undefined): ReminderError {
  const msg = error?.message ?? '';
  if (msg.startsWith('REMINDER_IN_PAST')) return 'in_past';
  if (msg.startsWith('REMINDER_INVALID')) return 'invalid';
  if (msg.startsWith('REMINDER_ITEM_NOT_FOUND')) return 'not_found';
  return 'failed';
}

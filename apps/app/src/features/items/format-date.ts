/**
 * 날짜 표시 (RECORD-01 완료 날짜, 저장 날짜). 사용자 시간대(profiles.timezone, PRD 11장 "시간대") 기준 YYYY.MM.DD.
 * 시간대를 안 주면 기기 시간대.
 */
export function formatDate(iso: string, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(
    new Date(iso),
  );
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}.${get('month')}.${get('day')}`;
}

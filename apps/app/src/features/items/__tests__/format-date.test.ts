import { formatDate } from '../format-date';

// 기대값 출처: PRD RECORD-01 "완료 날짜 기록·표시", 11장 "알림 계산은 profiles.timezone 기준, 서버 저장은 UTC".
// docs/testing.md 2장: 시간대는 명시(Asia/Seoul 기본 + 다른 시간대 1개).

describe('RECORD-01 formatDate', () => {
  it('Asia/Seoul: UTC 11/30 15:00 = 서울 12/01 00:00 → 2026.12.01 (날짜 경계)', () => {
    expect(formatDate('2026-11-30T15:00:00.000Z', 'Asia/Seoul')).toBe('2026.12.01');
  });

  it('Asia/Seoul: UTC 11/30 14:59 = 서울 11/30 23:59 → 2026.11.30', () => {
    expect(formatDate('2026-11-30T14:59:00.000Z', 'Asia/Seoul')).toBe('2026.11.30');
  });

  it('America/Los_Angeles: 같은 순간(UTC 11/30 15:00)은 11/30 → 2026.11.30', () => {
    expect(formatDate('2026-11-30T15:00:00.000Z', 'America/Los_Angeles')).toBe('2026.11.30');
  });

  it('월·일은 두 자리 (1월 5일 → 01.05)', () => {
    expect(formatDate('2027-01-05T03:00:00.000Z', 'Asia/Seoul')).toBe('2027.01.05');
  });

  it('연말 경계: 서울 1월 1일 00:30 → 다음 해', () => {
    expect(formatDate('2026-12-31T15:30:00.000Z', 'Asia/Seoul')).toBe('2027.01.01');
  });
});

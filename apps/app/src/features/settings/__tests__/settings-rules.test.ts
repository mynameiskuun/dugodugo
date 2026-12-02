/**
 * M9-1 마이페이지 설정 규칙.
 * 기대값: SET-02 "게시물 알림 / 노트 활동 / 입력 안내 개별 토글" + 결정(2026-12-02: 웹에서는 입력 안내 숨김),
 * PRD 12장 "기기 시간대 변경: 다음 앱 실행 시 갱신 여부를 묻는다", AUTH-04 문구(소유 노트 이전·삭제).
 */
import { DELETE_ACCOUNT_TEXT, notifyToggles, shouldAskTimezone, timezoneLabel } from '../settings-rules';

describe('SET-02 알림 토글 목록', () => {
  it('네이티브는 세 가지 (게시물 알림·공유 노트 활동·입력 안내)', () => {
    expect(notifyToggles('ios').map((t) => t.key)).toEqual(['notify_reminders', 'notify_note_activity', 'notify_input_guide']);
    expect(notifyToggles('android')).toHaveLength(3);
  });
  it('웹은 입력 안내를 숨긴다 (웹에는 입력 안내 알림이 없음)', () => {
    expect(notifyToggles('web').map((t) => t.key)).toEqual(['notify_reminders', 'notify_note_activity']);
  });
});

describe('PRD 12장 시간대 변경 묻기', () => {
  it('기기 시간대가 설정과 다르면 묻는다', () => {
    expect(shouldAskTimezone({ profileTz: 'Asia/Seoul', deviceTz: 'America/New_York', dismissedFor: null })).toBe(true);
  });
  it('같으면 묻지 않는다', () => {
    expect(shouldAskTimezone({ profileTz: 'Asia/Seoul', deviceTz: 'Asia/Seoul', dismissedFor: null })).toBe(false);
  });
  it('그 기기 시간대에 "그대로 두기"를 골랐으면 다시 묻지 않고, 다른 시간대로 또 바뀌면 다시 묻는다', () => {
    expect(shouldAskTimezone({ profileTz: 'Asia/Seoul', deviceTz: 'America/New_York', dismissedFor: 'America/New_York' })).toBe(false);
    expect(shouldAskTimezone({ profileTz: 'Asia/Seoul', deviceTz: 'Europe/Paris', dismissedFor: 'America/New_York' })).toBe(true);
  });
  it('프로필이나 기기 시간대를 모르면 묻지 않는다', () => {
    expect(shouldAskTimezone({ profileTz: undefined, deviceTz: 'Asia/Seoul', dismissedFor: null })).toBe(false);
    expect(shouldAskTimezone({ profileTz: 'Asia/Seoul', deviceTz: null, dismissedFor: null })).toBe(false);
  });
});

describe('시간대 표시', () => {
  it('UTC 차이를 함께 보여 준다 (서머타임 반영)', () => {
    expect(timezoneLabel('Asia/Seoul', new Date('2026-12-01T00:00:00Z'))).toBe('Asia/Seoul (UTC+09:00)');
    expect(timezoneLabel('America/New_York', new Date('2026-12-01T00:00:00Z'))).toBe('America/New_York (UTC-05:00)');
    expect(timezoneLabel('America/New_York', new Date('2026-07-01T00:00:00Z'))).toBe('America/New_York (UTC-04:00)');
    expect(timezoneLabel('UTC', new Date('2026-12-01T00:00:00Z'))).toBe('UTC (UTC+00:00)');
  });
  it('알 수 없는 이름은 그대로', () => {
    expect(timezoneLabel('Mars/Olympus')).toBe('Mars/Olympus');
  });
});

describe('AUTH-04 확인 문구', () => {
  it('되돌릴 수 없음·노트 항목/댓글 삭제·소유 노트 이전 규칙을 알린다', () => {
    expect(DELETE_ACCOUNT_TEXT.message).toMatch(/되돌릴 수 없어요/);
    expect(DELETE_ACCOUNT_TEXT.message).toMatch(/공유 노트에 담은 항목과 댓글도 지워져요/);
    expect(DELETE_ACCOUNT_TEXT.message).toMatch(/가장 먼저 참여한 멤버에게 넘어가고, 다른 멤버가 없으면 삭제/);
  });
});

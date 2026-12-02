/**
 * M9-1 마이페이지 설정 규칙 (PRD 7.14 SET-02, 12장 "기기 시간대 변경", 7.1 AUTH-04). 플랫폼 무관 순수 함수.
 */

export type NotifyKey = 'notify_reminders' | 'notify_note_activity' | 'notify_input_guide';
export type NotifySettings = Record<NotifyKey, boolean>;

/**
 * SET-02 토글 목록. 입력 안내(SHARE-05)는 iOS 로컬 알림용이라 웹에는 해당 알림이 없다 → 웹에서는 숨김(2026-12-02 결정, 값은 서버에 둔다)
 */
export function notifyToggles(platform: 'web' | 'ios' | 'android'): { key: NotifyKey; label: string; hint: string }[] {
  const all = [
    { key: 'notify_reminders' as const, label: '게시물 알림', hint: '항목에 설정한 날짜·반복 알림' },
    { key: 'notify_note_activity' as const, label: '공유 노트 활동', hint: '다른 멤버의 항목 추가·댓글 (노트별로도 끌 수 있어요)' },
    { key: 'notify_input_guide' as const, label: '입력 안내', hint: '제목 없이 저장했을 때 알려 드려요' },
  ];
  return platform === 'web' ? all.filter((t) => t.key !== 'notify_input_guide') : all;
}

export const DEFAULT_NOTIFY: NotifySettings = { notify_reminders: true, notify_note_activity: true, notify_input_guide: true };

/** 이 기기의 시간대 이름 (예: Asia/Seoul). 알 수 없으면 null */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * PRD 12장 "다음 앱 실행 시 profiles.timezone 갱신 여부를 묻는다".
 * 기기 시간대가 설정과 다르고, 이 기기 시간대에 대해 "그대로 두기"를 고른 적이 없으면 묻는다.
 */
export function shouldAskTimezone(p: { profileTz: string | undefined; deviceTz: string | null; dismissedFor: string | null }): boolean {
  if (!p.profileTz || !p.deviceTz) return false;
  if (p.deviceTz === p.profileTz) return false;
  return p.dismissedFor !== p.deviceTz;
}

/** "그대로 두기"를 기억하는 기기 저장소 키 (사용자별) */
export const timezoneDismissKey = (userId: string) => `moa.timezone-dismissed.${userId}`;

/** 시간대 이름을 사람이 읽기 쉽게: "Asia/Seoul" → "Asia/Seoul (UTC+09:00)" */
export function timezoneLabel(tz: string, at: Date = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value;
    const offset = part === 'GMT' ? 'UTC+00:00' : part?.replace('GMT', 'UTC');
    return offset ? `${tz} (${offset})` : tz;
  } catch {
    return tz;
  }
}

export type SettingsError = 'timezone_invalid' | 'failed' | 'delete_failed' | 'unauthorized';

export const SETTINGS_ERROR: Record<SettingsError, string> = {
  timezone_invalid: '알 수 없는 시간대예요',
  failed: '저장하지 못했어요. 다시 시도해 주세요',
  delete_failed: '계정을 삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요',
  unauthorized: '로그인이 풀렸어요. 다시 로그인한 뒤 시도해 주세요',
};

/** AUTH-04 확인창 문구 (PRD: 30일 내 모든 데이터 영구 삭제, 소유 노트는 가장 먼저 참여한 멤버에게) */
export const DELETE_ACCOUNT_TEXT = {
  title: '계정을 삭제할까요?',
  message:
    '저장한 게시물·스크린샷·카테고리·알림이 모두 지워지고 되돌릴 수 없어요. 공유 노트에 담은 항목과 댓글도 지워져요. ' +
    '내가 만든 공유 노트는 가장 먼저 참여한 멤버에게 넘어가고, 다른 멤버가 없으면 삭제돼요.',
  confirm: '계정 삭제',
};

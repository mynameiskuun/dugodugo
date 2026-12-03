/**
 * 푸시 알림 문구 (REM-01·03, NOTE-10) — Edge Function `dispatch_notifications`가 쓴다. 앱 Jest로 단위 테스트한다.
 * 서비스 워커(public/sw.js)는 이 값을 그대로 띄우고, 탭하면 url로 연다 (REM-05).
 * 이 파일은 다른 파일을 import하지 않는다 (web-push.ts와 같은 이유).
 */

export type PushMessage = {
  title: string;
  body: string;
  /** 탭하면 열 앱 경로 */
  url: string;
  /** 같은 tag의 알림은 새 것으로 바뀐다 (기기 알림 센터에 쌓이지 않게) */
  tag: string;
};

export type DueReminder = {
  delivery_id: string;
  item_id: string;
  item_title: string;
  reminder_type: string;
  target_date: string | null;
  lead_days: number | null;
  every_days: number | null;
};

const EVERY_LABEL: Record<number, string> = { 7: '매주', 14: '2주마다', 30: '매달' };

/** 'YYYY-MM-DD' → 'M월 D일' (시간대 영향 없이 문자열로) */
export function monthDay(date: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  return `${Number(m[2])}월 ${Number(m[3])}일`;
}

const LEAD_LABEL: Record<number, string> = { 0: '오늘이에요', 1: '내일이에요', 3: '3일 남았어요', 7: '1주 남았어요' };

/** REM-01 게시물 알림. 제목 = 항목 제목, 본문 = 날짜 기준은 남은 기간·날짜, 반복은 주기 */
export function reminderMessage(r: DueReminder): PushMessage {
  const title = r.item_title.trim() || '제목 없는 항목';
  let body: string;
  if (r.reminder_type === 'date' && r.target_date) {
    const lead = LEAD_LABEL[r.lead_days ?? 0] ?? `${r.lead_days}일 남았어요`;
    body = `${lead} · ${monthDay(r.target_date)}`;
  } else {
    const every = (r.every_days != null && EVERY_LABEL[r.every_days]) || '반복';
    body = `다시 꺼내 볼 때예요 · ${every} 알림`;
  }
  return { title, body, url: `/items/${r.item_id}`, tag: `item-${r.item_id}` };
}

export type NoteBundle = {
  note_id: string;
  note_title: string;
  /** 활동한 멤버 이름, 최근 활동한 사람이 앞 */
  actor_names: string[] | null;
  activity_count: number;
  last_type: string | null;
  last_title: string | null;
};

/**
 * NOTE-10 노트 활동 묶음 푸시. PRD 예: "지수님 외 1명이 3개 활동"
 * - 한 사람이 1개만 했으면 무엇을 했는지 보여 준다 ("지수님이 항목을 추가했어요: 성산 일출봉")
 */
export function noteActivityMessage(b: NoteBundle): PushMessage {
  const names = (b.actor_names ?? []).filter((n) => n && n.trim());
  const count = Math.max(b.activity_count, 1);
  let body: string;
  if (names.length === 0) {
    body = `새 활동 ${count}개`;
  } else if (names.length === 1 && count === 1) {
    const who = `${names[0]}님이`;
    if (b.last_type === 'item_added') body = b.last_title ? `${who} 항목을 추가했어요: ${b.last_title}` : `${who} 항목을 추가했어요`;
    else if (b.last_type === 'commented') body = `${who} 댓글을 남겼어요`;
    else body = `${who} 1개 활동`;
  } else {
    const others = names.length - 1;
    body = `${names[0]}님${others > 0 ? ` 외 ${others}명` : ''}이 ${count}개 활동`;
  }
  return { title: b.note_title.trim() || '공유 노트', body, url: `/notes/${b.note_id}`, tag: `note-${b.note_id}` };
}

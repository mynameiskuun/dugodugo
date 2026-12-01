/**
 * M7 공유 노트 화면 규칙 (PRD 7.12). 서버(20261205000000_m7_notes.sql·M1 RLS)가 최종으로 강제하고, 화면은 같은 규칙으로 먼저 알린다.
 * - NOTE-01 이름 1~30자, NOTE-06 댓글 1~300자, NOTE-04 메모 2,000자(M7 결정), NOTE-12 멤버 20명·항목 300개
 * - NOTE-03 권한표: 화면은 할 수 없는 버튼을 숨길 뿐, 실제 권한은 RLS
 * - NOTE-08 활동 한 줄 문구
 */
export const NOTE_TITLE_MAX = 30;
export const NOTE_ITEM_TITLE_MAX = 60;
export const COMMENT_MAX = 300;
export const MEMO_MAX = 2000;
export const NOTE_MEMBER_MAX = 20;
export const NOTE_ITEM_MAX = 300;
export const ACTIVITY_LIMIT = 20;

export type NoteRole = 'owner' | 'member';

export type NoteError =
  | 'title_empty'
  | 'title_long'
  | 'item_title_empty'
  | 'item_title_long'
  | 'comment_empty'
  | 'comment_long'
  | 'memo_long'
  | 'duplicate_item'
  | 'note_full'
  | 'items_full'
  | 'invite_not_found'
  | 'invite_expired'
  | 'invite_revoked'
  | 'not_allowed'
  | 'not_uploaded'
  | 'failed';

export const NOTE_ERROR: Record<NoteError, string> = {
  title_empty: '노트 이름을 입력해 주세요',
  title_long: `노트 이름은 ${NOTE_TITLE_MAX}자까지예요`,
  item_title_empty: '제목을 입력해 주세요',
  item_title_long: `제목은 ${NOTE_ITEM_TITLE_MAX}자까지예요`,
  comment_empty: '댓글을 입력해 주세요',
  comment_long: `댓글은 ${COMMENT_MAX}자까지예요`,
  memo_long: `메모는 ${MEMO_MAX.toLocaleString('ko-KR')}자까지예요`,
  duplicate_item: '이미 담긴 항목이에요',
  note_full: `노트 멤버는 ${NOTE_MEMBER_MAX}명까지예요`,
  items_full: `노트 항목은 ${NOTE_ITEM_MAX}개까지예요`,
  invite_not_found: '초대 링크를 찾을 수 없어요',
  invite_expired: '초대 링크 유효기간(7일)이 지났어요. 새 링크를 받아 주세요',
  invite_revoked: '새 초대 링크가 만들어져 이 링크는 쓸 수 없어요. 새 링크를 받아 주세요',
  not_allowed: '권한이 없어요',
  not_uploaded: '업로드가 끝난 뒤 담을 수 있어요. 연결되면 다시 시도해 주세요',
  failed: '저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요',
};

const len = (s: string) => [...s].length;

type Check = { ok: true; value: string } | { ok: false; reason: NoteError };

function checkText(raw: string, max: number, empty: NoteError, long: NoteError): Check {
  const value = raw.trim();
  if (!value) return { ok: false, reason: empty };
  if (len(value) > max) return { ok: false, reason: long };
  return { ok: true, value };
}

export const checkNoteTitle = (raw: string) => checkText(raw, NOTE_TITLE_MAX, 'title_empty', 'title_long');
export const checkNoteItemTitle = (raw: string) => checkText(raw, NOTE_ITEM_TITLE_MAX, 'item_title_empty', 'item_title_long');
export const checkComment = (raw: string) => checkText(raw, COMMENT_MAX, 'comment_empty', 'comment_long');

/** 메모는 비워도 된다 (앞뒤 공백도 그대로 — 자유 메모) */
export function checkMemo(raw: string): { ok: true; value: string } | { ok: false; reason: NoteError } {
  return len(raw) > MEMO_MAX ? { ok: false, reason: 'memo_long' } : { ok: true, value: raw };
}

/** 서버 오류 → 문구 종류 (PostgREST code·message) */
export function noteErrorOf(e: { code?: string; message?: string } | null | undefined): NoteError {
  const msg = e?.message ?? '';
  if (msg.includes('NOTE_ITEMS_FULL')) return 'items_full';
  if (msg.includes('NOTE_FULL')) return 'note_full';
  if (msg.includes('INVITE_NOT_FOUND')) return 'invite_not_found';
  if (msg.includes('INVITE_EXPIRED')) return 'invite_expired';
  if (msg.includes('INVITE_REVOKED')) return 'invite_revoked';
  if (msg.includes('notes_memo_length')) return 'memo_long';
  if (e?.code === '23505' && msg.includes('note_items_source_unique_idx')) return 'duplicate_item';
  if (e?.code === '42501' || msg.includes('NOTE_NOT_OWNER') || msg.includes('NOTE_NOT_MEMBER')) return 'not_allowed';
  return 'failed';
}

/** NOTE-03 권한표 (화면에서 버튼을 보일지). 서버 RLS가 최종 */
export type NoteAction = 'rename' | 'invite' | 'kick' | 'transfer' | 'delete' | 'leave';
export function can(role: NoteRole, action: NoteAction): boolean {
  if (action === 'leave') return role === 'member'; // 소유자는 소유권 이전 후
  return role === 'owner';
}
/** 댓글 삭제: 본인 댓글 또는 소유자 */
export function canDeleteComment(role: NoteRole, myId: string, authorId: string): boolean {
  return role === 'owner' || myId === authorId;
}

export type Activity = {
  type: 'created' | 'invited' | 'joined' | 'left' | 'memo_updated' | 'item_added' | 'item_removed' | 'liked' | 'commented';
  actor_name: string | null;
  payload: { title?: string; body?: string; removed_user_id?: string } | null;
};

/** NOTE-08 활동 한 줄. 내보내기(left + removed)는 나간 사람 이름을 따로 받는다 */
export function activityText(a: Activity, removedName?: string | null): string {
  const who = `${a.actor_name ?? '알 수 없는 사용자'}님이`;
  const t = a.payload?.title ? `'${a.payload.title}'` : '항목';
  switch (a.type) {
    case 'created':
      return `${who} 노트를 만들었어요`;
    case 'invited':
      return `${who} 초대 링크를 만들었어요`;
    case 'joined':
      return `${who} 참여했어요`;
    case 'left':
      return a.payload?.removed_user_id ? `${who} ${removedName ?? '멤버'}님을 내보냈어요` : `${who} 나갔어요`;
    case 'memo_updated':
      return `${who} 메모를 수정했어요`;
    case 'item_added':
      return `${who} ${t}을(를) 담았어요`;
    case 'item_removed':
      return `${who} ${t}을(를) 뺐어요`;
    case 'liked':
      return `${who} ${t}을(를) 좋아해요`;
    case 'commented':
      return `${who} ${t}에 댓글을 남겼어요`;
    default:
      return `${who} 활동했어요`;
  }
}

/** NOTE-02 웹 초대 링크 (web-mvp 1장: Deferred deep link 대신 일반 웹 링크) */
export function inviteUrl(origin: string, token: string): string {
  return `${origin.replace(/\/$/, '')}/invite/${encodeURIComponent(token)}`;
}

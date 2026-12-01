/**
 * M7 공유 노트 화면 규칙. 기대값(PRD 7.12): NOTE-01 이름 1~30자, NOTE-06 댓글 1~300자, NOTE-05 직접 추가 제목 필수(1~60자, items.title과 같음),
 * NOTE-04 메모(2,000자 — M7 결정), NOTE-03 권한표, NOTE-08 활동 이벤트, NOTE-02 웹 초대 링크(/invite/{token}), NOTE-12 초과 안내.
 */
import { activityText, can, canDeleteComment, checkComment, checkMemo, checkNoteItemTitle, checkNoteTitle, inviteUrl, noteErrorOf, type Activity } from '../note-rules';

describe('NOTE-01·05·06·04 입력 경계', () => {
  it('노트 이름: 1·30자 허용, 0·31자 거부, 앞뒤 공백 제거', () => {
    expect(checkNoteTitle(' 제주 ')).toEqual({ ok: true, value: '제주' });
    expect(checkNoteTitle('가'.repeat(30)).ok).toBe(true);
    expect(checkNoteTitle('가'.repeat(31))).toEqual({ ok: false, reason: 'title_long' });
    expect(checkNoteTitle('   ')).toEqual({ ok: false, reason: 'title_empty' });
  });
  it('직접 추가 제목: 필수, 60자까지', () => {
    expect(checkNoteItemTitle('가'.repeat(60)).ok).toBe(true);
    expect(checkNoteItemTitle('가'.repeat(61))).toEqual({ ok: false, reason: 'item_title_long' });
    expect(checkNoteItemTitle('')).toEqual({ ok: false, reason: 'item_title_empty' });
  });
  it('댓글: 1·300자 허용, 0·301자 거부', () => {
    expect(checkComment('좋아').ok).toBe(true);
    expect(checkComment('가'.repeat(300)).ok).toBe(true);
    expect(checkComment('가'.repeat(301))).toEqual({ ok: false, reason: 'comment_long' });
    expect(checkComment(' ')).toEqual({ ok: false, reason: 'comment_empty' });
  });
  it('메모: 비워도 되고 2,000자까지 (공백도 그대로 저장)', () => {
    expect(checkMemo('')).toEqual({ ok: true, value: '' });
    expect(checkMemo(' 줄 \n')).toEqual({ ok: true, value: ' 줄 \n' });
    expect(checkMemo('가'.repeat(2000)).ok).toBe(true);
    expect(checkMemo('가'.repeat(2001))).toEqual({ ok: false, reason: 'memo_long' });
  });
});

describe('서버 오류 → 안내 종류', () => {
  it.each([
    [{ code: '23514', message: 'NOTE_FULL: 노트 멤버는 20명까지예요' }, 'note_full'],
    [{ code: '23514', message: 'NOTE_ITEMS_FULL: 노트 항목은 300개까지예요' }, 'items_full'],
    [{ code: 'P0002', message: 'INVITE_NOT_FOUND: 초대 링크를 찾을 수 없어요' }, 'invite_not_found'],
    [{ code: '23514', message: 'INVITE_EXPIRED: ...' }, 'invite_expired'],
    [{ code: '23514', message: 'INVITE_REVOKED: ...' }, 'invite_revoked'],
    [{ code: '23514', message: 'new row for relation "notes" violates check constraint "notes_memo_length"' }, 'memo_long'],
    [{ code: '23505', message: 'duplicate key value violates unique constraint "note_items_source_unique_idx"' }, 'duplicate_item'],
    [{ code: '42501', message: 'new row violates row-level security policy for table "note_items"' }, 'not_allowed'],
    [{ code: '42501', message: 'NOTE_NOT_OWNER: 소유자만 초대할 수 있어요' }, 'not_allowed'],
    [{ message: 'Failed to fetch' }, 'failed'],
  ])('%j → %s', (e, want) => expect(noteErrorOf(e)).toBe(want));
});

describe('NOTE-03 권한표 (화면 버튼)', () => {
  it.each([
    ['rename', true, false],
    ['invite', true, false],
    ['kick', true, false],
    ['transfer', true, false],
    ['delete', true, false],
    ['leave', false, true], // 소유자는 소유권 이전 후
  ] as const)('%s: 소유자 %s, 멤버 %s', (action, owner, member) => {
    expect(can('owner', action)).toBe(owner);
    expect(can('member', action)).toBe(member);
  });
  it('댓글 삭제: 본인 댓글은 누구나, 남의 댓글은 소유자만', () => {
    expect(canDeleteComment('member', 'me', 'me')).toBe(true);
    expect(canDeleteComment('member', 'me', 'other')).toBe(false);
    expect(canDeleteComment('owner', 'me', 'other')).toBe(true);
  });
});

describe('NOTE-08 활동 한 줄', () => {
  const a = (type: Activity['type'], payload: Activity['payload'] = null): Activity => ({ type, actor_name: '지수', payload });
  it.each([
    [a('created'), '지수님이 노트를 만들었어요'],
    [a('invited'), '지수님이 초대 링크를 만들었어요'],
    [a('joined'), '지수님이 참여했어요'],
    [a('left'), '지수님이 나갔어요'],
    [a('memo_updated'), '지수님이 메모를 수정했어요'],
    [a('item_added', { title: '흑돼지 맛집' }), "지수님이 '흑돼지 맛집'을(를) 담았어요"],
    [a('item_removed', { title: '렌터카' }), "지수님이 '렌터카'을(를) 뺐어요"],
    [a('liked', { title: '흑돼지 맛집' }), "지수님이 '흑돼지 맛집'을(를) 좋아해요"],
    [a('commented', { title: '흑돼지 맛집', body: '가자' }), "지수님이 '흑돼지 맛집'에 댓글을 남겼어요"],
  ])('%j', (act, text) => expect(activityText(act)).toBe(text));

  it('내보내기는 내보낸 사람·나간 사람, 나간 사람 이름을 모르면 "멤버"', () => {
    const kick = a('left', { removed_user_id: 'u2' });
    expect(activityText(kick, '민준')).toBe('지수님이 민준님을 내보냈어요');
    expect(activityText(kick, null)).toBe('지수님이 멤버님을 내보냈어요');
  });
  it('행위자가 지워진 계정이면 "알 수 없는 사용자"', () => {
    expect(activityText({ type: 'joined', actor_name: null, payload: null })).toBe('알 수 없는 사용자님이 참여했어요');
  });
});

describe('NOTE-02 웹 초대 링크', () => {
  it('/invite/{token}, 끝 슬래시 정리', () => {
    expect(inviteUrl('https://moa.example/', 'abc123')).toBe('https://moa.example/invite/abc123');
    expect(inviteUrl('http://localhost:8081', 'ff00')).toBe('http://localhost:8081/invite/ff00');
  });
});

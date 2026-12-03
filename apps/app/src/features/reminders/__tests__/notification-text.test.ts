/**
 * 푸시 문구 (supabase/functions/_shared/notification-text.ts)
 * - NOTE-10 AC: 같은 노트 푸시는 묶어서 "지수님 외 1명이 3개 활동"
 * - REM-05: 탭하면 해당 아이템 상세(/items/[id]), 노트 푸시는 노트(/notes/[id])
 * - REM-01: 날짜 기준 시점(당일·1일 전·3일 전·1주 전), 반복(매주·2주마다·매달)
 */
import {
  monthDay,
  noteActivityMessage,
  reminderMessage,
  type DueReminder,
  type NoteBundle,
} from '../../../../../../supabase/functions/_shared/notification-text';

const base: DueReminder = {
  delivery_id: 'd1',
  item_id: 'item-1',
  item_title: '성수 카페',
  reminder_type: 'date',
  target_date: '2026-12-24',
  lead_days: 0,
  every_days: null,
};

describe('REM 게시물 알림 문구', () => {
  it('탭하면 해당 아이템 상세로 (REM-05), 같은 아이템 알림은 하나로 바뀐다(tag)', () => {
    const m = reminderMessage(base);
    expect(m.url).toBe('/items/item-1');
    expect(m.tag).toBe('item-item-1');
    expect(m.title).toBe('성수 카페');
  });

  it.each([
    [0, '오늘이에요 · 12월 24일'],
    [1, '내일이에요 · 12월 24일'],
    [3, '3일 남았어요 · 12월 24일'],
    [7, '1주 남았어요 · 12월 24일'],
  ])('날짜 기준 시점 %i일 전 → "%s"', (lead, body) => {
    expect(reminderMessage({ ...base, lead_days: lead }).body).toBe(body);
  });

  it.each([
    [7, '다시 꺼내 볼 때예요 · 매주 알림'],
    [14, '다시 꺼내 볼 때예요 · 2주마다 알림'],
    [30, '다시 꺼내 볼 때예요 · 매달 알림'],
  ])('반복 %i일 → "%s"', (every, body) => {
    expect(reminderMessage({ ...base, reminder_type: 'repeat', target_date: null, lead_days: null, every_days: every }).body).toBe(body);
  });

  it('제목이 비어 있으면 "제목 없는 항목"', () => {
    expect(reminderMessage({ ...base, item_title: '  ' }).title).toBe('제목 없는 항목');
  });

  it('날짜는 시간대와 무관하게 문자열 그대로 (1월 1일·12월 31일 경계)', () => {
    expect(monthDay('2027-01-01')).toBe('1월 1일');
    expect(monthDay('2026-12-31')).toBe('12월 31일');
  });
});

describe('NOTE-10 노트 활동 묶음 문구', () => {
  const bundle: NoteBundle = {
    note_id: 'note-1',
    note_title: '제주 3박 4일',
    actor_names: ['지수', '민호'],
    activity_count: 3,
    last_type: 'commented',
    last_title: null,
  };

  it('PRD 예시: 두 명이 3개 → "지수님 외 1명이 3개 활동", 제목은 노트 이름, 탭하면 노트로', () => {
    expect(noteActivityMessage(bundle)).toEqual({
      title: '제주 3박 4일',
      body: '지수님 외 1명이 3개 활동',
      url: '/notes/note-1',
      tag: 'note-note-1',
    });
  });

  it('한 사람이 여러 개 → "지수님이 2개 활동"', () => {
    expect(noteActivityMessage({ ...bundle, actor_names: ['지수'], activity_count: 2 }).body).toBe('지수님이 2개 활동');
  });

  it('세 명 → 외 2명', () => {
    expect(noteActivityMessage({ ...bundle, actor_names: ['지수', '민호', '하나'], activity_count: 5 }).body).toBe(
      '지수님 외 2명이 5개 활동',
    );
  });

  it('한 사람이 1개만: 무엇을 했는지 보여 준다', () => {
    const one = { ...bundle, actor_names: ['지수'], activity_count: 1 };
    expect(noteActivityMessage({ ...one, last_type: 'item_added', last_title: '성산 일출봉' }).body).toBe(
      '지수님이 항목을 추가했어요: 성산 일출봉',
    );
    expect(noteActivityMessage({ ...one, last_type: 'commented' }).body).toBe('지수님이 댓글을 남겼어요');
  });

  it('이름을 알 수 없으면(탈퇴 등) 개수만', () => {
    expect(noteActivityMessage({ ...bundle, actor_names: null }).body).toBe('새 활동 3개');
  });
});

/**
 * NOTE-04 노트 메모 공동 편집. 기대값(PRD): "마지막 저장이 이김. 저장 시 '수정한 사람 · 시각' 표시.
 * 다른 멤버가 편집 중 저장하면 충돌 토스트 '지수님이 방금 수정했어요' + 최신 내용 불러오기".
 * 서버 판정(conflict·last-write-wins)은 pgTAP 015·통합 테스트가 맡고, 여기서는 화면 흐름을 단언한다.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { MemoEditor } from '../components/memo-editor';
import { changedByOther } from '../memo-state';
import type { MemoSaveResult } from '../notes-request';

const ME = 'me';
const T1 = '2026-12-01T06:00:00.000Z';
const T2 = '2026-12-01T06:05:00.000Z';
const mine = { updatedAt: T1, updatedBy: ME, updatedByName: '나' };
const jisu = { updatedAt: T2, updatedBy: 'jisu', updatedByName: '지수' };

describe('NOTE-04 판정', () => {
  it('편집을 시작한 뒤 다른 사람이 저장했을 때만 true', () => {
    expect(changedByOther(T1, jisu, ME)).toBe(true);
    expect(changedByOther(T1, mine, ME)).toBe(false); // 그대로
    expect(changedByOther(T1, { updatedAt: T2, updatedBy: ME, updatedByName: '나' }, ME)).toBe(false); // 내가 다른 기기에서 저장
    expect(changedByOther(null, { updatedAt: null, updatedBy: null, updatedByName: null }, ME)).toBe(false);
  });
});

describe('NOTE-04 메모 편집 화면', () => {
  function setup(saveResult?: Partial<MemoSaveResult> | 'fail') {
    const saves: [string, string | null][] = [];
    const onSave = async (memo: string, base: string | null) => {
      saves.push([memo, base]);
      if (saveResult === 'fail') return undefined;
      return { memo, savedAt: T2, savedByName: '나', conflict: false, previousByName: null, ...saveResult };
    };
    return { saves, onSave };
  }

  it('수정한 사람·시각을 보여 준다', async () => {
    const { onSave } = setup();
    await render(<MemoEditor memo="렌터카" latest={mine} myId={ME} busy={false} timeZone="Asia/Seoul" onSave={onSave} />);
    expect(screen.getByText(/마지막 수정 나 · 12월 1일 오후 3:00/)).toBeOnTheScreen();
  });

  it('편집 중에 다른 멤버가 저장하면 "지수님이 방금 수정했어요" + [최신 내용 불러오기], 불러오면 최신 내용', async () => {
    const { onSave } = setup();
    const view = await render(<MemoEditor memo="렌터카" latest={mine} myId={ME} busy={false} onSave={onSave} />);
    await fireEvent.changeText(screen.getByLabelText('노트 메모'), '렌터카 + 숙소');
    await view.rerender(<MemoEditor memo="렌터카 예약 완료" latest={jisu} myId={ME} busy={false} onSave={onSave} />);
    expect(screen.getByText('지수님이 방금 수정했어요')).toBeOnTheScreen();
    expect(screen.getByLabelText('노트 메모').props.value).toBe('렌터카 + 숙소'); // 내 입력은 그대로
    await fireEvent.press(screen.getByRole('button', { name: '최신 내용 불러오기' }));
    expect(screen.getByLabelText('노트 메모').props.value).toBe('렌터카 예약 완료');
    expect(screen.queryByText('지수님이 방금 수정했어요')).toBeNull();
  });

  it('편집하지 않을 때 다른 멤버가 저장하면 알림 없이 최신 내용으로 바뀌고, 그 뒤 편집하면 그 시각을 기준(base)으로 저장', async () => {
    const { saves, onSave } = setup();
    const view = await render(<MemoEditor memo="렌터카" latest={mine} myId={ME} busy={false} onSave={onSave} />);
    await view.rerender(<MemoEditor memo="렌터카 예약 완료" latest={jisu} myId={ME} busy={false} onSave={onSave} />);
    expect(screen.getByLabelText('노트 메모').props.value).toBe('렌터카 예약 완료');
    expect(screen.queryByText('지수님이 방금 수정했어요')).toBeNull();
    await fireEvent.changeText(screen.getByLabelText('노트 메모'), '렌터카 예약 완료 + 숙소');
    expect(screen.queryByText('지수님이 방금 수정했어요')).toBeNull(); // 거짓 충돌 없음
    await fireEvent.press(screen.getByRole('button', { name: '메모 저장' }));
    expect(saves).toEqual([['렌터카 예약 완료 + 숙소', T2]]);
  });

  it('저장은 편집을 시작할 때 본 시각(base)과 함께 보내고, 서버가 충돌이라 하면 "내 내용으로 저장했어요"', async () => {
    const { saves, onSave } = setup({ conflict: true, previousByName: '지수' });
    await render(<MemoEditor memo="렌터카" latest={mine} myId={ME} busy={false} onSave={onSave} />);
    await fireEvent.changeText(screen.getByLabelText('노트 메모'), '내가 고침');
    await fireEvent.press(screen.getByRole('button', { name: '메모 저장' }));
    expect(saves).toEqual([['내가 고침', T1]]);
    expect(screen.getByText('지수님이 방금 수정했어요 — 내 내용으로 저장했어요')).toBeOnTheScreen();
  });

  it('경계: 2,001자는 보내지 않고 안내, 저장 실패면 입력을 지우지 않는다', async () => {
    const { saves, onSave } = setup('fail');
    await render(<MemoEditor memo="" latest={mine} myId={ME} busy={false} onSave={onSave} />);
    await fireEvent.changeText(screen.getByLabelText('노트 메모'), '가'.repeat(2001));
    await fireEvent.press(screen.getByRole('button', { name: '메모 저장' }));
    expect(saves).toEqual([]);
    expect(screen.getByText('메모는 2,000자까지예요')).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('노트 메모'), '저장 실패할 내용');
    await fireEvent.press(screen.getByRole('button', { name: '메모 저장' }));
    expect(saves).toHaveLength(1);
    expect(screen.getByLabelText('노트 메모').props.value).toBe('저장 실패할 내용');
  });
});

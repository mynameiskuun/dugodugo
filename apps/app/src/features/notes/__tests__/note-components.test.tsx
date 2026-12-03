/**
 * M7 화면 부품. 기대값(PRD 7.12):
 * NOTE-01 "노트 목록 맨 위에 추가, 바로 상세로" / NOTE-09 카드 "이름, 멤버 아바타, 멤버 수, 항목 수, 마지막 활동 한 줄"
 * NOTE-05 (2) 보관함 상세 "공유 노트에 담기", "같은 원본을 같은 노트에 두 번 담으면 '이미 담긴 항목이에요'" / (3) "직접 추가(제목 필수, 링크 선택)"
 * NOTE-06 좋아요 토글, NOTE-07 빼기
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { AddItemForm } from '../components/add-item-form';
import { AddToNote } from '../components/add-to-note';
import { NoteItemRow } from '../components/note-item-row';
import { NoteListView, type NoteListViewProps } from '../components/note-list-view';
import type { NoteItem, NoteSummary } from '../notes-request';

const note = (over: Partial<NoteSummary> = {}): NoteSummary => ({
  id: 'n1',
  title: '제주 3박 4일',
  my_role: 'owner',
  member_count: 2,
  item_count: 3,
  members: [
    { user_id: 'u1', display_name: '소유자', avatar_color: '#208AEF' },
    { user_id: 'u2', display_name: '지수', avatar_color: '#E5484D' },
  ],
  last_activity: { type: 'commented', actor_name: '지수', payload: { title: '흑돼지 맛집' }, created_at: '2026-12-01T00:00:00Z' },
  last_activity_at: '2026-12-01T00:00:00Z',
  ...over,
});

describe('NOTE-01·09 노트 목록', () => {
  async function renderList(over: Partial<NoteListViewProps> = {}) {
    const calls = { created: [] as string[], opened: [] as string[] };
    await render(
      <NoteListView
        notes={[note()]}
        loading={false}
        loadError={false}
        busy={false}
        error={null}
        onCreate={async (t) => (calls.created.push(t), true)}
        onOpen={(id) => void calls.opened.push(id)}
        onRetry={() => {}}
        {...over}
      />,
    );
    return calls;
  }

  it('카드: 이름·소유자 표시·멤버 아바타·멤버 수·항목 수·마지막 활동 한 줄, 누르면 상세', async () => {
    const calls = await renderList();
    expect(screen.getByText('멤버 2명 · 항목 3개')).toBeOnTheScreen();
    expect(screen.getByText("지수님이 '흑돼지 맛집'에 댓글을 남겼어요")).toBeOnTheScreen();
    expect(screen.getByLabelText('지수')).toBeOnTheScreen(); // 아바타
    await fireEvent.press(screen.getByRole('button', { name: '제주 3박 4일, 멤버 2명, 항목 3개' }));
    expect(calls.opened).toEqual(['n1']);
  });

  it('만들기: [새 공유 노트]를 눌러야 이름 칸이 열린다, 이름을 다듬어 요청하고 성공하면 칸을 닫는다, 31자는 요청하지 않고 안내', async () => {
    const calls = await renderList();
    expect(screen.queryByLabelText('새 노트 이름')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: '새 공유 노트' }));
    await fireEvent.changeText(screen.getByLabelText('새 노트 이름'), '가'.repeat(31));
    await fireEvent.press(screen.getByRole('button', { name: '노트 만들기' }));
    expect(screen.getByRole('alert')).toHaveTextContent('노트 이름은 30자까지예요');
    expect(calls.created).toEqual([]);
    await fireEvent.changeText(screen.getByLabelText('새 노트 이름'), '  부산 여행 ');
    await fireEvent.press(screen.getByRole('button', { name: '노트 만들기' }));
    expect(calls.created).toEqual(['부산 여행']);
    expect(screen.queryByLabelText('새 노트 이름')).toBeNull();
  });

  it('노트가 없으면 안내, 불러오기 실패면 다시 시도', async () => {
    await renderList({ notes: [] });
    expect(screen.getByText('함께 고를 노트를 만들고 친구를 초대해 보세요')).toBeOnTheScreen();
    await renderList({ notes: [], loadError: true });
    expect(screen.getByText('노트를 불러오지 못했어요')).toBeOnTheScreen();
  });
});

describe('NOTE-05 (2) 공유 노트에 담기', () => {
  it('제목 없는(pending) 항목은 담을 수 없다고 알리고 버튼이 막힌다', async () => {
    await render(<AddToNote hasTitle={false} notes={[note()]} loading={false} onPick={async () => null} />);
    expect(screen.getByRole('button', { name: '공유 노트에 담기' })).toBeDisabled();
    expect(screen.getByText('제목을 입력해야 공유 노트에 담을 수 있어요')).toBeOnTheScreen();
  });

  it('노트를 고르면 담고 "OO에 담았어요", 같은 원본이면 "이미 담긴 항목이에요"', async () => {
    const picked: string[] = [];
    let result: 'duplicate_item' | null = null;
    await render(<AddToNote hasTitle notes={[note()]} loading={false} onPick={async (id) => (picked.push(id), result)} />);
    await fireEvent.press(screen.getByRole('button', { name: '공유 노트에 담기' }));
    await fireEvent.press(screen.getByRole('button', { name: '제주 3박 4일에 담기' }));
    expect(picked).toEqual(['n1']);
    expect(screen.getByRole('alert')).toHaveTextContent("'제주 3박 4일'에 담았어요");
    result = 'duplicate_item';
    await fireEvent.press(screen.getByRole('button', { name: '공유 노트에 담기' }));
    await fireEvent.press(screen.getByRole('button', { name: '제주 3박 4일에 담기' }));
    expect(screen.getByRole('alert')).toHaveTextContent('이미 담긴 항목이에요');
  });

  it('노트가 하나도 없으면 먼저 만들라고 안내', async () => {
    await render(<AddToNote hasTitle notes={[]} loading={false} onPick={async () => null} />);
    await fireEvent.press(screen.getByRole('button', { name: '공유 노트에 담기' }));
    expect(screen.getByText('아직 공유 노트가 없어요. 공유 노트 탭에서 먼저 만들어 주세요')).toBeOnTheScreen();
  });
});

describe('NOTE-05 (3) 직접 추가', () => {
  it('제목 필수, 링크는 정규화해 플랫폼과 함께, 성공하면 칸을 비운다', async () => {
    const added: unknown[] = [];
    await render(<AddItemForm busy={false} onAdd={async (i) => (added.push(i), true)} />);
    await fireEvent.press(screen.getByRole('button', { name: '항목 추가' }));
    expect(screen.getByRole('alert')).toHaveTextContent('제목을 입력해 주세요');
    await fireEvent.changeText(screen.getByLabelText('추가할 항목 제목'), ' 흑돼지 맛집 ');
    await fireEvent.changeText(screen.getByLabelText('추가할 항목 링크'), 'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2');
    await fireEvent.press(screen.getByRole('button', { name: '항목 추가' }));
    expect(added).toEqual([{ title: '흑돼지 맛집', url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/', platform: 'instagram' }]);
    expect(screen.getByLabelText('추가할 항목 제목').props.value).toBe('');
  });

  it('링크 없이도 추가, 링크 같지 않은 글이면 막는다, 실패하면 입력 유지', async () => {
    const added: unknown[] = [];
    await render(<AddItemForm busy={false} onAdd={async (i) => (added.push(i), false)} />);
    await fireEvent.changeText(screen.getByLabelText('추가할 항목 제목'), '렌터카');
    await fireEvent.changeText(screen.getByLabelText('추가할 항목 링크'), '링크 아님');
    await fireEvent.press(screen.getByRole('button', { name: '항목 추가' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/링크를 찾지 못했어요/);
    await fireEvent.changeText(screen.getByLabelText('추가할 항목 링크'), '');
    await fireEvent.press(screen.getByRole('button', { name: '항목 추가' }));
    expect(added).toEqual([{ title: '렌터카', url: null, platform: null }]);
    expect(screen.getByLabelText('추가할 항목 제목').props.value).toBe('렌터카');
  });
});

describe('NOTE-06·07 항목 줄', () => {
  const item: NoteItem = {
    id: 'i1',
    title: '흑돼지 맛집',
    url: null,
    platform: 'youtube',
    shots: [],
    category_name: '맛집',
    source_item_id: null,
    added_by: 'u2',
    created_at: '2026-12-01T00:00:00Z',
    like_user_ids: ['u2'],
    comment_count: 3,
  };

  it('좋아요는 내가 눌렀는지로 토글 방향이 정해지고, 수·댓글 수·카테고리·플랫폼을 보여 준다', async () => {
    const likes: boolean[] = [];
    const view = await render(<NoteItemRow item={item} myId="u1" busy={false} onOpen={() => {}} onToggleLike={(l) => likes.push(l)} onRemove={() => {}} />);
    expect(screen.getByText('맛집 · YouTube')).toBeOnTheScreen();
    expect(screen.getByText('댓글 3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '흑돼지 맛집 좋아요, 1명' }));
    await view.rerender(<NoteItemRow item={{ ...item, like_user_ids: ['u2', 'u1'] }} myId="u1" busy={false} onOpen={() => {}} onToggleLike={(l) => likes.push(l)} onRemove={() => {}} />);
    await fireEvent.press(screen.getByRole('button', { name: '흑돼지 맛집 좋아요 취소, 2명' }));
    expect(likes).toEqual([true, false]);
  });

  it('빼기는 누구나 (확인 창은 화면이 띄운다)', async () => {
    let removed = 0;
    await render(<NoteItemRow item={item} myId="u1" busy={false} onOpen={() => {}} onToggleLike={() => {}} onRemove={() => void removed++} />);
    await fireEvent.press(screen.getByRole('button', { name: '흑돼지 맛집 빼기' }));
    expect(removed).toBe(1);
  });
});

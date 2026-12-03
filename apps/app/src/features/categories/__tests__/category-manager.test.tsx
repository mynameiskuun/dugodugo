/**
 * CAT-02 카테고리 관리 화면 (CategoryManager). 서버 호출은 화면 밖(use-category-manager → 실제 Supabase 통합 테스트)이고,
 * 여기서는 화면이 규칙을 먼저 알려 주는지, 무엇을 요청하는지(결과 목록)를 단언한다.
 * 기대값: PRD 7장 CAT-02 "이름 1~10자, 중복 불가, 최대 30개. 삭제 시 해당 아이템은 미분류로".
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { CategoryManager, type CategoryManagerProps } from '../components/category-manager';

const cats = (names: string[]) => names.map((name, i) => ({ id: `c${i}`, name, sort_order: i }));

// 30개 행을 여러 번 그리는 테스트가 있어, 다른 테스트와 함께 돌 때 기본 5초를 넘긴 적이 있다 (2026-12-01)
jest.setTimeout(20_000);

async function renderManager(over: Partial<CategoryManagerProps> = {}) {
  const calls = { add: [] as string[], rename: [] as [string, string][], del: [] as string[], move: [] as [string, number][], reorder: [] as string[][] };
  const props: CategoryManagerProps = {
    categories: cats(['여행', '맛집', '기타']),
    itemCounts: new Map([['c1', 3]]),
    busy: false,
    error: null,
    onAdd: async (n) => (calls.add.push(n), true),
    onRename: async (id, n) => (calls.rename.push([id, n]), true),
    onDelete: (id) => void calls.del.push(id),
    onMove: (id, d) => void calls.move.push([id, d]),
    onReorder: async (ids) => void calls.reorder.push([...ids]),
    ...over,
  };
  await render(<CategoryManager {...props} />);
  return calls;
}

describe('CAT-02 카테고리 관리 화면', () => {
  it('추가: 앞뒤 공백을 지운 이름으로 요청하고 입력칸을 비운다', async () => {
    const calls = await renderManager();
    await fireEvent.changeText(screen.getByLabelText('새 카테고리 이름'), '  운동 ');
    await fireEvent.press(screen.getByRole('button', { name: '카테고리 추가' }));
    expect(calls.add).toEqual(['운동']);
    expect(screen.getByLabelText('새 카테고리 이름').props.value).toBe('');
  });

  it('추가 거부: 중복·11자·빈 이름은 요청하지 않고 이유를 알린다', async () => {
    const calls = await renderManager();
    for (const [name, msg] of [
      ['맛집', /같은 이름의 카테고리가 있어요/],
      ['가'.repeat(11), /10자까지/],
      ['  ', /이름을 입력해 주세요/],
    ] as const) {
      await fireEvent.changeText(screen.getByLabelText('새 카테고리 이름'), name);
      await fireEvent.press(screen.getByRole('button', { name: '카테고리 추가' }));
      expect(screen.getByRole('alert')).toHaveTextContent(msg);
    }
    expect(calls.add).toEqual([]);
  });

  it('경계: 29개면 추가 가능, 30개면 추가 칸·버튼이 막히고 개수 30/30', async () => {
    const calls29 = await renderManager({ categories: cats(Array.from({ length: 29 }, (_, i) => `칸${i}`)) });
    expect(screen.getByRole('button', { name: '카테고리 추가' })).toBeEnabled();
    await fireEvent.changeText(screen.getByLabelText('새 카테고리 이름'), '서른');
    await fireEvent.press(screen.getByRole('button', { name: '카테고리 추가' }));
    expect(calls29.add).toEqual(['서른']);

    await renderManager({ categories: cats(Array.from({ length: 30 }, (_, i) => `칸${i}`)) });
    expect(screen.getByText('30/30')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: '카테고리 추가' })).toBeDisabled();
    expect(screen.getByLabelText('새 카테고리 이름').props.editable).toBe(false);
  });

  it('서버가 추가를 거부하면(onAdd false) 입력한 이름을 지우지 않는다', async () => {
    await renderManager({ onAdd: async () => false });
    await fireEvent.changeText(screen.getByLabelText('새 카테고리 이름'), '운동');
    await fireEvent.press(screen.getByRole('button', { name: '카테고리 추가' }));
    expect(screen.getByLabelText('새 카테고리 이름').props.value).toBe('운동');
  });

  it('이름 변경이 서버에서 실패하면 편집 칸을 유지한다', async () => {
    await renderManager({ onRename: async () => false });
    await fireEvent.press(screen.getByRole('button', { name: '여행 이름 변경' }));
    await fireEvent.changeText(screen.getByLabelText('여행 새 이름'), '해외여행');
    await fireEvent.press(screen.getByRole('button', { name: '여행 이름 저장' }));
    expect(screen.getByLabelText('여행 새 이름').props.value).toBe('해외여행');
  });

  it('바꾸지 않은 이름으로 저장하면 요청 없이 편집을 닫는다', async () => {
    const calls = await renderManager();
    await fireEvent.press(screen.getByRole('button', { name: '여행 이름 변경' }));
    await fireEvent.press(screen.getByRole('button', { name: '여행 이름 저장' }));
    expect(calls.rename).toEqual([]);
    expect(screen.queryByLabelText('여행 새 이름')).toBeNull();
  });

  it('이름 변경: 새 이름으로 요청, 다른 카테고리와 같은 이름이면 요청하지 않음', async () => {
    const calls = await renderManager();
    await fireEvent.press(screen.getByRole('button', { name: '여행 이름 변경' }));
    await fireEvent.changeText(screen.getByLabelText('여행 새 이름'), '맛집');
    await fireEvent.press(screen.getByRole('button', { name: '여행 이름 저장' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/같은 이름/);
    await fireEvent.changeText(screen.getByLabelText('여행 새 이름'), '해외여행');
    await fireEvent.press(screen.getByRole('button', { name: '여행 이름 저장' }));
    expect(calls.rename).toEqual([['c0', '해외여행']]);
  });

  it('삭제: 확인 창에 미분류로 남을 항목 수를 보여 주고, 확인해야 요청한다', async () => {
    const calls = await renderManager();
    await fireEvent.press(screen.getByRole('button', { name: '맛집 삭제' }));
    expect(screen.getByText('이 카테고리의 항목 3개는 미분류로 남아요')).toBeOnTheScreen();
    expect(calls.del).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
    expect(calls.del).toEqual(['c1']);
  });

  it('삭제 확인에서 [취소]하면 요청하지 않는다, 항목이 없는 카테고리는 그렇게 알린다', async () => {
    const calls = await renderManager();
    await fireEvent.press(screen.getByRole('button', { name: '여행 삭제' }));
    expect(screen.getByText('이 카테고리에 담긴 항목은 없어요')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '취소' }));
    expect(calls.del).toEqual([]);
  });

  it('순서(화면 낭독기): 맨 위에는 "위로 이동", 맨 아래에는 "아래로 이동"이 없다. 동작하면 한 칸 옮긴다', async () => {
    const calls = await renderManager();
    const actions = (name: string) => screen.getByLabelText(new RegExp(`^${name} 순서 바꾸기`)).props.accessibilityActions.map((a: { name: string }) => a.name);
    expect(actions('여행')).toEqual(['moveDown']);
    expect(actions('맛집')).toEqual(['moveUp', 'moveDown']);
    expect(actions('기타')).toEqual(['moveUp']);
    await fireEvent(screen.getByLabelText(/^맛집 순서 바꾸기/), 'accessibilityAction', { nativeEvent: { actionName: 'moveUp' } });
    expect(calls.move).toEqual([['c1', -1]]);
    expect(calls.reorder).toEqual([]);
  });

  it('순서: 저장 중(busy)에는 옮기지 않는다', async () => {
    const calls = await renderManager({ busy: true });
    await fireEvent(screen.getByLabelText(/^맛집 순서 바꾸기/), 'accessibilityAction', { nativeEvent: { actionName: 'moveDown' } });
    expect(calls.move).toEqual([]);
  });

  it('서버가 거부한 이유(다른 기기에서 바뀜)를 보여 준다', async () => {
    await renderManager({ error: 'changed' });
    expect(screen.getByRole('alert')).toHaveTextContent(/다른 기기에서 카테고리가 바뀌었어요/);
  });
});

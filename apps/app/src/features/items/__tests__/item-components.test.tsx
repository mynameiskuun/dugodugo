import { fireEvent, render, screen } from '@testing-library/react-native';

import { DeleteItemButton } from '../components/delete-item-button';
import { ItemForm, type ItemFormValues } from '../components/item-form';
import { PendingBanner } from '../components/pending-banner';
import type { Category } from '../types';

// 기대값 출처: PRD ITEM-01 "제목(필수, 1~60자) … 공백만 입력 시 미입력", "메모(0~500자)", "카테고리(선택 1개)",
// ITEM-02 "제목 없는 아이템 = pending", ITEM-04 "N>0일 때만 표시", ITEM-07 "확인 시트 후 삭제",
// M2 완료 기준 "수동 URL 붙여넣기로 저장".

const categories: Category[] = [
  { id: 'c-travel', name: '여행', sort_order: 0 },
  { id: 'c-food', name: '맛집', sort_order: 2 },
];

async function renderForm(withLink = false) {
  const submitted: ItemFormValues[] = [];
  await render(<ItemForm withLink={withLink} categories={categories} submitLabel="저장" onSubmit={(v) => submitted.push(v)} />);
  return submitted;
}

const save = () => fireEvent.press(screen.getByRole('button', { name: '저장' }));

describe('ITEM-01 입력 폼 검증', () => {
  it('제목 61자는 저장되지 않고 안내 문구가 보인다 (서버에서 버려져 조용히 사라지는 것 방지)', async () => {
    const submitted = await renderForm();
    await fireEvent.changeText(screen.getByLabelText('제목'), '가'.repeat(61));
    await save();
    expect(submitted).toEqual([]);
    expect(screen.getByRole('alert')).toHaveTextContent('제목은 60자까지 입력할 수 있어요');
  });

  it('제목 60자는 저장된다', async () => {
    const submitted = await renderForm();
    await fireEvent.changeText(screen.getByLabelText('제목'), '가'.repeat(60));
    await save();
    expect(submitted).toEqual([{ title: '가'.repeat(60), categoryId: null, memo: null, link: undefined }]);
  });

  it('ITEM-02: 제목을 공백만 입력하면 제목 없음(null)으로 저장된다', async () => {
    const submitted = await renderForm();
    await fireEvent.changeText(screen.getByLabelText('제목'), '   ');
    await save();
    expect(submitted).toEqual([{ title: null, categoryId: null, memo: null, link: undefined }]);
  });

  it('메모 501자는 저장되지 않는다', async () => {
    const submitted = await renderForm();
    await fireEvent.changeText(screen.getByLabelText('메모'), '가'.repeat(501));
    await save();
    expect(submitted).toEqual([]);
    expect(screen.getByRole('alert')).toHaveTextContent('메모는 500자까지 입력할 수 있어요');
  });

  it('카테고리는 하나만 선택되고, 다시 누르면 해제된다', async () => {
    const submitted = await renderForm();
    await fireEvent.press(screen.getByRole('button', { name: '여행' }));
    await fireEvent.press(screen.getByRole('button', { name: '맛집' }));
    await save();
    await fireEvent.press(screen.getByRole('button', { name: '맛집' }));
    await save();
    expect(submitted.map((v) => v.categoryId)).toEqual(['c-food', null]);
  });
});

describe('링크 붙여넣기로 저장 (M2 완료 기준)', () => {
  it('링크가 없으면 저장되지 않는다', async () => {
    const submitted = await renderForm(true);
    await fireEvent.changeText(screen.getByLabelText('링크'), '그냥 메모만 붙여넣음');
    await save();
    expect(submitted).toEqual([]);
    expect(screen.getByRole('alert')).toHaveTextContent(/링크를 찾지 못했어요/);
  });

  it('붙여넣은 링크는 정규화·플랫폼 판별 결과로 넘어간다 (NORM 적용)', async () => {
    const submitted = await renderForm(true);
    await fireEvent.changeText(screen.getByLabelText('링크'), 'https://youtu.be/dQw4w9WgXcQ?si=abc');
    await fireEvent.changeText(screen.getByLabelText('제목'), '제주 카페');
    await save();
    expect(submitted).toHaveLength(1);
    expect(submitted[0].link).toMatchObject({
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      urlRaw: 'https://youtu.be/dQw4w9WgXcQ?si=abc',
      platform: 'youtube',
      isClosed: false,
    });
  });
});

describe('ITEM-04 PendingBanner', () => {
  it('N>0이면 문구에 개수를 보여준다', async () => {
    await render(<PendingBanner count={3} />);
    expect(screen.getByText('제목을 입력해야 검색되는 항목이 3개 있어요')).toBeOnTheScreen();
  });

  it('N=0이면 표시하지 않는다', async () => {
    await render(<PendingBanner count={0} />);
    expect(screen.queryByText(/제목을 입력해야 검색되는/)).toBeNull();
  });
});

describe('ITEM-07 삭제 확인 시트', () => {
  it('삭제를 눌러도 바로 지우지 않고 확인 시트를 띄운다', async () => {
    const onDelete = jest.fn();
    await render(<DeleteItemButton onDelete={onDelete} />);
    await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByText('이 항목을 삭제할까요?')).toBeOnTheScreen();
  });

  it('확인 시트에서 취소하면 삭제하지 않는다', async () => {
    const onDelete = jest.fn();
    await render(<DeleteItemButton onDelete={onDelete} />);
    await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
    await fireEvent.press(screen.getByRole('button', { name: '취소' }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText('이 항목을 삭제할까요?')).toBeNull();
  });

  it('확인 시트 바깥을 눌러 닫으면 삭제하지 않는다 (공용 시트의 닫기 기본값 = 취소)', async () => {
    const onDelete = jest.fn();
    await render(<DeleteItemButton onDelete={onDelete} />);
    await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
    await fireEvent.press(screen.getByLabelText('닫기'));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByText('이 항목을 삭제할까요?')).toBeNull();
  });

  it('확인 시트에서 삭제하기를 누르면 한 번 삭제한다', async () => {
    const onDelete = jest.fn();
    await render(<DeleteItemButton onDelete={onDelete} />);
    await fireEvent.press(screen.getByRole('button', { name: '삭제' }));
    await fireEvent.press(screen.getByRole('button', { name: '삭제하기' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
  });
});

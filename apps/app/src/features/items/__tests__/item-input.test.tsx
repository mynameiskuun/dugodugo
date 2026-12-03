import { fireEvent, render, screen } from '@testing-library/react-native';

import { DuplicateDialog } from '@/features/share/components/duplicate-dialog';

import { ItemInput } from '../components/item-input';
import type { ItemFormValues } from '../components/item-form';
import type { Category } from '../types';

// 기대값 출처: 부록 B "입력 화면 제목: 어떤 게시물인지 직접 기록해 주세요",
// "폐쇄형 안내: {플랫폼} 게시물은 두고두고가 내용을 읽지 않아요. 내가 적은 제목·카테고리·메모로 나중에 찾을 수 있어요.",
// "나중에 하기 (제목이 없으면 검색되지 않아요)", ITEM-03 "진행 표시 '1/3'", ITEM-01 "공백만 입력 시 미입력",
// SHARE-09 "'이미 저장한 게시물이에요' + [그래도 저장] [기존 항목 열기]".

const categories: Category[] = [{ id: 'c-food', name: '맛집', sort_order: 2 }];
const closedItem = {
  id: 'i1',
  url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/',
  url_raw: 'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2',
  platform: 'instagram',
  is_closed: true,
  title: null,
  category_id: null,
  memo: '성수 카페',
};

async function renderInput(over: Partial<Parameters<typeof ItemInput>[0]> = {}) {
  const completed: ItemFormValues[] = [];
  let later = 0;
  await render(
    <ItemInput
      item={closedItem}
      categories={categories}
      onComplete={(v) => completed.push(v)}
      onLater={() => (later += 1)}
      {...over}
    />,
  );
  return { completed, later: () => later };
}

describe('SHARE-06 S-INPUT 정보 입력 화면', () => {
  it('SHARE-06·부록 B: 제목 문구와 폐쇄형 안내(플랫폼명 포함)가 보인다', async () => {
    await renderInput();
    expect(screen.getByRole('header')).toHaveTextContent('어떤 게시물인지 직접 기록해 주세요');
    expect(
      screen.getByText('Instagram 게시물은 두고두고가 내용을 읽지 않아요. 내가 적은 제목·카테고리·메모로 나중에 찾을 수 있어요.'),
    ).toBeOnTheScreen();
  });

  it('부록 B: 개방형 게시물에는 폐쇄형 안내가 없다', async () => {
    await renderInput({ item: { ...closedItem, platform: 'youtube', is_closed: false, url: 'https://www.youtube.com/watch?v=a' } });
    expect(screen.queryByText(/두고두고가 내용을 읽지 않아요/)).toBeNull();
  });

  it('NORM-01: 공유 텍스트에서 만든 메모 초깃값이 메모 칸에 들어 있다 (NORM-01)', async () => {
    await renderInput();
    expect(screen.getByLabelText('메모').props.value).toBe('성수 카페');
  });

  it('ITEM-01: 제목·카테고리를 넣고 [완료]하면 그 값으로 완료된다', async () => {
    const { completed } = await renderInput();
    await fireEvent.changeText(screen.getByLabelText('제목'), '  성수 소금빵  ');
    await fireEvent.press(screen.getByRole('button', { name: '맛집' }));
    await fireEvent.press(screen.getByRole('button', { name: '완료' }));
    expect(completed).toEqual([{ title: '성수 소금빵', categoryId: 'c-food', memo: '성수 카페', link: undefined }]);
  });

  it('ITEM-01: 공백만 입력하고 완료하면 제목 없음 그대로(pending 유지)', async () => {
    const { completed } = await renderInput();
    await fireEvent.changeText(screen.getByLabelText('제목'), '   ');
    await fireEvent.press(screen.getByRole('button', { name: '완료' }));
    expect(completed.map((v) => v.title)).toEqual([null]);
  });

  it('ITEM-01 경계: 제목 61자는 완료되지 않는다', async () => {
    const { completed } = await renderInput();
    await fireEvent.changeText(screen.getByLabelText('제목'), '가'.repeat(61));
    await fireEvent.press(screen.getByRole('button', { name: '완료' }));
    expect(completed).toEqual([]);
  });

  it("SHARE-06: '나중에 하기 (제목이 없으면 검색되지 않아요)'를 누르면 입력 없이 나간다", async () => {
    const { completed, later } = await renderInput();
    await fireEvent.press(screen.getByRole('button', { name: '나중에 하기 (제목이 없으면 검색되지 않아요)' }));
    expect(later()).toBe(1);
    expect(completed).toEqual([]);
  });

  it('ITEM-03: 게이트에서는 진행 표시 1/3이 보이고, 그 외 진입에는 없다', async () => {
    await renderInput({ progress: { current: 1, total: 3 } });
    expect(screen.getByLabelText('3개 중 1번째')).toHaveTextContent('1/3');
    await renderInput({ progress: null });
    expect(screen.queryByLabelText(/개 중/)).toBeNull();
  });
});

describe('PREVIEW-01 제목 초깃값 제안 (개방형 og 제목은 입력 칸의 초깃값으로만)', () => {
  const openItem = {
    ...closedItem,
    url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    url_raw: 'https://youtu.be/dQw4w9WgXcQ',
    platform: 'youtube',
    is_closed: false,
    memo: null,
  };
  const suggestion = 'Rick Astley - Never Gonna Give You Up';

  it('제목 칸이 og 제목으로 채워지고 안내가 보인다', async () => {
    await renderInput({ item: { ...openItem, og_title_suggestion: suggestion } });
    expect(screen.getByLabelText('제목').props.value).toBe(suggestion);
    expect(screen.getByText('링크에서 가져온 제목이에요. 고쳐서 저장할 수 있어요')).toBeOnTheScreen();
  });

  it('[완료]를 눌러야 제안이 제목이 된다', async () => {
    const { completed } = await renderInput({ item: { ...openItem, og_title_suggestion: suggestion } });
    await fireEvent.press(screen.getByRole('button', { name: '완료' }));
    expect(completed.map((v) => v.title)).toEqual([suggestion]);
  });

  it('[나중에 하기]면 제안은 저장되지 않는다 (제목 없는 채 남음)', async () => {
    const { completed, later } = await renderInput({ item: { ...openItem, og_title_suggestion: suggestion } });
    await fireEvent.press(screen.getByRole('button', { name: '나중에 하기 (제목이 없으면 검색되지 않아요)' }));
    expect(later()).toBe(1);
    expect(completed).toEqual([]);
  });

  it('60자가 넘는 og 제목은 60자로 잘라 제안한다 (ITEM-01)', async () => {
    await renderInput({ item: { ...openItem, og_title_suggestion: '가'.repeat(80) } });
    expect(screen.getByLabelText('제목').props.value).toBe('가'.repeat(60));
  });

  it('제안이 화면을 연 뒤에 도착하면, 칸을 건드리지 않았을 때만 채운다', async () => {
    const props = { categories, onComplete: () => {}, onLater: () => {} };
    const { rerender } = await render(<ItemInput item={openItem} {...props} />);
    expect(screen.getByLabelText('제목').props.value).toBe('');
    await rerender(<ItemInput item={{ ...openItem, og_title_suggestion: suggestion }} {...props} />);
    expect(screen.getByLabelText('제목').props.value).toBe(suggestion);
  });

  it('사용자가 먼저 입력했으면 늦게 도착한 제안이 덮어쓰지 않는다', async () => {
    const props = { categories, onComplete: () => {}, onLater: () => {} };
    const { rerender } = await render(<ItemInput item={openItem} {...props} />);
    await fireEvent.changeText(screen.getByLabelText('제목'), '내가 쓴 제목');
    await rerender(<ItemInput item={{ ...openItem, og_title_suggestion: suggestion }} {...props} />);
    expect(screen.getByLabelText('제목').props.value).toBe('내가 쓴 제목');
  });

  it('제안을 지우고 완료하면 제목 없음(pending) 그대로 — 다시 채우지 않는다', async () => {
    const { completed } = await renderInput({ item: { ...openItem, og_title_suggestion: suggestion } });
    await fireEvent.changeText(screen.getByLabelText('제목'), '');
    expect(screen.getByLabelText('제목').props.value).toBe('');
    await fireEvent.press(screen.getByRole('button', { name: '완료' }));
    expect(completed.map((v) => v.title)).toEqual([null]);
  });

  it('이미 저장된 제목이 있으면 제안보다 저장된 제목이 우선이고 안내도 없다', async () => {
    await renderInput({ item: { ...openItem, title: '내 제목', og_title_suggestion: suggestion } });
    expect(screen.getByLabelText('제목').props.value).toBe('내 제목');
    expect(screen.queryByText(/링크에서 가져온 제목/)).toBeNull();
  });

  it('RULE-01: 폐쇄형에는 og 제목을 제안하지 않는다 (값이 섞여 들어와도)', async () => {
    await renderInput({ item: { ...closedItem, og_title_suggestion: '섞여 들어온 값' } });
    expect(screen.getByLabelText('제목').props.value).toBe('');
    expect(screen.queryByText(/링크에서 가져온 제목/)).toBeNull();
  });
});

describe('PRD 12장 공유 결과 안내', () => {
  it('"10장까지 저장돼요" 안내가 S-INPUT에 보인다', async () => {
    await renderInput({ notice: '10장까지 저장돼요' });
    expect(screen.getByRole('alert')).toHaveTextContent('10장까지 저장돼요');
  });
  it('안내가 없으면 보이지 않는다', async () => {
    await renderInput({ notice: null });
    expect(screen.queryByText('10장까지 저장돼요')).toBeNull();
  });
});

describe('SHARE-09 중복 확인 시트', () => {
  async function renderDialog() {
    const chosen: string[] = [];
    await render(
      <DuplicateDialog visible onSaveAnyway={() => chosen.push('save')} onOpenExisting={() => chosen.push('open')} />,
    );
    return chosen;
  }

  it('문구와 두 선택지가 보이고, 각 버튼이 해당 선택으로 이어진다', async () => {
    const chosen = await renderDialog();
    expect(screen.getByText('이미 저장한 게시물이에요')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '그래도 저장' }));
    await fireEvent.press(screen.getByRole('button', { name: '기존 항목 열기' }));
    expect(chosen).toEqual(['save', 'open']);
  });

  it('공유 수신에서는 바깥을 눌러도 아무것도 고르지 않는다 (둘 중 하나를 골라야 한다)', async () => {
    const chosen = await renderDialog();
    await fireEvent.press(screen.getByLabelText('닫기'));
    expect(chosen).toEqual([]);
  });
});

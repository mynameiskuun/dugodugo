import { fireEvent, render, screen } from '@testing-library/react-native';

import { ItemForm, type ItemFormValues } from '../components/item-form';

// 기대값 출처: web-mvp 1장 SHARE-01 웹 대체 "iPhone: 링크 복사 → 앱에서 붙여넣기", CLIP-01 웹 대체 "[붙여넣기] 버튼",
// NORM-02 정규화 표(Instagram query 제거). 브라우저 클립보드 API만 바꿔 끼운다 (DB·RLS와 무관한 브라우저 경계).

let mockClipboard: { supported: boolean; text: string | null } = { supported: true, text: null };
jest.mock('@/lib/clipboard', () => ({
  canReadClipboard: () => mockClipboard.supported,
  readClipboardText: async () => mockClipboard.text,
}));

async function renderForm() {
  const submitted: ItemFormValues[] = [];
  await render(<ItemForm withLink categories={[]} submitLabel="저장" onSubmit={(v) => submitted.push(v)} />);
  return submitted;
}

describe('SHARE-01 웹 대체: 링크 칸 [붙여넣기]', () => {
  it('누르면 복사한 링크가 링크 칸에 들어가고, 저장하면 정규화 URL로 넘어간다', async () => {
    mockClipboard = { supported: true, text: 'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2' };
    const submitted = await renderForm();
    await fireEvent.press(screen.getByRole('button', { name: '클립보드에서 붙여넣기' }));
    expect(screen.getByLabelText('링크').props.value).toBe('https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2');
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(submitted[0]?.link?.url).toBe('https://www.instagram.com/reel/C9xR2mKp7Ab/');
  });

  it('클립보드가 비었거나 읽기를 거부하면 안내 문구를 띄우고 링크 칸은 그대로', async () => {
    for (const text of ['', null]) {
      mockClipboard = { supported: true, text };
      await renderForm();
      await fireEvent.press(screen.getByRole('button', { name: '클립보드에서 붙여넣기' }));
      expect(screen.getByRole('alert')).toHaveTextContent(/클립보드를 읽지 못했어요/);
      expect(screen.getByLabelText('링크').props.value).toBe('');
    }
  });

  it('클립보드 API가 없는 브라우저에서는 버튼을 보이지 않는다', async () => {
    mockClipboard = { supported: false, text: null };
    await renderForm();
    expect(screen.queryByRole('button', { name: '클립보드에서 붙여넣기' })).toBeNull();
  });
});

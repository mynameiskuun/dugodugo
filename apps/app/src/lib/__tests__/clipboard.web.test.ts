import { canReadClipboard, readClipboardText } from '../clipboard.web';

// 기대값 출처: web-mvp 1장 "iPhone: 링크 복사 → 앱에서 붙여넣기", "CLIP-01 자동 감지 불가(권한 팝업) → [붙여넣기] 버튼",
// RULE-07(자동 캡처 금지) — 클립보드는 사용자가 버튼을 누를 때만 읽는다.

describe('SHARE-01 웹 대체(iPhone 붙여넣기) 클립보드 읽기', () => {
  it('복사한 링크 텍스트를 그대로 돌려준다', async () => {
    const nav = { clipboard: { readText: async () => 'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2' } };
    expect(canReadClipboard(nav)).toBe(true);
    await expect(readClipboardText(nav)).resolves.toBe('https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2');
  });

  it('사용자가 붙여넣기를 거부하면 null (예외가 새지 않는다)', async () => {
    const nav = { clipboard: { readText: () => Promise.reject(new Error('NotAllowedError')) } };
    await expect(readClipboardText(nav)).resolves.toBeNull();
  });

  it('클립보드가 비어 있으면 빈 문자열 — 폼이 안내 문구를 띄운다 (item-form-paste.test.tsx)', async () => {
    await expect(readClipboardText({ clipboard: { readText: async () => '' } })).resolves.toBe('');
  });

  it('클립보드 API가 없는 브라우저에서는 버튼을 보이지 않는다', async () => {
    expect(canReadClipboard({})).toBe(false);
    expect(canReadClipboard(undefined)).toBe(false);
    await expect(readClipboardText({})).resolves.toBeNull();
  });
});

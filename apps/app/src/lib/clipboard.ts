/**
 * 클립보드 읽기 (iPhone 웹: 링크 복사 → 앱에서 붙여넣기). 사용자가 버튼을 누를 때만 읽는다.
 * 네이티브는 CLIP-01 구현 시(expo-clipboard) 채운다. 웹 구현은 clipboard.web.ts.
 */
export const canReadClipboard = (): boolean => false;

export async function readClipboardText(): Promise<string | null> {
  return null;
}

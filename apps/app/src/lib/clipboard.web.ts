/** 웹 클립보드 읽기. 사용자 동작(버튼) 안에서만 호출한다 — 브라우저가 붙여넣기 확인을 띄울 수 있다 */
type ClipboardNavigator = { clipboard?: { readText?: () => Promise<string> } };

const nav = (): ClipboardNavigator | undefined =>
  typeof navigator === 'undefined' ? undefined : (navigator as unknown as ClipboardNavigator);

export const canReadClipboard = (n: ClipboardNavigator | undefined = nav()): boolean =>
  typeof n?.clipboard?.readText === 'function';

/** 읽지 못하면(거부·미지원) null */
export async function readClipboardText(n: ClipboardNavigator | undefined = nav()): Promise<string | null> {
  try {
    return (await n?.clipboard?.readText?.()) ?? null;
  } catch {
    return null;
  }
}

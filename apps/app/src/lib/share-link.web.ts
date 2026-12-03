/**
 * NOTE-02 초대 링크 보내기 (웹): 기기 공유 시트(Web Share API — 카카오톡·문자 등 설치된 앱) + 링크 복사.
 * 2026-12-01 결정: 카카오 SDK 없이 브라우저 기능만 쓴다.
 */
export function canShareLink(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.share === 'function';
}

/** 공유 시트를 연다. 사용자가 닫으면 'cancelled', 지원 안 하면 'unsupported' */
export async function shareLink(url: string, text: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canShareLink()) return 'unsupported';
  try {
    await navigator.share({ title: text, text, url });
    return 'shared';
  } catch {
    return 'cancelled';
  }
}

export async function copyLink(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    return false;
  }
}

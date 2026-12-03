/** 네이티브(보류): 앱 출시 때 React Native Share·expo-clipboard로 채운다. 웹은 share-link.web.ts */
export function canShareLink(): boolean {
  return false;
}

export async function shareLink(_url: string, _text: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  return 'unsupported';
}

export async function copyLink(_url: string): Promise<boolean> {
  return false;
}

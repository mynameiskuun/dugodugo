// 네이티브: 작은 설정값(홈 필터 선택, 마지막 프로필 등)을 expo-sqlite kv-store에 저장
import Storage from 'expo-sqlite/kv-store';

export const kvStorage = Storage;

export function kvGetSync(key: string): string | null {
  return Storage.getItemSync(key);
}

export function kvSetSync(key: string, value: string | null): void {
  if (value === null) Storage.removeItemSync(key);
  else Storage.setItemSync(key, value);
}

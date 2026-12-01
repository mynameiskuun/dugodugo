/**
 * 로그아웃 상태(또는 프로필 입력 전)에 받은 공유를 기기에 보관했다가 로그인 직후 처리한다.
 * PRD AUTH-03 "로그아웃 상태에서 공유하면 '앱에서 로그인해 주세요' 표시 후 링크를 로컬 대기열에 보관, 로그인 직후 업로드"의 웹 대응.
 */
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';

import type { ShareParams } from './share-intake';

export const PENDING_SHARE_KEY = 'moa.pendingShare';

type Stashed = { title: string; text: string; url: string; files?: string };

export function stashShare(params: Stashed): void {
  kvSetSync(PENDING_SHARE_KEY, JSON.stringify(params));
}

/** 보관된 값 해석. 비었거나 깨졌으면 null (보관함 진입 시 /share로 보내지 않는다) */
export function parseStashedShare(raw: string | null): ShareParams | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<Record<keyof Stashed, unknown>> | null;
    if (!v || typeof v !== 'object') return null;
    const field = (x: unknown) => (x == null ? '' : String(x).trim());
    const out = { title: field(v.title), text: field(v.text), url: field(v.url), files: field(v.files) };
    return out.title || out.text || out.url || out.files ? out : null;
  } catch {
    return null;
  }
}

export function readStashedShare(): ShareParams | null {
  return parseStashedShare(kvGetSync(PENDING_SHARE_KEY));
}

export function clearStashedShare(): void {
  kvSetSync(PENDING_SHARE_KEY, null);
}

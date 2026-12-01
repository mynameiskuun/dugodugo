/**
 * NOTE-02 "링크를 연 사용자가 로그인하면 멤버로 추가" — 로그아웃 상태(또는 프로필 입력 전)에 연 초대 링크를 기기에 보관했다가
 * 로그인을 마치고 보관함에 들어오면 초대 화면으로 다시 보낸다 (공유 보관 AUTH-03과 같은 방식).
 */
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';

export const PENDING_INVITE_KEY = 'moa.pendingInvite';

/** 토큰 모양(서버가 만드는 16진수)일 때만 — 엉뚱한 값으로 화면을 옮기지 않게 */
export function isInviteToken(v: unknown): v is string {
  return typeof v === 'string' && /^[0-9a-f]{16,64}$/.test(v);
}

export function stashInvite(token: string): void {
  if (isInviteToken(token)) kvSetSync(PENDING_INVITE_KEY, token);
}

export function readStashedInvite(): string | null {
  const v = kvGetSync(PENDING_INVITE_KEY);
  return isInviteToken(v) ? v : null;
}

export function clearStashedInvite(): void {
  kvSetSync(PENDING_INVITE_KEY, null);
}

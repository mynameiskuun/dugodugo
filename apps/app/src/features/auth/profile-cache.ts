/**
 * SHARE-07: 오프라인에서 앱을 다시 열어도 저장할 수 있도록, 마지막으로 받은 프로필을 기기에 둔다.
 * 로그인 게이트(AUTH-02)는 프로필이 있어야 앱으로 들여보내는데, 오프라인이면 서버 조회가 실패하기 때문.
 * 권한은 여전히 서버 RLS가 강제한다 — 이 값은 화면 이동에만 쓴다.
 */
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';

import type { Profile } from './profile-api';

const key = (userId: string) => `moa.profile.${userId}`;

/** 저장된 값이 이 사용자의 올바른 프로필일 때만 돌려준다 (다른 계정·깨진 값 무시) */
export function parseCachedProfile(raw: string | null, userId: string): Profile | undefined {
  if (!raw) return undefined;
  try {
    const p = JSON.parse(raw) as Partial<Profile>;
    if (p.id !== userId || typeof p.display_name !== 'string' || typeof p.avatar_color !== 'string') return undefined;
    return { id: p.id, display_name: p.display_name, avatar_color: p.avatar_color, timezone: p.timezone ?? 'Asia/Seoul' };
  } catch {
    return undefined;
  }
}

export function readCachedProfile(userId: string): Profile | undefined {
  return parseCachedProfile(kvGetSync(key(userId)), userId);
}

/** 서버 조회 결과로 갱신. 프로필이 없으면(null) 지워서 온보딩으로 가게 둔다 */
export function writeCachedProfile(userId: string, profile: Profile | null): void {
  kvSetSync(key(userId), profile ? JSON.stringify(profile) : null);
}

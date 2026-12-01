/**
 * M8 웹 푸시 구독 (브라우저). 서비스 워커(public/sw.js)가 push를 받아 알림을 띄우고, 탭하면 해당 화면을 연다(REM-05).
 * - 권한 요청은 사용자가 [알림 켜기]·알림 저장을 눌렀을 때만 (SET-04: 앱을 열자마자 묻지 않는다)
 * - 구독(endpoint·p256dh·auth)은 push_tokens에 저장(RLS: 본인 것만). 서버가 이 키로 암호화해 보낸다
 * - 로그아웃하면 이 브라우저 구독을 지운다 (같은 브라우저로 다른 사람이 로그인해도 이전 사람 알림이 오지 않게)
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import { base64UrlToBytes, isIOSUserAgent, pushStateOf, subscriptionRow, type PushState } from './web-push-rules';

type Client = SupabaseClient<Database>;

const VAPID_PUBLIC_KEY = process.env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;

export function getPushState(): PushState {
  if (typeof window === 'undefined') return 'unsupported';
  return pushStateOf({
    hasServiceWorker: 'serviceWorker' in navigator,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    permission: 'Notification' in window ? Notification.permission : null,
    isIOS: isIOSUserAgent(navigator.userAgent, navigator.maxTouchPoints ?? 0),
    standalone: window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true,
    vapidPublicKey: VAPID_PUBLIC_KEY,
  });
}

async function registration(): Promise<ServiceWorkerRegistration> {
  // +html.tsx가 load 때 등록한다. 아직이면 여기서 등록 (같은 주소면 기존 것을 돌려준다)
  return (await navigator.serviceWorker.getRegistration()) ?? navigator.serviceWorker.register('/sw.js');
}

async function saveSubscription(client: Client, userId: string, sub: PushSubscription): Promise<boolean> {
  const row = subscriptionRow(userId, sub.toJSON() as { endpoint?: string; keys?: Record<string, string> });
  if (!row) return false;
  const { error } = await client.from('push_tokens').upsert(row, { onConflict: 'user_id,token' });
  return !error;
}

/** 지금 구독을 가져오거나 새로 만든다 (권한이 granted일 때) */
async function currentSubscription(): Promise<PushSubscription> {
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const existing = await reg.pushManager.getSubscription();
  if (existing) return existing;
  return reg.pushManager.subscribe({
    userVisibleOnly: true, // 받으면 반드시 알림을 띄운다 (브라우저 요구 사항)
    applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY!) as BufferSource,
  });
}

/** [알림 켜기]: 권한을 묻고(필요하면) 구독해 저장. 반환값 = 그 뒤 상태 */
export async function enablePush(client: Client, userId: string): Promise<PushState> {
  let state = getPushState();
  if (state === 'default') {
    try {
      const answer = await Notification.requestPermission();
      state = answer === 'granted' ? 'granted' : answer === 'denied' ? 'denied' : 'default';
    } catch {
      return 'default'; // 일부 브라우저는 사용자 동작 밖 요청에서 예외 — 알림 저장은 막지 않는다
    }
  }
  if (state !== 'granted') return state;
  try {
    await saveSubscription(client, userId, await currentSubscription());
  } catch {
    // 구독 실패(네트워크·푸시 서비스) — 다음 앱 실행 때 syncPushSubscription이 다시 시도한다
  }
  return state;
}

/** 앱을 열 때: 이미 허용했다면 구독을 서버와 맞춘다 (구독이 바뀌었거나 서버에서 지워졌을 수 있다) */
export async function syncPushSubscription(client: Client, userId: string): Promise<void> {
  if (getPushState() !== 'granted') return;
  try {
    await saveSubscription(client, userId, await currentSubscription());
  } catch {
    // 다음 실행 때 다시
  }
}

/** 로그아웃 직전: 서버에서 이 브라우저 구독을 지우고 구독도 해지 */
export async function removePushSubscription(client: Client, userId: string): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await client.from('push_tokens').delete().eq('user_id', userId).eq('token', sub.endpoint);
    await sub.unsubscribe();
  } catch {
    // 로그아웃은 막지 않는다
  }
}

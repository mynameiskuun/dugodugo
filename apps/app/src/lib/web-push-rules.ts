/**
 * M8 웹 푸시 구독 상태 판단 (플랫폼 무관 순수 함수 — 단위 테스트). 실제 브라우저 호출은 web-push.web.ts.
 *
 * - unsupported : 이 브라우저는 웹 푸시를 못 받는다 (예: 오래된 브라우저, 인앱 브라우저)
 * - needs_install: iPhone·iPad — 홈 화면에 추가한(설치한) 앱에서만 웹 푸시 가능 (iOS 16.4+)
 * - unconfigured : 서버 공개키(EXPO_PUBLIC_VAPID_PUBLIC_KEY)가 빌드에 없다
 * - default      : 아직 묻지 않음 → [알림 켜기]로 권한 요청
 * - denied       : 거부함 (REM-09 "알림이 꺼져 있어요") — 브라우저 설정에서만 다시 켤 수 있다
 * - granted      : 허용함
 */
export type PushState = 'unsupported' | 'needs_install' | 'unconfigured' | 'default' | 'denied' | 'granted';

export type PushEnv = {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: 'default' | 'denied' | 'granted' | null;
  /** iPhone·iPad (iPadOS 데스크톱 모드 포함) */
  isIOS: boolean;
  /** 홈 화면 앱으로 열렸는지 (display-mode: standalone) */
  standalone: boolean;
  vapidPublicKey: string | undefined;
};

export function pushStateOf(env: PushEnv): PushState {
  // iOS Safari 탭에는 PushManager가 없다 → "설치하면 받을 수 있어요"가 더 도움이 되는 안내
  if (env.isIOS && !env.standalone) return 'needs_install';
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return 'unsupported';
  if (!env.vapidPublicKey) return 'unconfigured';
  return env.permission ?? 'default';
}

export function isIOSUserAgent(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPad|iPhone|iPod/.test(userAgent)) return true;
  // iPadOS 13+는 데스크톱 Safari처럼 "Macintosh"로 나온다 — 터치 지원으로 구분
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1;
}

/** REM-09 안내 문구 (state가 granted면 null) */
export function pushNotice(state: PushState): { title: string; body: string } | null {
  switch (state) {
    case 'granted':
      return null;
    case 'default':
      return { title: '알림을 받으려면 허용해 주세요', body: '알림 시각에 이 기기로 알려 드려요' };
    case 'denied':
      return {
        title: '알림이 꺼져 있어요',
        body: '브라우저 설정에서 이 사이트의 알림을 허용해 주세요. 설정한 알림은 위쪽 종 모양(알림)에서 볼 수 있어요',
      };
    case 'needs_install':
      return {
        title: '홈 화면에 추가하면 알림을 받을 수 있어요',
        body: 'iPhone은 공유 버튼 → "홈 화면에 추가"로 설치한 뒤 그 앱에서 알림을 켜 주세요. 설정한 알림은 위쪽 종 모양(알림)에서 볼 수 있어요',
      };
    case 'unsupported':
      return { title: '이 브라우저는 알림을 받을 수 없어요', body: '설정한 알림은 위쪽 종 모양(알림)에서 볼 수 있어요' };
    case 'unconfigured':
      return { title: '알림 서버가 준비되지 않았어요', body: '설정한 알림은 위쪽 종 모양(알림)에서 볼 수 있어요' };
  }
}

/** base64url 공개키 → applicationServerKey 바이트 */
export function base64UrlToBytes(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** PushSubscription.toJSON() → push_tokens 행. 키가 빠진 구독은 저장하지 않는다(null) */
export function subscriptionRow(
  userId: string,
  json: { endpoint?: string | null; keys?: Record<string, string> | null },
): { user_id: string; token: string; platform: 'web'; p256dh: string; auth: string } | null {
  const endpoint = json.endpoint ?? '';
  const p256dh = json.keys?.p256dh ?? '';
  const auth = json.keys?.auth ?? '';
  if (!/^https:\/\//.test(endpoint) || !p256dh || !auth) return null;
  return { user_id: userId, token: endpoint, platform: 'web', p256dh, auth };
}

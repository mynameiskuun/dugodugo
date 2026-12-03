/**
 * M8 웹 푸시 구독 상태·안내 (REM-09). 기대값: web-mvp 1장 "iPhone은 홈 화면에 설치한 PWA만 웹 푸시 가능",
 * REM-09 "권한 거부 시 '알림이 꺼져 있어요'… 알림 레코드는 저장하고 알림 탭에는 표시".
 */
import { base64UrlToBytes, isIOSUserAgent, pushNotice, pushStateOf, subscriptionRow, type PushEnv } from '../web-push-rules';

const chrome: PushEnv = {
  hasServiceWorker: true,
  hasPushManager: true,
  hasNotification: true,
  permission: 'default',
  isIOS: false,
  standalone: false,
  vapidPublicKey: 'BKey',
};

describe('pushStateOf', () => {
  it('Android Chrome 탭: 권한 상태 그대로', () => {
    expect(pushStateOf(chrome)).toBe('default');
    expect(pushStateOf({ ...chrome, permission: 'granted' })).toBe('granted');
    expect(pushStateOf({ ...chrome, permission: 'denied' })).toBe('denied');
  });
  it('iPhone Safari 탭(설치 전) → needs_install, 설치한 앱(standalone) → 권한 상태', () => {
    const ios = { ...chrome, isIOS: true, hasPushManager: false };
    expect(pushStateOf(ios)).toBe('needs_install');
    expect(pushStateOf({ ...ios, standalone: true, hasPushManager: true })).toBe('default');
  });
  it('서비스 워커·PushManager·Notification 중 하나라도 없으면 unsupported', () => {
    expect(pushStateOf({ ...chrome, hasServiceWorker: false })).toBe('unsupported');
    expect(pushStateOf({ ...chrome, hasPushManager: false })).toBe('unsupported');
    expect(pushStateOf({ ...chrome, hasNotification: false })).toBe('unsupported');
  });
  it('공개키 없이 빌드되면 unconfigured (권한을 묻지 않는다)', () => {
    expect(pushStateOf({ ...chrome, vapidPublicKey: undefined })).toBe('unconfigured');
    expect(pushStateOf({ ...chrome, vapidPublicKey: '' })).toBe('unconfigured');
  });
});

describe('isIOSUserAgent', () => {
  it('iPhone·iPad, 데스크톱 모드 iPad(Macintosh + 터치)', () => {
    expect(isIOSUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', 5)).toBe(true);
    expect(isIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBe(true);
    expect(isIOSUserAgent('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0)).toBe(false);
    expect(isIOSUserAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9)', 5)).toBe(false);
  });
});

describe('REM-09 안내', () => {
  it('거부: "알림이 꺼져 있어요" + 알림 화면(상단 종 모양, 2026-12-02 탭에서 옮김)에는 보인다는 안내', () => {
    const n = pushNotice('denied')!;
    expect(n.title).toBe('알림이 꺼져 있어요');
    expect(n.body).toMatch(/종 모양\(알림\)에서 볼 수/);
  });
  it('허용이면 안내 없음, 나머지는 모두 안내', () => {
    expect(pushNotice('granted')).toBeNull();
    for (const s of ['default', 'needs_install', 'unsupported', 'unconfigured'] as const) expect(pushNotice(s)).not.toBeNull();
  });
});

describe('구독 → push_tokens 행', () => {
  it('endpoint·p256dh·auth가 모두 있어야 저장', () => {
    expect(subscriptionRow('u1', { endpoint: 'https://fcm.googleapis.com/fcm/send/x', keys: { p256dh: 'P', auth: 'A' } })).toEqual({
      user_id: 'u1',
      token: 'https://fcm.googleapis.com/fcm/send/x',
      platform: 'web',
      p256dh: 'P',
      auth: 'A',
    });
    expect(subscriptionRow('u1', { endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh: 'P' } })).toBeNull();
    expect(subscriptionRow('u1', { endpoint: 'http://insecure.example/x', keys: { p256dh: 'P', auth: 'A' } })).toBeNull();
    expect(subscriptionRow('u1', { endpoint: null, keys: null })).toBeNull();
  });
  it('base64url 공개키 → 바이트 (패딩 없는 65바이트 키)', () => {
    const bytes = new Uint8Array(65).map((_, i) => i);
    const b64url = Buffer.from(bytes).toString('base64url');
    expect(Array.from(base64UrlToBytes(b64url))).toEqual(Array.from(bytes));
  });
});

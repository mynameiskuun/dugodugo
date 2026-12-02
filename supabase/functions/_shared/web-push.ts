/**
 * 웹 푸시 발송 (REM-03, NOTE-10) — 외부 패키지 없이 웹 표준 WebCrypto로 구현한다.
 *
 * - 메시지 암호화: RFC 8291 (Message Encryption for Web Push) + RFC 8188 aes128gcm.
 *   브라우저가 구독할 때 준 공개키(p256dh)·인증 비밀(auth)로만 풀 수 있게 암호화한다 → 푸시 서비스(FCM·Mozilla·Apple)는 내용을 못 본다.
 * - 보내는 쪽 인증: RFC 8292 VAPID. 우리 비밀키로 서명한 JWT(ES256)를 Authorization 헤더에 붙인다.
 *   푸시 서비스는 구독 때 브라우저에 준 공개키(applicationServerKey)로 서명을 확인한다 → 우리 서버만 이 구독에 보낼 수 있다.
 *
 * Deno(Edge Function)와 Jest(앱 테스트) 양쪽에서 쓰도록 crypto·fetch는 주입받는다.
 * 이 파일은 다른 파일을 import하지 않는다 (Deno는 `.ts` 확장자 import, 앱 TS 설정은 확장자 없는 import라 서로 맞지 않음).
 */

export type PushSubscriptionKeys = {
  /** 푸시 서비스 주소 (push_tokens.token) */
  endpoint: string;
  /** 브라우저 공개키 P-256, 0x04‖x‖y 65바이트 base64url */
  p256dh: string;
  /** 인증 비밀 16바이트 base64url */
  auth: string;
};

export type VapidKeys = {
  /** 0x04‖x‖y 65바이트 base64url (앱의 EXPO_PUBLIC_VAPID_PUBLIC_KEY와 같은 값) */
  publicKey: string;
  /** d 32바이트 base64url */
  privateKey: string;
  /** 연락처 mailto: 또는 https: (푸시 서비스가 문제 시 연락) */
  subject: string;
};

export type WebCryptoLike = {
  subtle: SubtleCrypto;
  getRandomValues<T extends ArrayBufferView | null>(array: T): T;
};

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: Uint8Array },
) => Promise<{ status: number; text(): Promise<string> }>;

const enc = new TextEncoder();

export function b64urlEncode(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64urlDecode(text: string): Uint8Array {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/** P-256 공개키(65바이트, 0x04로 시작)인지 */
function assertUncompressedPoint(bytes: Uint8Array, what: string) {
  if (bytes.length !== 65 || bytes[0] !== 0x04) throw new Error(`${what}: P-256 공개키(65바이트)가 아닙니다`);
}

/** TS 5.7+는 Uint8Array<ArrayBufferLike>를 BufferSource로 받지 않는다 — WebCrypto 인자에만 맞춰 넘긴다 */
const bs = (u: Uint8Array) => u as unknown as BufferSource;

async function hkdf(crypto: WebCryptoLike, salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number) {
  const key = await crypto.subtle.importKey('raw', bs(ikm), 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: bs(salt), info: bs(info) }, key, length * 8);
  return new Uint8Array(bits);
}

/** 레코드 크기 (RFC 8188). 우리 메시지는 한 레코드에 들어간다 */
export const RECORD_SIZE = 4096;
/** 푸시 서비스가 받는 본문 상한(약 4KB)에 맞춘 평문 상한 — 헤더 86 + 태그 16 + 구분 1바이트를 뺀 값 */
export const MAX_PLAINTEXT_BYTES = RECORD_SIZE - 86 - 16 - 1;

/**
 * RFC 8291 aes128gcm 암호화. 반환값이 그대로 HTTP 본문이다.
 * 본문 = salt(16) ‖ rs(4, big-endian) ‖ idlen(1)=65 ‖ 보내는 쪽 임시 공개키(65) ‖ 암호문(평문‖0x02 + GCM 태그 16)
 * `local`·`salt`는 테스트에서 고정값을 넣기 위한 것 (기본: 매번 새로 만든다)
 */
export async function encryptPayload(
  crypto: WebCryptoLike,
  sub: Pick<PushSubscriptionKeys, 'p256dh' | 'auth'>,
  plaintext: string | Uint8Array,
  opts: { local?: CryptoKeyPair; salt?: Uint8Array } = {},
): Promise<Uint8Array> {
  const data = typeof plaintext === 'string' ? enc.encode(plaintext) : plaintext;
  if (data.length > MAX_PLAINTEXT_BYTES) throw new Error(`푸시 내용이 너무 깁니다 (${data.length}바이트)`);
  const uaPublic = b64urlDecode(sub.p256dh);
  assertUncompressedPoint(uaPublic, 'p256dh');
  const authSecret = b64urlDecode(sub.auth);
  if (authSecret.length !== 16) throw new Error('auth: 16바이트가 아닙니다');

  const local =
    opts.local ??
    ((await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])) as CryptoKeyPair);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', bs(uaPublic), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as EcdhKeyDeriveParams, local.privateKey, 256),
  );

  // RFC 8291 3.4: IKM = HKDF(auth, ecdh, "WebPush: info\0" ‖ ua_public ‖ as_public, 32)
  const ikm = await hkdf(crypto, authSecret, ecdhSecret, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = opts.salt ?? crypto.getRandomValues(new Uint8Array(16));
  if (salt.length !== 16) throw new Error('salt: 16바이트가 아닙니다');
  // RFC 8188 2.2·2.3: 내용 키(16)와 nonce(12)
  const cek = await hkdf(crypto, salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(crypto, salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aesKey = await crypto.subtle.importKey('raw', bs(cek), 'AES-GCM', false, ['encrypt']);
  const padded = concat(data, new Uint8Array([0x02])); // 0x02 = 마지막 레코드 구분자
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bs(nonce) }, aesKey, bs(padded)));

  const header = new Uint8Array(16 + 4 + 1 + 65);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, RECORD_SIZE);
  header[20] = 65;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

/** VAPID 비밀키(d)·공개키로 서명용 키를 만든다 (WebCrypto는 원시 d를 바로 못 읽어 JWK로 넣는다) */
async function importVapidPrivateKey(crypto: WebCryptoLike, keys: Pick<VapidKeys, 'publicKey' | 'privateKey'>) {
  const pub = b64urlDecode(keys.publicKey);
  assertUncompressedPoint(pub, 'VAPID 공개키');
  const raw = b64urlDecode(keys.privateKey);
  // 일부 생성기(node ecdh.getPrivateKey 등)는 앞자리 0바이트를 떼고 31바이트 이하로 준다 → JWK는 정확히 32바이트여야 해서 앞을 0으로 채운다
  if (raw.length === 0 || raw.length > 32) throw new Error('VAPID 비밀키: 32바이트가 아닙니다');
  const d = new Uint8Array(32);
  d.set(raw, 32 - raw.length);
  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: b64urlEncode(pub.slice(1, 33)),
    y: b64urlEncode(pub.slice(33, 65)),
    d: b64urlEncode(d),
    ext: false,
  };
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

/** VAPID JWT 유효 시간: 12시간 (RFC 8292는 24시간 이하 요구) */
export const VAPID_TTL_SECONDS = 12 * 60 * 60;

/**
 * RFC 8292 Authorization 헤더 값: `vapid t=<JWT>, k=<공개키>`.
 * JWT = ES256 서명, aud = 푸시 서비스 주소의 origin, exp = 지금 + 12시간, sub = 연락처
 */
export async function vapidAuthorization(
  crypto: WebCryptoLike,
  endpoint: string,
  keys: VapidKeys,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): Promise<string> {
  if (!/^(mailto:|https:)/.test(keys.subject)) throw new Error('VAPID subject는 mailto: 또는 https: 이어야 합니다');
  const aud = new URL(endpoint).origin;
  const header = b64urlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64urlEncode(
    enc.encode(JSON.stringify({ aud, exp: nowSeconds + VAPID_TTL_SECONDS, sub: keys.subject })),
  );
  const signingInput = `${header}.${payload}`;
  const key = await importVapidPrivateKey(crypto, keys);
  // WebCrypto ECDSA 서명은 r‖s 64바이트 — JWS ES256 형식 그대로다 (DER 변환 불필요)
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, bs(enc.encode(signingInput))));
  return `vapid t=${signingInput}.${b64urlEncode(sig)}, k=${keys.publicKey}`;
}

/**
 * RULE-01: 푸시는 브라우저 푸시 서비스로만 보낸다. 구독 주소(push_tokens.token)는 사용자가 넣는 값이라
 * SNS·내부 주소가 들어와도 서버가 그곳으로 요청하지 않게 허용 목록으로 막는다.
 * Chrome·Android·삼성 인터넷 = FCM, Firefox = Mozilla, Safari(macOS·iOS 홈 화면 앱) = Apple, Edge = WNS
 */
export const PUSH_SERVICE_HOSTS: readonly string[] = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com'];

/** https + 허용 목록 호스트(또는 그 하위 도메인)만. allowHttpHosts: 로컬 통합 테스트의 가짜 푸시 서버(http)만 예외 */
export function isPushServiceEndpoint(endpoint: string, opts: { allowHttpHosts?: readonly string[] } = {}): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  if (u.protocol === 'http:') return (opts.allowHttpHosts ?? []).includes(host);
  if (u.protocol !== 'https:' || (u.port && u.port !== '443')) return false;
  return PUSH_SERVICE_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

export type SendResult =
  /** 푸시 서비스가 받음 (201 등 2xx) */
  | { outcome: 'sent'; status: number }
  /** 구독이 사라짐 (404·410) → push_tokens에서 지운다 */
  | { outcome: 'gone'; status: number }
  /** 그 밖의 실패 (429·5xx·네트워크 등) — 기록만 */
  | { outcome: 'failed'; status: number; detail: string };

/** 웹 푸시 한 건을 보낸다. TTL: 푸시 서비스가 기기가 꺼져 있을 때 보관할 시간(초) */
export async function sendWebPush(
  deps: { crypto: WebCryptoLike; fetch: FetchLike; nowSeconds?: number },
  sub: PushSubscriptionKeys,
  payload: unknown,
  vapid: VapidKeys,
  opts: { ttlSeconds?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string } = {},
): Promise<SendResult> {
  try {
    const body = await encryptPayload(deps.crypto, sub, JSON.stringify(payload));
    const headers: Record<string, string> = {
      Authorization: await vapidAuthorization(deps.crypto, sub.endpoint, vapid, deps.nowSeconds),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(opts.ttlSeconds ?? 24 * 60 * 60),
      Urgency: opts.urgency ?? 'normal',
    };
    if (opts.topic) headers.Topic = opts.topic;
    const res = await deps.fetch(sub.endpoint, { method: 'POST', headers, body });
    if (res.status >= 200 && res.status < 300) return { outcome: 'sent', status: res.status };
    if (res.status === 404 || res.status === 410) return { outcome: 'gone', status: res.status };
    const text = await res.text().catch(() => '');
    return { outcome: 'failed', status: res.status, detail: text.slice(0, 200) };
  } catch (e) {
    return { outcome: 'failed', status: 0, detail: (e instanceof Error ? e.message : String(e)).slice(0, 200) };
  }
}

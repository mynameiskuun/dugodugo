/// <reference types="node" />
/**
 * REM-03·NOTE-10 웹 푸시 발송 (supabase/functions/_shared/web-push.ts).
 * 기대값은 표준에서 가져온다: RFC 8291(암호화)·RFC 8188(aes128gcm 본문 형식)·RFC 8292(VAPID JWT).
 * 암호문은 이 테스트가 node:crypto로 **따로** 구현한 복호화로 풀어 본다 (구현 함수를 거꾸로 부르지 않는다) —
 * 브라우저가 하는 일과 같다. VAPID 서명도 node:crypto로 공개키 검증.
 */
import { createECDH, createDecipheriv, createPublicKey, hkdfSync, randomBytes, verify, webcrypto } from 'node:crypto';

import {
  b64urlDecode,
  b64urlEncode,
  encryptPayload,
  isPushServiceEndpoint,
  MAX_PLAINTEXT_BYTES,
  sendWebPush,
  vapidAuthorization,
  type FetchLike,
  type WebCryptoLike,
} from '../../../../../../supabase/functions/_shared/web-push';

const crypto = webcrypto as unknown as WebCryptoLike;

/** 브라우저 쪽 구독 키 (p256dh = 공개키, auth = 16바이트 비밀) */
function browserSubscription() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const auth = randomBytes(16);
  return {
    ecdh,
    authBytes: auth,
    keys: { p256dh: b64urlEncode(new Uint8Array(ecdh.getPublicKey())), auth: b64urlEncode(new Uint8Array(auth)) },
  };
}

/** RFC 8291 + RFC 8188 복호화 (브라우저 역할) */
function decrypt(body: Uint8Array, ecdh: ReturnType<typeof createECDH>, auth: Buffer) {
  const buf = Buffer.from(body);
  const salt = buf.subarray(0, 16);
  const rs = buf.readUInt32BE(16);
  const idlen = buf[20];
  const asPublic = buf.subarray(21, 21 + idlen);
  const cipher = buf.subarray(21 + idlen);
  const uaPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(asPublic);
  const info = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]);
  const ikm = Buffer.from(hkdfSync('sha256', ecdhSecret, auth, info, 32));
  const cek = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = createDecipheriv('aes-128-gcm', cek, nonce);
  d.setAuthTag(cipher.subarray(cipher.length - 16));
  const padded = Buffer.concat([d.update(cipher.subarray(0, cipher.length - 16)), d.final()]);
  return { rs, idlen, asPublic, salt, delimiter: padded[padded.length - 1], plaintext: padded.subarray(0, padded.length - 1).toString('utf8') };
}

/** 서버 VAPID 키쌍 (scripts/env-local.mjs와 같은 형식). node getPrivateKey는 앞자리 0바이트를 떼어 31바이트일 수 있다(1/256) — 구현이 받아 준다 */
function vapidKeys() {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: b64urlEncode(new Uint8Array(ecdh.getPublicKey())),
    privateKey: b64urlEncode(new Uint8Array(ecdh.getPrivateKey())),
    subject: 'mailto:dev@moa.test',
  };
}

describe('RFC 8291 메시지 암호화', () => {
  it('브라우저가 자기 비밀키·auth로 풀면 원문이 나온다 (한글 포함)', async () => {
    const ua = browserSubscription();
    const text = JSON.stringify({ title: '제주 3박 4일', body: '지수님 외 1명이 3개 활동', url: '/notes/abc' });
    const out = decrypt(await encryptPayload(crypto, ua.keys, text), ua.ecdh, ua.authBytes);
    expect(out.plaintext).toBe(text);
  });

  it('본문 머리: salt 16바이트 · 레코드 크기 4096 · 키 길이 65 · 보내는 쪽 공개키(0x04로 시작), 마지막 레코드 구분자 0x02', async () => {
    const ua = browserSubscription();
    const out = decrypt(await encryptPayload(crypto, ua.keys, 'hi'), ua.ecdh, ua.authBytes);
    expect(out.salt).toHaveLength(16);
    expect(out.rs).toBe(4096);
    expect(out.idlen).toBe(65);
    expect(out.asPublic[0]).toBe(0x04);
    expect(out.delimiter).toBe(0x02);
  });

  it('보낼 때마다 salt·임시 키가 달라 같은 내용도 암호문이 다르다', async () => {
    const ua = browserSubscription();
    const a = await encryptPayload(crypto, ua.keys, 'same');
    const b = await encryptPayload(crypto, ua.keys, 'same');
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(false);
    expect(Buffer.from(a.subarray(0, 16)).equals(Buffer.from(b.subarray(0, 16)))).toBe(false);
  });

  it('다른 구독(다른 브라우저)의 키로는 풀리지 않는다', async () => {
    const ua = browserSubscription();
    const other = browserSubscription();
    const body = await encryptPayload(crypto, ua.keys, 'secret');
    expect(() => decrypt(body, other.ecdh, other.authBytes)).toThrow();
    expect(() => decrypt(body, ua.ecdh, other.authBytes)).toThrow(); // auth만 달라도
  });

  it('경계값: 평문 상한(4KB 레코드 한 개)까지는 되고, 1바이트 넘으면 거부', async () => {
    const ua = browserSubscription();
    const max = 'a'.repeat(MAX_PLAINTEXT_BYTES);
    const body = await encryptPayload(crypto, ua.keys, max);
    expect(body.length).toBe(4096); // 머리 86 + 평문 + 구분 1 + 태그 16 = 레코드 크기
    expect(decrypt(body, ua.ecdh, ua.authBytes).plaintext).toBe(max);
    await expect(encryptPayload(crypto, ua.keys, max + 'a')).rejects.toThrow(/너무 깁니다/);
  });

  it('구독 키가 잘못되면 거부 (p256dh 65바이트·0x04, auth 16바이트)', async () => {
    const ua = browserSubscription();
    await expect(encryptPayload(crypto, { ...ua.keys, p256dh: b64urlEncode(new Uint8Array(64)) }, 'x')).rejects.toThrow(/p256dh/);
    await expect(encryptPayload(crypto, { ...ua.keys, auth: b64urlEncode(new Uint8Array(15)) }, 'x')).rejects.toThrow(/auth/);
  });
});

describe('RFC 8292 VAPID', () => {
  const NOW = 1_800_000_000;

  function parse(header: string) {
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    if (!m) throw new Error(`형식이 다르다: ${header}`);
    const [, h, p, s, k] = m;
    return {
      header: JSON.parse(Buffer.from(h, 'base64url').toString()),
      payload: JSON.parse(Buffer.from(p, 'base64url').toString()),
      signingInput: `${h}.${p}`,
      signature: Buffer.from(s, 'base64url'),
      k,
    };
  }

  it('JWT: ES256, aud = 푸시 서비스 origin, exp = 지금 + 12시간(24시간 이하), sub = 연락처, k = 공개키', async () => {
    const keys = vapidKeys();
    const t = parse(await vapidAuthorization(crypto, 'https://fcm.googleapis.com/fcm/send/abc:def', keys, NOW));
    expect(t.header).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(t.payload).toEqual({ aud: 'https://fcm.googleapis.com', exp: NOW + 12 * 3600, sub: 'mailto:dev@moa.test' });
    expect(t.payload.exp - NOW).toBeLessThanOrEqual(24 * 3600);
    expect(t.k).toBe(keys.publicKey);
  });

  it('서명은 우리 공개키로 검증되고(r‖s 64바이트), 다른 공개키로는 실패한다', async () => {
    const keys = vapidKeys();
    const t = parse(await vapidAuthorization(crypto, 'https://updates.push.services.mozilla.com/wpush/v2/x', keys, NOW));
    expect(t.signature).toHaveLength(64);
    const jwkOf = (pub: string) => {
      const raw = b64urlDecode(pub);
      return createPublicKey({
        key: { kty: 'EC', crv: 'P-256', x: b64urlEncode(raw.slice(1, 33)), y: b64urlEncode(raw.slice(33)) },
        format: 'jwk',
      });
    };
    const ok = verify('sha256', Buffer.from(t.signingInput), { key: jwkOf(keys.publicKey), dsaEncoding: 'ieee-p1363' }, t.signature);
    expect(ok).toBe(true);
    const other = vapidKeys();
    const bad = verify('sha256', Buffer.from(t.signingInput), { key: jwkOf(other.publicKey), dsaEncoding: 'ieee-p1363' }, t.signature);
    expect(bad).toBe(false);
  });

  it('subject가 mailto:·https:가 아니면 거부', async () => {
    await expect(
      vapidAuthorization(crypto, 'https://fcm.googleapis.com/x', { ...vapidKeys(), subject: 'dev@moa.test' }, NOW),
    ).rejects.toThrow(/subject/);
  });
});

describe('sendWebPush 결과 분류', () => {
  const ua = browserSubscription();
  const sub = { endpoint: 'https://push.example.test/send/1', ...ua.keys };

  function fakeFetch(status: number, calls: Parameters<FetchLike>[] = []): FetchLike {
    return async (url, init) => {
      calls.push([url, init]);
      return { status, text: async () => `status ${status}` };
    };
  }

  it('201 → sent. 헤더(aes128gcm·TTL·Urgency·vapid)와 본문이 표준대로 나가고, 받은 본문을 브라우저가 풀 수 있다', async () => {
    const calls: Parameters<FetchLike>[] = [];
    const res = await sendWebPush({ crypto, fetch: fakeFetch(201, calls) }, sub, { title: 't', url: '/items/1' }, vapidKeys(), {
      ttlSeconds: 3600,
      urgency: 'high',
    });
    expect(res).toEqual({ outcome: 'sent', status: 201 });
    expect(calls).toHaveLength(1);
    const [url, init] = calls[0];
    expect(url).toBe(sub.endpoint);
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Encoding']).toBe('aes128gcm');
    expect(init.headers.TTL).toBe('3600');
    expect(init.headers.Urgency).toBe('high');
    expect(init.headers.Authorization).toMatch(/^vapid t=.+, k=.+$/);
    expect(JSON.parse(decrypt(init.body, ua.ecdh, ua.authBytes).plaintext)).toEqual({ title: 't', url: '/items/1' });
  });

  it.each([404, 410])('%i → gone (구독이 사라짐 → 서버가 push_tokens에서 지운다)', async (status) => {
    await expect(sendWebPush({ crypto, fetch: fakeFetch(status) }, sub, {}, vapidKeys())).resolves.toEqual({ outcome: 'gone', status });
  });

  it.each([400, 403, 413, 429, 500, 503])('%i → failed (구독은 지우지 않는다)', async (status) => {
    const res = await sendWebPush({ crypto, fetch: fakeFetch(status) }, sub, {}, vapidKeys());
    expect(res.outcome).toBe('failed');
    expect(res.status).toBe(status);
  });

  it('네트워크 오류·잘못된 구독 키도 예외 대신 failed (한 건 실패가 나머지 발송을 막지 않게)', async () => {
    const throwing: FetchLike = async () => {
      throw new Error('connect ECONNREFUSED');
    };
    await expect(sendWebPush({ crypto, fetch: throwing }, sub, {}, vapidKeys())).resolves.toMatchObject({ outcome: 'failed', status: 0 });
    await expect(
      sendWebPush({ crypto, fetch: fakeFetch(201) }, { ...sub, p256dh: 'AAAA' }, {}, vapidKeys()),
    ).resolves.toMatchObject({ outcome: 'failed', status: 0 });
  });
});

describe('VAPID 비밀키 길이', () => {
  it('앞자리 0바이트가 빠진 31바이트 비밀키도 같은 키로 서명한다 (일부 생성기 출력)', async () => {
    // 앞자리가 0인 비밀키가 나올 때까지 만든다 (평균 256번)
    let ecdh = createECDH('prime256v1');
    for (;;) {
      ecdh = createECDH('prime256v1');
      ecdh.generateKeys();
      if (ecdh.getPrivateKey().length < 32) break;
    }
    const keys = {
      publicKey: b64urlEncode(new Uint8Array(ecdh.getPublicKey())),
      privateKey: b64urlEncode(new Uint8Array(ecdh.getPrivateKey())),
      subject: 'mailto:dev@moa.test',
    };
    const header = await vapidAuthorization(crypto, 'https://fcm.googleapis.com/x', keys, 1_800_000_000);
    const [, h, p, s] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+),/.exec(header)!;
    const raw = b64urlDecode(keys.publicKey);
    const key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: b64urlEncode(raw.slice(1, 33)), y: b64urlEncode(raw.slice(33)) }, format: 'jwk' });
    expect(verify('sha256', Buffer.from(`${h}.${p}`), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))).toBe(true);
  });

  it('33바이트 이상이거나 비어 있으면 거부', async () => {
    const keys = vapidKeys();
    await expect(vapidAuthorization(crypto, 'https://x.test/', { ...keys, privateKey: b64urlEncode(new Uint8Array(33)) })).rejects.toThrow(/32바이트/);
    await expect(vapidAuthorization(crypto, 'https://x.test/', { ...keys, privateKey: '' })).rejects.toThrow(/32바이트/);
  });
});

describe('RULE-01 푸시 서비스 주소 허용 목록 (구독 주소는 사용자가 넣는 값)', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc:def',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/QOk',
    'https://wns2-pn1p.notify.windows.com/w/?token=abc',
  ])('푸시 서비스 %s → 허용', (url) => {
    expect(isPushServiceEndpoint(url)).toBe(true);
  });

  it.each([
    'https://www.instagram.com/accounts/push',
    'https://www.threads.net/x',
    'https://x.com/i/push',
    'https://www.tiktok.com/x',
    'https://www.facebook.com/x',
    'https://www.linkedin.com/x',
    'https://fcm.googleapis.com.evil.example/x', // 접미사 속임
    'https://evilfcm.googleapis.com.example/x',
    'https://fcm.googleapis.com:8443/x', // 다른 포트
    'https://user:pw@fcm.googleapis.com/x',
    'http://fcm.googleapis.com/x', // https만
    'https://localhost/x',
    'https://127.0.0.1/x',
    'https://192.168.0.10/x',
    'https://169.254.169.254/latest/meta-data',
    'http://host.docker.internal:9999/x', // 로컬 예외를 켜지 않으면 거부
    'javascript:alert(1)',
    'not a url',
  ])('푸시 서비스가 아닌 주소 %s → 거부', (url) => {
    expect(isPushServiceEndpoint(url)).toBe(false);
  });

  it('로컬 통합 테스트 예외는 지정한 호스트의 http만 (https·다른 호스트는 여전히 거부)', () => {
    const opts = { allowHttpHosts: ['host.docker.internal'] };
    expect(isPushServiceEndpoint('http://host.docker.internal:9999/push/1', opts)).toBe(true);
    expect(isPushServiceEndpoint('https://host.docker.internal:9999/push/1', opts)).toBe(false);
    expect(isPushServiceEndpoint('http://gateway.docker.internal:9999/push/1', opts)).toBe(false);
  });
});

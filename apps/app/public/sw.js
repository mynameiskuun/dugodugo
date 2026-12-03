// 두고두고 서비스 워커
// - SHARE-07: 오프라인에서도 앱을 열어 저장할 수 있게 앱 셸(HTML·JS·CSS)을 캐시한다.
//   저장 자체는 IndexedDB 대기열(앱 코드)이 맡고, 연결되면 자동 업로드한다.
// - RULE-01·03: 같은 출처(우리 앱 파일)만 캐시한다. Supabase API·외부 이미지·SNS 요청은 건드리지 않는다.
// - SHARE-02(M5-2): 설치된 PWA의 공유는 POST multipart로 /share에 온다(매니페스트 share_target).
//   이미지를 기기 보관함(IndexedDB moa-share-inbox)에 넣고 GET /share?title&text&url&files=<id>로 넘긴다.
//   이미지는 서버로 보내지 않는다 — 앱이 리사이즈·업로드한다(SHOT-03).
// - REM-03·05, NOTE-10(M8): 서버(dispatch_notifications)가 보낸 웹 푸시를 알림으로 띄우고, 탭하면 해당 화면(/items/[id]·/notes/[id])을 연다
// 빌드 후 scripts/sw-precache.mjs가 아래 버전을 바꾸고 sw-precache.json(미리 받을 파일 목록)을 만든다.
const VERSION = 'dev';
const PRECACHE = `moa-precache-${VERSION}`;
const RUNTIME = 'moa-runtime';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const res = await fetch('/sw-precache.json', { cache: 'no-store' }).catch(() => null);
      if (res && res.ok) {
        const { entries } = await res.json();
        const cache = await caches.open(PRECACHE);
        await Promise.all(
          entries.map(async ({ url, key }) => {
            const r = await fetch(url, { cache: 'no-store' });
            if (r.ok) await cache.put(key, r);
          }),
        );
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => n.startsWith('moa-precache-') && n !== PRECACHE).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

/** 동적 경로(/items/abc)를 내보낸 파일 키(/items/[id])로 바꿔 캐시에서 찾는다 */
const DYNAMIC = [
  [/^\/items\/[^/]+\/edit\/?$/, '/items/[id]/edit'],
  [/^\/items\/[^/]+\/input\/?$/, '/items/[id]/input'],
  [/^\/items\/[^/]+\/?$/, '/items/[id]'],
  [/^\/notes\/[^/]+\/items\/[^/]+\/?$/, '/notes/[id]/items/[itemId]'],
  [/^\/notes\/[^/]+\/members\/?$/, '/notes/[id]/members'],
  [/^\/notes\/[^/]+\/?$/, '/notes/[id]'],
  [/^\/invite\/[^/]+\/?$/, '/invite/[token]'],
];

function shellKey(pathname) {
  const clean = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  for (const [re, key] of DYNAMIC) if (re.test(clean) && clean !== '/items/new') return key;
  return clean;
}

async function fromCache(key) {
  return (await caches.match(key)) || undefined;
}

// ─── SHARE-02 공유 수신 (POST /share) ───────────────────────────
const SHARE_INBOX_DB = 'moa-share-inbox';
const SHARE_INBOX_STORE = 'files';
const SHARE_MAX_FILES = 10; // PRD 12장 "이미지 11장 이상 공유 → 앞 10장만 저장"
const SHARE_MAX_BYTES = 30 * 1024 * 1024; // 원본 한 장 상한 (앱이 1600px로 줄인다)
const SHARE_KEEP_MS = 7 * 24 * 60 * 60 * 1000; // 처리되지 않은 보관분은 7일 뒤 정리

function openShareInbox() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_INBOX_DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(SHARE_INBOX_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function inboxTx(db, mode, fn) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SHARE_INBOX_STORE, mode);
    const out = fn(tx.objectStore(SHARE_INBOX_STORE));
    tx.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const textField = (form, name) => {
  const v = form.get(name);
  return typeof v === 'string' ? v : '';
};

/** 공유 폼 → 보관함 저장 → 303 GET /share. 이미지가 없으면 텍스트만 넘긴다 */
async function handleShare(request) {
  const params = new URLSearchParams();
  try {
    const form = await request.formData();
    for (const name of ['title', 'text', 'url']) {
      const v = textField(form, name).trim();
      if (v) params.set(name, v);
    }
    const allImages = form
      .getAll('shots')
      .filter((f) => f && typeof f === 'object' && typeof f.arrayBuffer === 'function' && /^image\//i.test(f.type || '') && f.size > 0);
    const images = allImages.filter((f) => f.size <= SHARE_MAX_BYTES);
    // 너무 큰 이미지는 받지 않되 몇 장인지 남겨 "열지 못한 이미지가 있어요"로 알린다 (조용히 사라지지 않게)
    const rejected = allImages.length - images.length;
    if (allImages.length) {
      const kept = images.slice(0, SHARE_MAX_FILES);
      const files = await Promise.all(kept.map(async (f) => ({ type: f.type, data: await f.arrayBuffer() })));
      const id = self.crypto.randomUUID();
      const db = await openShareInbox();
      const now = Date.now();
      // 오래된 미처리 보관분 정리 + 이번 것 저장
      const keys = await inboxTx(db, 'readonly', (s) => s.getAllKeys());
      const records = await Promise.all(keys.map((k) => inboxTx(db, 'readonly', (s) => s.get(k)).then((r) => [k, r])));
      await inboxTx(db, 'readwrite', (s) => {
        for (const [k, r] of records) if (!r || now - (r.createdAt || 0) > SHARE_KEEP_MS) s.delete(k);
        return s.put({ createdAt: now, total: images.length, rejected, files }, id);
      });
      params.set('files', id);
    }
  } catch {
    // 폼을 읽지 못하면 빈 공유로 넘긴다 (화면이 "공유 받은 내용이 없어요"를 보여 준다)
  }
  const query = params.toString();
  // 303: POST 다음에는 GET으로 → 새로고침해도 공유가 다시 전송되지 않는다
  return Response.redirect(new URL(`/share${query ? `?${query}` : ''}`, self.location.origin).href, 303);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // API·외부 요청은 그대로

  // SHARE-02: 공유 시트에서 온 POST /share (이미지 포함)
  if (request.method === 'POST' && url.pathname.replace(/\/$/, '') === '/share') {
    event.respondWith(handleShare(request));
    return;
  }
  if (request.method !== 'GET') return;

  // 페이지: 네트워크 우선(최신 배포), 실패하면 캐시된 셸
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch {
          return (await fromCache(shellKey(url.pathname))) || (await fromCache('/')) || Response.error();
        }
      })(),
    );
    return;
  }

  // 빌드 산출물(해시 파일명)·글꼴(버전 폴더): 캐시 우선, 없으면 받아서 캐시
  if (
    url.pathname.startsWith('/_expo/static/') ||
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/fonts/')
  ) {
    event.respondWith(
      (async () => {
        const hit = await caches.match(request);
        if (hit) return hit;
        const res = await fetch(request);
        if (res.ok) (await caches.open(RUNTIME)).put(request, res.clone());
        return res;
      })(),
    );
  }
});

// ─── M8 웹 푸시 (REM-03·05, NOTE-10) ─────────────────────────────
// 내용은 서버가 구독 키로 암호화해 보내고 브라우저가 풀어 준다 (event.data). {title, body, url, tag}

/** 탭하면 열 경로: 우리 앱 안 경로(/로 시작, //·\ 아님)만. 이상하면 첫 화면 — 알림으로 다른 사이트를 열지 않게 */
function pushTargetPath(url) {
  if (typeof url !== 'string' || !/^\/(?![/\\])/.test(url)) return '/';
  try {
    const u = new URL(url, self.location.origin);
    return u.origin === self.location.origin ? u.pathname + u.search : '/';
  } catch {
    return '/';
  }
}

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = typeof data.title === 'string' && data.title ? data.title : '두고두고';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: typeof data.body === 'string' ? data.body : '',
      tag: typeof data.tag === 'string' ? data.tag : undefined,
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      data: { url: pushTargetPath(data.url) },
    }),
  );
});

// REM-05: 앱이 열려 있으면 그 창을 앞으로 가져와 옮기고, 닫혀 있으면 새로 연다
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(pushTargetPath(event.notification.data && event.notification.data.url), self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const mine = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (mine) {
        const focused = await mine.focus();
        if ('navigate' in (focused || mine)) return (focused || mine).navigate(target);
        return undefined;
      }
      return self.clients.openWindow(target);
    })(),
  );
});

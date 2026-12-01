// 모아 서비스 워커
// - SHARE-07: 오프라인에서도 앱을 열어 저장할 수 있게 앱 셸(HTML·JS·CSS)을 캐시한다.
//   저장 자체는 IndexedDB 대기열(앱 코드)이 맡고, 연결되면 자동 업로드한다.
// - RULE-01·03: 같은 출처(우리 앱 파일)만 캐시한다. Supabase API·외부 이미지·SNS 요청은 건드리지 않는다.
// - 웹 푸시(REM)는 M8에서 push / notificationclick 핸들러 추가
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
];

function shellKey(pathname) {
  const clean = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  for (const [re, key] of DYNAMIC) if (re.test(clean) && clean !== '/items/new') return key;
  return clean;
}

async function fromCache(key) {
  return (await caches.match(key)) || undefined;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // API·외부 요청은 그대로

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

  // 빌드 산출물(해시 파일명): 캐시 우선, 없으면 받아서 캐시
  if (url.pathname.startsWith('/_expo/static/') || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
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

// 모아 서비스 워커
// - fetch 핸들러: PWA 설치 조건 충족용. 현재는 네트워크 그대로 통과 (오프라인 캐시는 M2 오프라인 대기열과 함께)
// - 웹 푸시(REM)는 M8에서 push / notificationclick 핸들러 추가
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});

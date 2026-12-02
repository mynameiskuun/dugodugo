/**
 * 하단 탭: 보관함 · 검색 · 공유 노트 (네이티브·웹 탭이 같은 정의를 쓴다).
 * PRD 6.1의 알림 탭은 2026-12-02 결정으로 상단 바 [알림]으로 옮김 (`docs/web-mvp.md` 2-14)
 */
export const TABS = [
  { name: 'index', href: '/', label: '보관함', icon: 'inbox', sf: { default: 'tray', selected: 'tray.fill' }, md: 'inbox' },
  { name: 'search', href: '/search', label: '검색', icon: 'search', sf: { default: 'magnifyingglass', selected: 'magnifyingglass' }, md: 'search' },
  { name: 'notes', href: '/notes', label: '공유 노트', icon: 'users', sf: { default: 'person.2', selected: 'person.2.fill' }, md: 'group' },
] as const;

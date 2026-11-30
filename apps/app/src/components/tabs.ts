/** PRD 6.1 하단 탭: 보관함 · 검색 · 공유 노트 · 알림 (네이티브·웹 탭이 같은 정의를 쓴다) */
export const TABS = [
  { name: 'index', href: '/', label: '보관함', sf: { default: 'tray', selected: 'tray.fill' }, md: 'inbox' },
  { name: 'search', href: '/search', label: '검색', sf: { default: 'magnifyingglass', selected: 'magnifyingglass' }, md: 'search' },
  { name: 'notes', href: '/notes', label: '공유 노트', sf: { default: 'person.2', selected: 'person.2.fill' }, md: 'group' },
  { name: 'alerts', href: '/alerts', label: '알림', sf: { default: 'bell', selected: 'bell.fill' }, md: 'notifications' },
] as const;

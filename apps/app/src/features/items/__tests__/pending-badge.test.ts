import { applyOps, type QueueOp } from '@/lib/offline-queue/queue';

import { pendingCount } from '../item-filters';
import { itemHref } from '../item-href';
import { badgeValue } from '../pending-badge';
import type { Item } from '../types';

// 기대값 출처: PRD ITEM-05 "앱 아이콘 배지 = pending 개수, 개수 변경 시 즉시 갱신",
// web-mvp 2-2 "서버 목록을 받은 뒤 pending 개수로 갱신, 0이면 지움, 로그아웃 시 지움",
// ITEM-02 "목록에서 '정보 입력 필요' 배지, 탭하면 S-INPUT".

describe('ITEM-05 배지 값 (badgeValue)', () => {
  it('로그아웃(login)이면 0 → 배지를 지운다', () => {
    expect(badgeValue({ route: 'login', userId: undefined, fetched: false, count: 3 })).toBe(0);
  });

  it('앱에 들어왔고 서버 목록을 받았으면 pending 개수', () => {
    expect(badgeValue({ route: 'app', userId: 'u', fetched: true, count: 3 })).toBe(3);
    expect(badgeValue({ route: 'app', userId: 'u', fetched: true, count: 0 })).toBe(0);
  });

  it('서버 목록을 받기 전에는 바꾸지 않는다 (업로드 대기분만 세어 숫자가 줄었다 늘지 않게)', () => {
    expect(badgeValue({ route: 'app', userId: 'u', fetched: false, count: 1 })).toBeNull();
  });

  it('로딩·온보딩·오류 중에는 바꾸지 않는다', () => {
    for (const route of ['loading', 'onboarding', 'error'] as const) {
      expect(badgeValue({ route, userId: 'u', fetched: true, count: 2 })).toBeNull();
    }
  });

  it('개수 변경 시 즉시 갱신: S-INPUT에서 제목을 넣으면(대기열 수정) 서버 반영 전에도 배지 값이 바로 줄어든다', () => {
    const server: Item[] = ['a', 'b'].map((id) => ({
      id,
      url: `https://x.com/u/status/${id}`,
      url_raw: null,
      platform: 'x',
      is_closed: true,
      title: null,
      category_id: null,
      memo: null,
      is_done: false,
      done_at: null,
      created_at: '2026-12-01T00:00:00Z',
      og_image_url: null,
      og_title_suggestion: null,
      status: 'pending',
    }));
    const titled: QueueOp = { opId: 'o', kind: 'update', id: 'a', userId: 'u', at: '2026-12-01T01:00:00Z', data: { title: '제목' } };
    const before = badgeValue({ route: 'app', userId: 'u', fetched: true, count: pendingCount(applyOps(server, [], 'u')) });
    const after = badgeValue({ route: 'app', userId: 'u', fetched: true, count: pendingCount(applyOps(server, [titled], 'u')) });
    expect([before, after]).toEqual([2, 1]);
  });
});

describe('ITEM-02 카드 탭 이동 (itemHref)', () => {
  it('제목 없는(pending) 항목을 누르면 S-INPUT (카드 경로)', () => {
    expect(itemHref({ id: 'p1', status: 'pending' })).toEqual({ pathname: '/items/[id]/input', params: { id: 'p1', via: 'card' } });
  });

  it('제목 있는(ready) 항목은 상세', () => {
    expect(itemHref({ id: 'r1', status: 'ready' })).toEqual({ pathname: '/items/[id]', params: { id: 'r1' } });
  });
});

/**
 * RESURF-01 기대값(PRD 7.10): "조건: 미완료, pending 아님, last_viewed_at이 21일 이상 전. 최대 3개, 오래 안 본 순.
 * 카테고리 '전체'·상태 '전체'일 때만 표시"
 */
import { daysUnseen, resurfaceItems, showResurface } from '../resurface';

const NOW = new Date('2026-12-22T12:00:00.000Z');
const ago = (days: number, extraMs = 0) => new Date(NOW.getTime() - days * 86_400_000 - extraMs).toISOString();
const item = (id: string, over: Partial<{ is_done: boolean; status: 'ready' | 'pending'; last_viewed_at: string | null }> = {}) => ({
  id,
  is_done: false,
  status: 'ready' as const,
  last_viewed_at: ago(30),
  ...over,
});

describe('RESURF-01 다시 볼 때가 됐어요', () => {
  it('경계: 정확히 21일 전은 포함, 21일이 안 된 것(20일 23시간)은 제외', () => {
    const r = resurfaceItems([item('d21', { last_viewed_at: ago(21) }), item('d20', { last_viewed_at: ago(20, 23 * 3_600_000) })], NOW);
    expect(r.map((i) => i.id)).toEqual(['d21']);
  });

  it('완료한 항목·제목 없는(pending) 항목·본 시각이 없는(기기에만 있는) 항목은 제외', () => {
    const r = resurfaceItems(
      [item('done', { is_done: true }), item('pending', { status: 'pending' }), item('local', { last_viewed_at: null }), item('ok')],
      NOW,
    );
    expect(r.map((i) => i.id)).toEqual(['ok']);
  });

  it('최대 3개, 오래 안 본 순', () => {
    const r = resurfaceItems(
      [item('a', { last_viewed_at: ago(22) }), item('b', { last_viewed_at: ago(90) }), item('c', { last_viewed_at: ago(40) }), item('d', { last_viewed_at: ago(60) })],
      NOW,
    );
    expect(r.map((i) => i.id)).toEqual(['b', 'd', 'c']);
  });

  it('안 본 일수 (카드 문구)', () => {
    expect(daysUnseen(ago(21), NOW)).toBe(21);
    expect(daysUnseen(ago(20, 23 * 3_600_000), NOW)).toBe(20);
  });

  it('카테고리 "전체"·상태 "전체"일 때만 보인다', () => {
    expect(showResurface('all', 'all')).toBe(true);
    expect(showResurface('all', 'todo')).toBe(false);
    expect(showResurface('all', 'done')).toBe(false);
    expect(showResurface('cat-1', 'all')).toBe(false);
  });
});

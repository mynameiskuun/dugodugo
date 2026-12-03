/**
 * RESURF-01·02 화면 연결. 기대값(PRD 7.10): "홈 상단 '다시 볼 때가 됐어요' 가로 카드, 최대 3개", "상세를 열면 last_viewed_at 갱신".
 * 서버 기록·경합은 통합 테스트(resurface.int.test.ts)가 맡는다.
 */
import { render, renderHook, screen } from '@testing-library/react-native';

import { ResurfaceStrip } from '../components/resurface-strip';
import { useMarkViewedOnOpen } from '../resurface';
import type { Item } from '../types';

jest.mock('expo-router', () => ({ Link: ({ children }: { children: React.ReactNode }) => children }));

const NOW = new Date('2026-12-22T12:00:00.000Z');
const item = (id: string, title: string, daysAgo: number) =>
  ({ id, title, status: 'ready', is_done: false, last_viewed_at: new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString() }) as Item;

describe('RESURF-01 카드', () => {
  it('제목·"N일 동안 안 봤어요"를 보여 준다', async () => {
    await render(<ResurfaceStrip items={[item('a', '성수 소금빵', 30), item('b', '제주 여행', 21)]} now={NOW} />);
    expect(screen.getByText('다시 볼 때가 됐어요')).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: '성수 소금빵, 30일 동안 안 봤어요' })).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: '제주 여행, 21일 동안 안 봤어요' })).toBeOnTheScreen();
  });

  it('다시 볼 항목이 없으면 영역 자체를 그리지 않는다', async () => {
    await render(<ResurfaceStrip items={[]} now={NOW} />);
    expect(screen.queryByText('다시 볼 때가 됐어요')).toBeNull();
  });
});

describe('RESURF-02 상세를 열면 기록', () => {
  it('항목이 화면에 뜬 뒤 한 번만 기록, 다시 그려도 반복하지 않고, 다른 항목을 열면 다시 기록', async () => {
    const calls: string[] = [];
    const mark = (u: string, id: string) => calls.push(`${u}:${id}`);
    const { rerender } = await renderHook((p: { id: string; loaded: boolean }) => useMarkViewedOnOpen('u1', p.id, p.loaded, mark), {
      initialProps: { id: 'i1', loaded: false },
    });
    expect(calls).toEqual([]); // 항목을 아직 못 찾음 (없는 항목이면 기록하지 않는다)
    await rerender({ id: 'i1', loaded: true });
    await rerender({ id: 'i1', loaded: true });
    expect(calls).toEqual(['u1:i1']);
    await rerender({ id: 'i2', loaded: true });
    expect(calls).toEqual(['u1:i1', 'u1:i2']);
  });

  it('로그인 정보가 없으면 기록하지 않는다', async () => {
    const calls: string[] = [];
    await renderHook(() => useMarkViewedOnOpen(undefined, 'i1', true, () => calls.push('x')));
    expect(calls).toEqual([]);
  });
});

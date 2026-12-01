/**
 * SHOT-01 "입력 화면과 상세 화면 모두에서 + 추가, × 삭제. 삭제는 즉시 반영, 실행 취소 토스트 5초", "0~10장",
 * SHOT-06 "폐쇄형 아이템 입력 화면에 '원본이 삭제돼도 볼 수 있도록 보관용으로 붙여 두세요' 표시".
 */
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import { ItemInput } from '@/features/items/components/item-input';
import { pickThumbnail } from '@/features/preview/thumbnail';
import { classifyStorage } from '@/features/items/item-remote';
import type { DisplayShot } from '@/lib/offline-queue/queue';

import { ShotStrip } from '../components/shot-strip';
import { UNDO_MS, useUndoableDelete } from '../use-undoable-delete';

const shot = (id: string, local = false): DisplayShot => ({ id, item_id: 'i', sort_order: 0, storage_path: local ? null : `u/i/${id}.jpg`, local });

describe('SHOT-01 실행 취소 5초 (useUndoableDelete)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('지우면 바로 숨기고, 5초가 지나야 실제로 지운다 (4.999초에는 아직)', async () => {
    const committed: string[] = [];
    const { result } = await renderHook(() => useUndoableDelete((id) => committed.push(id)));
    await act(async () => result.current.remove('s1'));
    expect(result.current.hidden).toEqual(['s1']);
    expect(result.current.last).toBe('s1');
    await act(async () => jest.advanceTimersByTime(UNDO_MS - 1));
    expect(committed).toEqual([]);
    await act(async () => jest.advanceTimersByTime(1));
    expect(committed).toEqual(['s1']);
    expect(result.current.hidden).toEqual([]);
  });

  it('5초 안에 실행 취소하면 지우지 않고 다시 보인다', async () => {
    const committed: string[] = [];
    const { result } = await renderHook(() => useUndoableDelete((id) => committed.push(id)));
    await act(async () => result.current.remove('s1'));
    await act(async () => jest.advanceTimersByTime(UNDO_MS - 1));
    await act(async () => result.current.undo('s1'));
    await act(async () => jest.advanceTimersByTime(10_000));
    expect(committed).toEqual([]);
    expect(result.current.hidden).toEqual([]);
  });

  it('화면을 떠나면 기다리던 삭제를 바로 확정한다 (숨긴 장이 다시 나타나지 않게)', async () => {
    const committed: string[] = [];
    const { result, unmount } = await renderHook(() => useUndoableDelete((id) => committed.push(id)));
    await act(async () => {
      result.current.remove('s1');
      result.current.remove('s2');
    });
    await unmount();
    expect(committed.sort()).toEqual(['s1', 's2']);
  });

  it('같은 장을 두 번 지워도 한 번만 지운다', async () => {
    const committed: string[] = [];
    const { result } = await renderHook(() => useUndoableDelete((id) => committed.push(id)));
    await act(async () => {
      result.current.remove('s1');
      result.current.remove('s1');
    });
    await act(async () => jest.advanceTimersByTime(UNDO_MS));
    expect(committed).toEqual(['s1']);
  });
});

describe('SHOT-01 스크린샷 줄 (ShotStrip)', () => {
  const noop = () => {};

  it('개수 n/10, 장마다 × 삭제, + 추가', async () => {
    const deleted: string[] = [];
    let added = 0;
    await render(<ShotStrip shots={[shot('a'), shot('b')]} uris={{}} canAdd onAdd={() => (added += 1)} onDelete={(id) => deleted.push(id)} />);
    expect(screen.getByLabelText('스크린샷 2장, 최대 10장')).toHaveTextContent('2/10');
    await fireEvent.press(screen.getByRole('button', { name: '스크린샷 2 삭제' }));
    await fireEvent.press(screen.getByRole('button', { name: '스크린샷 추가' }));
    expect(deleted).toEqual(['b']);
    expect(added).toBe(1);
  });

  it('경계: 9장이면 + 추가가 있고, 10장이면 숨기고 안내한다', async () => {
    const nine = Array.from({ length: 9 }, (_, i) => shot(`s${i}`));
    const { rerender } = await render(<ShotStrip shots={nine} uris={{}} canAdd onAdd={noop} onDelete={noop} />);
    expect(screen.getByRole('button', { name: '스크린샷 추가' })).toBeOnTheScreen();
    await rerender(<ShotStrip shots={[...nine, shot('s9')]} uris={{}} canAdd onAdd={noop} onDelete={noop} />);
    expect(screen.queryByRole('button', { name: '스크린샷 추가' })).toBeNull();
    expect(screen.getByText('스크린샷은 10장까지 붙일 수 있어요')).toBeOnTheScreen();
  });

  it('업로드 전 장에는 "대기" 표시', async () => {
    await render(<ShotStrip shots={[shot('a', true)]} uris={{}} canAdd onAdd={noop} onDelete={noop} />);
    expect(screen.getByText('대기')).toBeOnTheScreen();
  });

  it('사진 선택기를 쓸 수 없으면 + 추가를 숨긴다 (네이티브 보류 단계)', async () => {
    await render(<ShotStrip shots={[]} uris={{}} canAdd={false} onAdd={noop} onDelete={noop} />);
    expect(screen.queryByRole('button', { name: '스크린샷 추가' })).toBeNull();
  });
});

describe('SHOT-06 폐쇄형 입력 화면 안내', () => {
  const base = {
    id: 'i',
    url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/',
    url_raw: null,
    platform: 'instagram',
    is_closed: true,
    title: null,
    category_id: null,
    memo: null,
  };
  const props = { categories: [], onComplete: () => {}, onLater: () => {}, shots: <Text>스크린샷 영역</Text> };

  it('폐쇄형이면 스크린샷 영역과 보관 안내가 보인다', async () => {
    await render(<ItemInput item={base} {...props} />);
    expect(screen.getByText('원본이 삭제돼도 볼 수 있도록 보관용으로 붙여 두세요')).toBeOnTheScreen();
    expect(screen.getByText('스크린샷 영역')).toBeOnTheScreen();
  });

  it('개방형이면 안내 없이 스크린샷 영역만', async () => {
    await render(<ItemInput item={{ ...base, url: 'https://www.youtube.com/watch?v=a', platform: 'youtube', is_closed: false }} {...props} />);
    expect(screen.queryByText(/보관용으로 붙여 두세요/)).toBeNull();
    expect(screen.getByText('스크린샷 영역')).toBeOnTheScreen();
  });
});

describe('PREVIEW-05 ① 첫 스크린샷 썸네일', () => {
  it('서명 URL·업로드 전 기기 이미지(blob:)를 쓴다', () => {
    expect(pickThumbnail({ firstShotUri: 'http://127.0.0.1:54321/storage/v1/object/sign/shots/a.jpg?token=x', isClosed: true })).toMatchObject({ source: 'shot' });
    expect(pickThumbnail({ firstShotUri: 'blob:http://localhost:8081/abc', ogImageUrl: 'https://i.ytimg.com/a.jpg', isClosed: false })).toMatchObject({
      source: 'shot',
    });
  });
  it('이상한 주소는 쓰지 않고 다음 순위로', () => {
    expect(pickThumbnail({ firstShotUri: 'javascript:alert(1)', ogImageUrl: 'https://i.ytimg.com/a.jpg', isClosed: false })).toMatchObject({ source: 'og' });
  });
});

describe('SHOT-03 Storage 오류 분류 (대기열이 막히지 않게)', () => {
  it.each([
    [{ status: 403, message: 'new row violates row-level security policy' }, 'drop'], // 정책 위반은 다시 보내도 실패
    [{ status: 413, message: 'Payload too large' }, 'drop'],
    [{ status: 400, message: 'mime type image/png is not supported' }, 'drop'],
    [{ status: 400, message: 'jwt expired' }, 'retry'], // 만료 토큰은 상태 코드와 무관하게 재시도
    [{ status: 401, message: 'unauthorized' }, 'retry'],
    [{ status: 503, message: 'unavailable' }, 'retry'],
    [{ message: 'Failed to fetch' }, 'retry'], // 응답 없음
    [null, 'ok'],
  ])('%j → %s', (error, expected) => {
    expect(classifyStorage(error)).toBe(expected);
  });
});

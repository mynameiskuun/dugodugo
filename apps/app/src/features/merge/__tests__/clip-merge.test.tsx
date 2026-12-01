/**
 * CLIP-01~04 + SHARE-02 이미지 붙이기 (M5-2).
 * 기대값: CLIP-03 "링크만 있는 아이템과 스크린샷만 있는 아이템이 5분 이내 … '같은 게시물인가요?' [하나로 합치기] [아니요],
 * [아니요]는 그 쌍에 대해 다시 묻지 않음", 부록 B "복사한 {플랫폼} 링크를 저장할까요?", CLIP-02 "[저장] [닫기], 저장 시 SHARE와 동일",
 * CLIP-04 "[이 링크 연결]", PRD 12장 "이미지 11장 이상 → 앞 10장, '10장까지 저장돼요'", SHARE-02 "URL과 이미지 → 하나의 아이템".
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ClipBanner } from '@/features/clipboard/components/clip-banner';
import { LinkConnect } from '@/features/clipboard/components/link-connect';
import { clipBannerText, clipOffer, linkPatchFrom } from '@/features/clipboard/clip-offer';
import type { Item } from '@/features/items/types';
import { attachSharedImages, noteFor, parseShareNote, SHARE_NOTE_TEXT } from '@/features/share/share-images';
import { parseShare, sharedFilesId } from '@/features/share/share-intake';
import type { DisplayShot } from '@/lib/offline-queue/queue';

import { MergeBanner } from '../components/merge-banner';
import { findMergeCandidate, MERGE_WINDOW_MS, mergeErrorMessage, pairKey, planDismissSync } from '../merge-candidates';

// 브라우저 클립보드 API 경계 (지원 여부만 바꿔 본다)
let mockCanRead = true;
jest.mock('@/lib/clipboard', () => ({ canReadClipboard: () => mockCanRead, readClipboardText: async () => null }));
afterEach(() => {
  mockCanRead = true;
});

const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const at = (ms: number) => new Date(T0 + ms).toISOString();
const item = (id: string, url: string | null, ms: number, over: Partial<Item> = {}): Item => ({
  id,
  url,
  url_raw: url,
  platform: url ? 'instagram' : null,
  is_closed: !!url,
  title: null,
  category_id: null,
  memo: null,
  is_done: false,
  done_at: null,
  status: 'pending',
  created_at: at(ms),
  og_image_url: null,
  og_title_suggestion: null,
  ...over,
});
const shot = (itemId: string, n = 0, local = false): DisplayShot => ({ id: `${itemId}-s${n}`, item_id: itemId, sort_order: n, storage_path: local ? null : 'p', local });
const none = new Set<string>();

describe('CLIP-03 병합 제안 대상', () => {
  const link = item('L', 'https://www.instagram.com/reel/A/', 0);
  const shotItem = item('S', null, 2 * 60_000);

  it('링크만 + 스크린샷만, 5분 안 → 제안', () => {
    expect(findMergeCandidate({ items: [link, shotItem], shots: [shot('S'), shot('S', 1)], dismissed: none, pendingItemIds: none })).toEqual({
      link,
      shot: shotItem,
      shotCount: 2,
    });
  });

  it('경계: 정확히 5분은 제안, 5분 1ms는 아님 (순서 무관)', () => {
    const at5 = item('S5', null, MERGE_WINDOW_MS);
    expect(findMergeCandidate({ items: [link, at5], shots: [shot('S5')], dismissed: none, pendingItemIds: none })?.shot.id).toBe('S5');
    const over = item('S6', null, MERGE_WINDOW_MS + 1);
    expect(findMergeCandidate({ items: [link, over], shots: [shot('S6')], dismissed: none, pendingItemIds: none })).toBeNull();
    const before = item('S7', null, -MERGE_WINDOW_MS); // 스크린샷이 먼저 저장된 경우도
    expect(findMergeCandidate({ items: [link, before], shots: [shot('S7')], dismissed: none, pendingItemIds: none })?.shot.id).toBe('S7');
  });

  it('[아니요]한 쌍은 다시 묻지 않는다', () => {
    expect(findMergeCandidate({ items: [link, shotItem], shots: [shot('S')], dismissed: new Set([pairKey('L', 'S')]), pendingItemIds: none })).toBeNull();
  });

  it('링크 아이템에 스크린샷이 있거나, 스크린샷 아이템에 링크가 있거나, 스크린샷이 0장이면 대상 아님', () => {
    expect(findMergeCandidate({ items: [link, shotItem], shots: [shot('L'), shot('S')], dismissed: none, pendingItemIds: none })).toBeNull();
    expect(findMergeCandidate({ items: [link, shotItem], shots: [], dismissed: none, pendingItemIds: none })).toBeNull();
    const both = item('B', 'https://x.com/a/status/1', 60_000);
    expect(findMergeCandidate({ items: [link, both], shots: [shot('B')], dismissed: none, pendingItemIds: none })).toBeNull();
  });

  it('업로드 대기 중인 아이템·장이 있으면 제안하지 않는다 (서버에서 합치므로)', () => {
    expect(findMergeCandidate({ items: [link, shotItem], shots: [shot('S')], dismissed: none, pendingItemIds: new Set(['L']) })).toBeNull();
    expect(findMergeCandidate({ items: [link, shotItem], shots: [shot('S', 0, true)], dismissed: none, pendingItemIds: none })).toBeNull();
  });

  it('여러 쌍이면 가장 최근에 저장된 쌍', () => {
    const newLink = item('L2', 'https://www.tiktok.com/@a/video/1', 60 * 60_000);
    const newShot = item('S2', null, 61 * 60_000);
    const pair = findMergeCandidate({ items: [link, shotItem, newLink, newShot], shots: [shot('S'), shot('S2')], dismissed: none, pendingItemIds: none });
    expect([pair?.link.id, pair?.shot.id]).toEqual(['L2', 'S2']);
  });

  it('같은 시각이면 시간 차가 작은 쌍', () => {
    const l = item('L3', 'https://www.tiktok.com/@a/video/2', 10 * 60_000);
    const far = item('Sfar', null, 10 * 60_000 - 4 * 60_000);
    const near = item('Snear', null, 10 * 60_000 - 60_000);
    const pair = findMergeCandidate({ items: [far, l, near], shots: [shot('Sfar'), shot('Snear')], dismissed: none, pendingItemIds: none });
    expect(pair?.shot.id).toBe('Snear');
  });

  it('RPC 오류 문구', () => {
    expect(mergeErrorMessage('SHOT_LIMIT: …')).toMatch(/10장을 넘어요/);
    expect(mergeErrorMessage('MERGE_NOT_FOUND')).toMatch(/합칠 수 없는/);
    expect(mergeErrorMessage('MERGE_CHANGED: …')).toMatch(/바뀌었어요/);
    expect(mergeErrorMessage(undefined)).toMatch(/다시 시도/);
  });
});

describe('CLIP-03 배너', () => {
  const pair = { link: item('L', 'https://www.instagram.com/reel/A/', 0), shot: item('S', null, 1, { title: '성수 소금빵 카페' }), shotCount: 2 };

  it('부록 B "같은 게시물인가요?" + [하나로 합치기] [아니요]', async () => {
    const pressed: string[] = [];
    await render(<MergeBanner pair={pair} busy={false} error={null} onMerge={() => pressed.push('merge')} onDismiss={() => pressed.push('no')} />);
    expect(screen.getByText('같은 게시물인가요?')).toBeOnTheScreen();
    expect(screen.getByText('Instagram 링크 · 성수 소금빵 카페')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '하나로 합치기' }));
    await fireEvent.press(screen.getByRole('button', { name: '아니요' }));
    expect(pressed).toEqual(['merge', 'no']);
  });

  it('합치는 중에는 다시 누를 수 없고, 실패하면 안내', async () => {
    const pressed: string[] = [];
    await render(<MergeBanner pair={pair} busy error="합치지 못했어요" onMerge={() => pressed.push('merge')} onDismiss={() => {}} />);
    await fireEvent.press(screen.getByRole('button', { name: '하나로 합치기' }));
    expect(pressed).toEqual([]);
    expect(screen.getByText('합치지 못했어요')).toBeOnTheScreen();
  });
});

describe('CLIP-01·02 클립보드 링크 저장 (웹: 버튼을 눌러야 읽음)', () => {
  it('링크를 정규화해 플랫폼 이름과 함께 제안', () => {
    expect(clipOffer('이거 봐 https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2')).toMatchObject({
      label: 'Instagram',
      link: { url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/', platform: 'instagram', isClosed: true },
    });
    expect(clipBannerText('Instagram')).toBe('복사한 Instagram 링크를 저장할까요?');
  });
  it('링크가 없으면 제안하지 않는다', () => {
    expect(clipOffer('그냥 글자')).toBeNull();
    expect(clipOffer('')).toBeNull();
    expect(clipOffer(null)).toBeNull();
  });

  it('[복사한 링크 저장] → 배너 → [저장]이면 그 링크로 공유 흐름, [닫기]면 아무것도 저장하지 않는다', async () => {
    const saved: string[] = [];
    await render(<ClipBanner onSave={(o) => saved.push(o.link.url)} read={async () => 'https://youtu.be/dQw4w9WgXcQ'} />);
    await fireEvent.press(screen.getByRole('button', { name: '복사한 링크 저장' }));
    expect(screen.getByText('복사한 YouTube 링크를 저장할까요?')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: '닫기' }));
    expect(saved).toEqual([]);
    await fireEvent.press(screen.getByRole('button', { name: '복사한 링크 저장' }));
    await fireEvent.press(screen.getByRole('button', { name: '저장' }));
    expect(saved).toEqual(['https://www.youtube.com/watch?v=dQw4w9WgXcQ']);
  });

  it('클립보드에 링크가 없거나 읽지 못하면 안내', async () => {
    const { rerender } = await render(<ClipBanner onSave={() => {}} read={async () => '메모만'} />);
    await fireEvent.press(screen.getByRole('button', { name: '복사한 링크 저장' }));
    expect(screen.getByText('복사한 내용에 링크가 없어요')).toBeOnTheScreen();
    await rerender(<ClipBanner onSave={() => {}} read={async () => null} />);
    await fireEvent.press(screen.getByRole('button', { name: '복사한 링크 저장' }));
    expect(screen.getByText(/클립보드를 읽지 못했어요/)).toBeOnTheScreen();
  });
});

describe('CLIP-04 링크 연결', () => {
  it('복사한 링크를 정규화·플랫폼 판별해 연결한다', async () => {
    const patches: unknown[] = [];
    await render(<LinkConnect onConnect={(p) => void patches.push(p)} read={async () => 'https://vm.tiktok.com/ZMabc/'} />);
    await fireEvent.press(screen.getByRole('button', { name: '복사한 링크 연결' }));
    expect(patches).toEqual([{ url: 'https://vm.tiktok.com/ZMabc/', url_raw: 'https://vm.tiktok.com/ZMabc/', platform: 'tiktok', is_closed: true }]);
  });
  it('링크가 없으면 연결하지 않고 안내', async () => {
    const patches: unknown[] = [];
    await render(<LinkConnect onConnect={(p) => void patches.push(p)} read={async () => '글자'} />);
    await fireEvent.press(screen.getByRole('button', { name: '복사한 링크 연결' }));
    expect(patches).toEqual([]);
    expect(screen.getByText('복사한 내용에 링크가 없어요')).toBeOnTheScreen();
  });
  it('linkPatchFrom: 개방형이면 is_closed false (미리보기 채우기 대상)', () => {
    expect(linkPatchFrom(clipOffer('https://blog.naver.com/moa/1')!)).toMatchObject({ platform: 'naver_blog', is_closed: false });
  });
});

describe('SHARE-02 공유 이미지 → 아이템 (share-images)', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

  it('/share의 files 값은 UUID만 받는다', () => {
    expect(sharedFilesId(ID)).toBe(ID);
    expect(sharedFilesId('../../etc')).toBeUndefined();
    expect(sharedFilesId(undefined)).toBeUndefined();
  });

  it('링크 + 이미지 → 링크 아이템에 이미지 id가 함께 (하나의 아이템)', () => {
    expect(parseShare({ text: 'https://x.com/a/status/1', files: ID })).toMatchObject({ kind: 'link', filesId: ID });
  });

  it('보관함 이미지를 붙이고 보관분을 지운다. 12장 공유 → 10장 붙이고 2장은 넘친 몫', async () => {
    const removed: string[] = [];
    const files = Array.from({ length: 10 }, (_, i) => new Blob([`${i}`]));
    const got: number[] = [];
    const r = await attachSharedImages(
      {
        inbox: { take: async () => ({ files, total: 12, rejected: 0 }), remove: async (id) => void removed.push(id) },
        addShots: async (f) => (got.push(f.length), { added: f.length, failed: 0, skipped: 0 }),
      },
      ID,
    );
    expect(got).toEqual([10]);
    expect(r).toEqual({ added: 10, failed: 0, skipped: 2 });
    expect(removed).toEqual([ID]);
    expect(SHARE_NOTE_TEXT[noteFor(r!)!]).toBe('10장까지 저장돼요');
  });

  it('보관분이 없으면(이미 처리됨) 아무것도 붙이지 않는다', async () => {
    let called = false;
    const r = await attachSharedImages({ inbox: { take: async () => null, remove: async () => {} }, addShots: async () => ((called = true), { added: 0, failed: 0, skipped: 0 }) }, ID);
    expect(r).toBeNull();
    expect(called).toBe(false);
  });

  it('안내 문구: 넘친 몫이 우선, 없으면 열지 못한 이미지, 둘 다 없으면 없음', () => {
    expect(noteFor({ skipped: 1, failed: 1 })).toBe('shot_limit');
    expect(noteFor({ skipped: 0, failed: 1 })).toBe('shot_failed');
    expect(noteFor({ skipped: 0, failed: 0 })).toBeNull();
    expect(parseShareNote('shot_limit')).toBe('shot_limit');
    expect(parseShareNote('evil')).toBeNull();
  });
});

describe('CLIP-03 [아니요] 기록 동기화 (planDismissSync)', () => {
  const live = new Set(['L', 'S', 'L2', 'S2']);
  it('기기에만 있는 기록(오프라인 거절)은 서버로 보내고 기기에도 남긴다', () => {
    expect(planDismissSync(['L|S'], [], live)).toEqual({ toSend: ['L|S'], keep: ['L|S'] });
  });
  it('서버에 반영된 기록은 다시 보내지 않고 기기에서 지운다', () => {
    expect(planDismissSync(['L|S', 'L2|S2'], ['L|S'], live)).toEqual({ toSend: ['L2|S2'], keep: ['L2|S2'] });
  });
  it('합쳐졌거나 지워진 아이템의 기록은 보내지 않고 지운다 (외래 키 오류로 영원히 실패하지 않게)', () => {
    expect(planDismissSync(['L|gone', 'gone|S'], [], live)).toEqual({ toSend: [], keep: [] });
  });
});

describe('CLIP-01 웹: 클립보드 API가 없으면 버튼을 숨긴다', () => {
  it('지원하지 않는 브라우저', async () => {
    mockCanRead = false;
    await render(<ClipBanner onSave={() => {}} read={async () => 'https://youtu.be/a'} />);
    expect(screen.queryByRole('button', { name: '복사한 링크 저장' })).toBeNull();
  });
});

describe('SHARE-02 공유 이미지 안내 집계', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
  it('넘친 몫 = 보관함이 버린 장 + 아이템 10장 제한으로 못 붙인 장, 너무 큰 장은 "열지 못함"', async () => {
    const r = await attachSharedImages(
      {
        inbox: { take: async () => ({ files: [new Blob(['a']), new Blob(['b'])], total: 4, rejected: 1 }), remove: async () => {} },
        addShots: async () => ({ added: 1, failed: 0, skipped: 1 }),
      },
      ID,
    );
    expect(r).toEqual({ added: 1, failed: 1, skipped: 3 });
  });
});

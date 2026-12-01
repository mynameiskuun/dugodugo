/**
 * PREVIEW-05 화면 연결과 웹 이미지, PREVIEW-01 호출 결과 해석.
 * 기대값: PREVIEW-05 "카드 썸네일 우선순위"(카드·상세에 표시), PREVIEW-03 "실패 시 플랫폼 블록",
 * PREVIEW-01 "개방형 서버 og", web-mvp 2-3(400은 다시 묻지 않음, 서버에 닿지 못하면 재시도, `<img referrerPolicy="no-referrer">`).
 */
import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ItemCard } from '@/features/items/components/item-card';
import type { Item } from '@/features/items/types';
import type { Database } from '@/lib/supabase/database.types';

import { ThumbnailImage } from '../components/thumbnail-image.web';
import { requestOpenMetadata } from '../metadata-api';
import { RETRY_AFTER_MS, RETRY_TRANSIENT_MS } from '../open-metadata';

jest.mock('expo-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

const hidden = { includeHiddenElements: true };

type HostNode = { type: string; props: Record<string, unknown>; children: (HostNode | string)[] };
/** 렌더 트리에서 DOM 태그(host) 찾기 — 웹 전용 <img>는 testID 조회 대상이 아니다 */
function findHost(node: unknown, type: string): HostNode | null {
  if (!node || typeof node !== 'object') return null;
  const n = node as HostNode;
  if (n.type === type) return n;
  for (const c of n.children ?? []) {
    const found = findHost(c, type);
    if (found) return found;
  }
  return null;
}
const base: Item = {
  id: 'a',
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  url_raw: 'https://youtu.be/dQw4w9WgXcQ',
  platform: 'youtube',
  is_closed: false,
  title: 'Never Gonna',
  category_id: null,
  memo: null,
  is_done: false,
  done_at: null,
  status: 'ready',
  created_at: '2026-12-01T00:00:00Z',
  og_image_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
  og_title_suggestion: 'Never Gonna Give You Up',
};

describe('PREVIEW-05 보관함 카드에 썸네일이 연결돼 있다', () => {
  it('개방형 og 이미지가 있는 카드는 이미지를 그린다', async () => {
    await render(<ItemCard item={base} categoryName={null} />);
    expect(screen.getByTestId('thumbnail-image', hidden)).toBeOnTheScreen();
  });

  it('폐쇄형 카드는 플랫폼 블록 "Instagram"', async () => {
    await render(
      <ItemCard
        item={{ ...base, url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/', platform: 'instagram', is_closed: true, og_image_url: null }}
        categoryName={null}
      />,
    );
    expect(screen.getByTestId('thumbnail-block', hidden)).toHaveTextContent('Instagram');
  });
});

describe('PREVIEW-03 웹 이미지(<img>)', () => {
  it('리퍼러를 보내지 않고, 로드 실패·성공을 알린다', async () => {
    const events: string[] = [];
    await render(<ThumbnailImage uri={base.og_image_url!} testID="img" onLoad={() => events.push('load')} onError={() => events.push('error')} />);
    const img = findHost(screen.root, 'img');
    if (!img) throw new Error('img가 없다');
    expect(img.props.referrerPolicy).toBe('no-referrer');
    expect(img.props.src).toBe(base.og_image_url);
    expect(img.props.alt).toBe('');
    await fireEvent(img as never, 'error');
    await fireEvent(img as never, 'load');
    expect(events).toEqual(['error', 'load']);
  });
});

describe('PREVIEW-01 Edge Function 호출 결과 해석 (requestOpenMetadata)', () => {
  /** functions.invoke만 있는 가짜 클라이언트 (DB·RLS가 아니라 HTTP 응답 해석만 본다) */
  const clientReturning = (result: { data: unknown; error: unknown }) =>
    ({ functions: { invoke: async () => result } }) as unknown as SupabaseClient<Database>;
  const httpError = (status: number) => new FunctionsHttpError(new Response('{}', { status }));

  it('og 값 → 저장할 값 + 7일', async () => {
    const client = clientReturning({ data: { title: '제목', image_url: 'https://i.ytimg.com/a.jpg', site_name: 'YouTube' }, error: null });
    await expect(requestOpenMetadata(client, base.url!)).resolves.toEqual({
      kind: 'done',
      patch: { og_title_suggestion: '제목', og_image_url: 'https://i.ytimg.com/a.jpg' },
      retryAfterMs: RETRY_AFTER_MS,
    });
  });

  it('서버가 상대 사이트에 닿지 못함(failed:network) → 저장할 값 없음 + 1시간', async () => {
    const client = clientReturning({ data: { title: null, image_url: null, site_name: null, failed: 'network' }, error: null });
    await expect(requestOpenMetadata(client, base.url!)).resolves.toEqual({ kind: 'done', patch: null, retryAfterMs: RETRY_TRANSIENT_MS });
  });

  it('400(잘못된 주소)은 다시 물어도 같다 → 7일', async () => {
    await expect(requestOpenMetadata(clientReturning({ data: null, error: httpError(400) }), base.url!)).resolves.toEqual({
      kind: 'done',
      patch: null,
      retryAfterMs: RETRY_AFTER_MS,
    });
  });

  it.each([401, 500, 503])('%i → 재시도 대상 (기록하지 않음)', async (status) => {
    await expect(requestOpenMetadata(clientReturning({ data: null, error: httpError(status) }), base.url!)).resolves.toEqual({
      kind: 'retry',
    });
  });

  it('연결 실패 → 재시도 대상', async () => {
    const error = new FunctionsFetchError(new TypeError('Failed to fetch'));
    await expect(requestOpenMetadata(clientReturning({ data: null, error }), base.url!)).resolves.toEqual({ kind: 'retry' });
  });
});

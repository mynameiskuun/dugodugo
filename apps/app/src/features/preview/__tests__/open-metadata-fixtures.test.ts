/// <reference types="node" />
/**
 * PREVIEW-01: 실제 사이트 응답(__fixtures__, 2026-12-01 저장, 스크립트·nonce 제거)으로 og 해석 퇴행을 잡는다 (docs/testing.md 2장).
 * 기대값은 그날 실제 페이지의 og 태그 값.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fetchOpenMetadata, parseOpenGraph, type FetchLike } from '../../../../../../supabase/functions/_shared/open-metadata';

const fixture = (name: string) => readFileSync(join(__dirname, '../__fixtures__', name), 'utf8');

describe('PREVIEW-01 실제 응답 fixture', () => {
  it('YouTube 영상 페이지', () => {
    expect(parseOpenGraph(fixture('youtube-watch.head.html'), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual({
      title: 'Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)',
      image_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
      site_name: 'YouTube',
    });
  });

  it('YouTube처럼 og 태그 앞에 약 0.86MB 스크립트가 있어도 스트림으로 읽어 낸다', async () => {
    // 실제 응답: <head> 안 인라인 스크립트 뒤 약 864KB 지점에 og 태그
    const head = fixture('youtube-watch.head.html').replace('<html><head>', `<html><head><script>${' '.repeat(860 * 1024)}</script>`);
    const fetch: FetchLike = async () => new Response(head, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    await expect(fetchOpenMetadata('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { fetch })).resolves.toEqual({
      title: 'Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)',
      image_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
      site_name: 'YouTube',
    });
  });

  it('브런치 홈 (한글 og)', () => {
    expect(parseOpenGraph(fixture('brunch-home.head.html'), 'https://brunch.co.kr/')).toEqual({
      title: '브런치',
      image_url: 'https://t1.kakaocdn.net/brunch9/static/img/help/cbt/og_image_large.png',
      site_name: '브런치',
    });
  });
});

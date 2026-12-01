/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseShare } from '../share-intake';

// 기대값 출처: web-mvp 1장 SHARE-02 "PWA Web Share Target (manifest.share_target → /share)",
// 2-2 "/share가 GET title·text·url을 받아". 매니페스트가 보내는 이름과 /share가 읽는 이름이 어긋나면 공유가 빈 화면이 된다.

const manifest = JSON.parse(readFileSync(join(__dirname, '../../../../public/manifest.webmanifest'), 'utf8')) as {
  start_url: string;
  share_target: { action: string; method: string; params: Record<string, string> };
};

describe('SHARE-02 매니페스트 share_target ↔ /share 계약', () => {
  it('설치된 PWA의 공유는 GET /share로 온다', () => {
    expect(manifest.share_target.action).toBe('/share');
    expect(manifest.share_target.method).toBe('GET');
  });

  it('브라우저가 붙이는 쿼리 이름이 /share가 읽는 title·text·url과 같다', () => {
    expect(manifest.share_target.params).toEqual({ title: 'title', text: 'text', url: 'url' });
  });

  it('매니페스트 이름 그대로 온 쿼리를 /share가 해석한다', () => {
    const { params } = manifest.share_target;
    const query = new URLSearchParams({ [params.text]: '성수 카페 https://vm.tiktok.com/x/', [params.title]: '', [params.url]: '' });
    const r = parseShare(Object.fromEntries(query));
    expect(r).toMatchObject({ kind: 'link', memo: '성수 카페', link: { platform: 'tiktok' } });
  });
});

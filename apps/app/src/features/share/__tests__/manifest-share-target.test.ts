/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parseShare } from '../share-intake';

// 기대값 출처: web-mvp 1장 SHARE-02 "PWA Web Share Target (manifest.share_target → /share)",
// "이미지 공유(POST multipart, 서비스 워커 처리)는 M5에서" (M5-2: POST로 전환, 서비스 워커가 GET /share?title&text&url&files로 넘김).
// 매니페스트가 보내는 이름과 서비스 워커·/share가 읽는 이름이 어긋나면 공유가 빈 화면이 된다.

const manifest = JSON.parse(readFileSync(join(__dirname, '../../../../public/manifest.webmanifest'), 'utf8')) as {
  start_url: string;
  share_target: {
    action: string;
    method: string;
    enctype?: string;
    params: { title: string; text: string; url: string; files?: { name: string; accept: string[] }[] };
  };
};

describe('SHARE-02 매니페스트 share_target ↔ /share 계약', () => {
  it('M5-2: 이미지를 받으려면 POST multipart로 /share에 온다 (GET으로는 파일을 받을 수 없다)', () => {
    expect(manifest.share_target.action).toBe('/share');
    expect(manifest.share_target.method).toBe('POST');
    expect(manifest.share_target.enctype).toBe('multipart/form-data');
  });

  it('폼 이름이 서비스 워커가 읽는 title·text·url·shots(이미지만)와 같다', () => {
    const { params } = manifest.share_target;
    expect({ title: params.title, text: params.text, url: params.url }).toEqual({ title: 'title', text: 'text', url: 'url' });
    expect(params.files).toEqual([{ name: 'shots', accept: ['image/*'] }]);
  });

  it('매니페스트 이름 그대로 온 쿼리를 /share가 해석한다', () => {
    const { params } = manifest.share_target;
    const query = new URLSearchParams({ [params.text]: '성수 카페 https://vm.tiktok.com/x/', [params.title]: '', [params.url]: '' });
    const r = parseShare(Object.fromEntries(query));
    expect(r).toMatchObject({ kind: 'link', memo: '성수 카페', link: { platform: 'tiktok' } });
  });
});

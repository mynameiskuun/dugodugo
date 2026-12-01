/// <reference types="node" />
/**
 * SHARE-02 서비스 워커 공유 수신 (public/sw.js handleShare)을 실제 파일 그대로 실행해 검증한다.
 * 기대값: SHARE-02 "image/*, SEND_MULTIPLE 수신, EXTRA_TEXT의 URL과 이미지가 함께 오면 하나의 아이템",
 * PRD 12장 "이미지 11장 이상 공유 → 앞 10장만 저장", web-mvp 1장 "POST multipart, 서비스 워커 처리".
 * 이미지는 서버로 보내지 않는다 — 기기 보관함(IndexedDB)에만.
 */
import 'fake-indexeddb/auto';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { createShareInbox, parseSharedRecord } from '../share-inbox.web';
import { parseShare } from '../share-intake';

const ORIGIN = 'https://moa.test';
type FetchEvent = { request: Request; respondWith: (p: Promise<Response>) => void };

/** sw.js를 가짜 self로 실행해 fetch 핸들러를 얻는다 (indexedDB·Response·crypto는 실제 구현) */
function loadServiceWorker() {
  const listeners: Record<string, (e: unknown) => void> = {};
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
    location: { origin: ORIGIN },
    crypto: globalThis.crypto,
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
  };
  const code = readFileSync(join(__dirname, '../../../../public/sw.js'), 'utf8');
  new Function('self', 'caches', 'fetch', code)(self, {}, globalThis.fetch);
  return async (request: Request): Promise<Response | undefined> => {
    let responded: Promise<Response> | undefined;
    const event: FetchEvent = { request, respondWith: (p) => (responded = p) };
    listeners.fetch(event);
    return responded;
  };
}

const image = (n: number, type = 'image/png') => new File([new Uint8Array([n, 1, 2, 3])], `shot${n}.png`, { type });
function shareRequest(fields: Record<string, string>, files: File[] = [], path = '/share') {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  for (const f of files) form.append('shots', f);
  return new Request(`${ORIGIN}${path}`, { method: 'POST', body: form });
}
const inbox = createShareInbox();

describe('SHARE-02 서비스 워커: POST /share → 기기 보관 → GET /share', () => {
  const handle = loadServiceWorker();

  it('링크 + 이미지: 303으로 GET /share?…&files=<id>, 이미지는 기기 보관함에 (하나의 아이템으로 이어짐)', async () => {
    const res = await handle(shareRequest({ title: '', text: '성수 카페 https://www.instagram.com/reel/C9xR2mKp7Ab/', url: '' }, [image(1), image(2)]));
    expect(res!.status).toBe(303);
    const to = new URL(res!.headers.get('location')!);
    expect(to.origin + to.pathname).toBe(`${ORIGIN}/share`);
    expect(to.searchParams.get('text')).toBe('성수 카페 https://www.instagram.com/reel/C9xR2mKp7Ab/');
    expect(to.searchParams.has('title')).toBe(false); // 빈 칸은 넘기지 않음

    const intake = parseShare(Object.fromEntries(to.searchParams));
    expect(intake).toMatchObject({ kind: 'link', memo: '성수 카페', link: { platform: 'instagram' } });
    const stored = await inbox.take(intake.kind === 'link' ? intake.filesId! : '');
    expect(stored!.total).toBe(2);
    expect(await Promise.all(stored!.files.map(async (b) => [...new Uint8Array(await b.arrayBuffer())]))).toEqual([
      [1, 1, 2, 3],
      [2, 1, 2, 3],
    ]);
    expect(stored!.files[0].type).toBe('image/png');
  });

  it('PRD 12장: 12장을 공유하면 앞 10장만 보관하고 실제 장수(12)를 기록한다', async () => {
    const res = await handle(shareRequest({}, Array.from({ length: 12 }, (_, i) => image(i))));
    const id = new URL(res!.headers.get('location')!).searchParams.get('files')!;
    const stored = await inbox.take(id);
    expect(stored!.files).toHaveLength(10);
    expect(stored!.total).toBe(12);
    expect(new Uint8Array(await stored!.files[9].arrayBuffer())[0]).toBe(9);
  });

  it('이미지만 공유 → 링크 없는 아이템(SHOT-05)으로 이어진다', async () => {
    const res = await handle(shareRequest({}, [image(7)]));
    const to = new URL(res!.headers.get('location')!);
    expect([...to.searchParams.keys()]).toEqual(['files']);
    expect(parseShare(Object.fromEntries(to.searchParams))).toEqual({ kind: 'text', memo: null, filesId: to.searchParams.get('files') });
  });

  it('이미지가 아닌 파일·빈 파일은 버린다', async () => {
    const res = await handle(shareRequest({ text: '메모' }, [image(1, 'application/pdf'), new File([], 'empty.png', { type: 'image/png' })]));
    const to = new URL(res!.headers.get('location')!);
    expect(to.searchParams.has('files')).toBe(false);
    expect(to.searchParams.get('text')).toBe('메모');
  });

  it('텍스트만 공유는 보관함을 쓰지 않는다 (M3와 같은 흐름)', async () => {
    const res = await handle(shareRequest({ url: 'https://youtu.be/dQw4w9WgXcQ' }));
    expect(res!.headers.get('location')).toBe(`${ORIGIN}/share?url=https%3A%2F%2Fyoutu.be%2FdQw4w9WgXcQ`);
  });

  it('폼을 읽지 못하면 빈 공유로 넘긴다 (화면이 "공유 받은 내용이 없어요")', async () => {
    const res = await handle(new Request(`${ORIGIN}/share`, { method: 'POST', body: 'not a form', headers: { 'content-type': 'text/plain' } }));
    expect(res!.status).toBe(303);
    expect(res!.headers.get('location')).toBe(`${ORIGIN}/share`);
  });

  it('다른 경로의 POST·다른 출처 요청·GET /share는 가로채지 않는다', async () => {
    expect(await handle(shareRequest({ text: 'x' }, [], '/items/new'))).toBeUndefined();
    expect(await handle(new Request('https://api.example.com/share', { method: 'POST', body: new FormData() }))).toBeUndefined();
    // GET /share는 페이지 요청(navigate)일 때만 셸을 준다 — 여기서는 navigate가 아니므로 그대로
    expect(await handle(new Request(`${ORIGIN}/share?text=x`))).toBeUndefined();
  });
});

describe('SHARE-02 보관함 정리·크기 제한', () => {
  const handle = loadServiceWorker();
  afterEach(() => jest.restoreAllMocks());

  it('30MB를 넘는 이미지는 받지 않고 몇 장인지 남긴다 (앱이 "열지 못한 이미지가 있어요"로 안내)', async () => {
    const big = new File([new Uint8Array(30 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    const res = await handle(shareRequest({}, [big, image(1)]));
    const id = new URL(res!.headers.get('location')!).searchParams.get('files')!;
    expect(await inbox.take(id)).toMatchObject({ total: 1, rejected: 1 });
  });

  it('너무 큰 이미지만 공유해도 기록을 남겨 실패를 알린다 (빈 공유로 보이지 않게)', async () => {
    const big = new File([new Uint8Array(30 * 1024 * 1024 + 1)], 'big.png', { type: 'image/png' });
    const res = await handle(shareRequest({}, [big]));
    const id = new URL(res!.headers.get('location')!).searchParams.get('files');
    expect(id).not.toBeNull();
    expect(await inbox.take(id!)).toMatchObject({ files: [], total: 0, rejected: 1 });
  });

  it('처리되지 않은 보관분은 7일이 지나면 다음 공유 때 지운다 (7일 이내는 남김)', async () => {
    const t0 = Date.parse('2026-12-01T00:00:00Z');
    const day = 24 * 60 * 60 * 1000;
    const now = jest.spyOn(Date, 'now');
    now.mockReturnValue(t0);
    const old = new URL((await handle(shareRequest({}, [image(1)])))!.headers.get('location')!).searchParams.get('files')!;
    now.mockReturnValue(t0 + 2 * day);
    const recent = new URL((await handle(shareRequest({}, [image(2)])))!.headers.get('location')!).searchParams.get('files')!;
    now.mockReturnValue(t0 + 7 * day + 1); // old는 7일 + 1ms, recent는 5일
    await handle(shareRequest({}, [image(3)]));
    expect(await inbox.take(old)).toBeNull();
    expect(await inbox.take(recent)).not.toBeNull();
  });

  it('앱이 처리한 보관분은 remove로 지워진다', async () => {
    const id = new URL((await handle(shareRequest({}, [image(4)])))!.headers.get('location')!).searchParams.get('files')!;
    await inbox.remove(id);
    expect(await inbox.take(id)).toBeNull();
  });
});

describe('보관 기록 해석 (parseSharedRecord)', () => {
  it('모양이 이상하면 null, total이 실제보다 작으면 실제 장수', () => {
    expect(parseSharedRecord(null)).toBeNull();
    expect(parseSharedRecord({ files: 'x' })).toBeNull();
    const r = parseSharedRecord({ total: 0, files: [{ type: 'image/png', data: new ArrayBuffer(2) }, { data: 'bad' }] });
    expect(r!.files).toHaveLength(1);
    expect(r!.total).toBe(1);
  });
});

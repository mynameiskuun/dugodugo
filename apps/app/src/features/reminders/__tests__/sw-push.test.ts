/// <reference types="node" />
/**
 * REM-03·05, NOTE-10 서비스 워커 푸시 처리 (public/sw.js)를 실제 파일 그대로 실행해 검증한다.
 * 기대값: REM-05 "알림 탭 → 해당 아이템 상세, 앱 종료 상태에서도 동작". 다른 사이트로는 열지 않는다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ORIGIN = 'https://moa.test';

type Shown = { title: string; options: { body: string; tag?: string; data: { url: string } } };
type Win = { url: string; focus: jest.Mock; navigate: jest.Mock };

function loadServiceWorker(windows: Win[] = []) {
  const listeners: Record<string, (e: unknown) => void> = {};
  const shown: Shown[] = [];
  const opened: string[] = [];
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
    location: { origin: ORIGIN },
    crypto: globalThis.crypto,
    registration: {
      showNotification: async (title: string, options: Shown['options']) => {
        shown.push({ title, options });
      },
    },
    clients: {
      claim: async () => {},
      matchAll: async () => windows,
      openWindow: async (url: string) => {
        opened.push(url);
      },
    },
    skipWaiting: async () => {},
  };
  const code = readFileSync(join(__dirname, '../../../../public/sw.js'), 'utf8');
  new Function('self', 'caches', 'fetch', code)(self, {}, globalThis.fetch);

  async function push(payload: unknown | null, raw?: string) {
    let done: Promise<unknown> = Promise.resolve();
    const data =
      payload === null && raw === undefined
        ? null
        : { json: () => (raw !== undefined ? JSON.parse(raw) : payload), text: () => raw ?? JSON.stringify(payload) };
    listeners.push({ data, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
  }
  async function click(url: unknown) {
    let done: Promise<unknown> = Promise.resolve();
    const close = jest.fn();
    listeners.notificationclick({ notification: { close, data: { url } }, waitUntil: (p: Promise<unknown>) => (done = p) });
    await done;
    expect(close).toHaveBeenCalled();
  }
  return { push, click, shown, opened };
}

const win = (url: string): Win => {
  const w: Win = { url, focus: jest.fn(), navigate: jest.fn(async () => w) };
  w.focus.mockImplementation(async () => w);
  return w;
};

describe('push → 알림 표시', () => {
  it('서버 문구 그대로 띄우고, 탭 경로를 알림 데이터에 둔다', async () => {
    const sw = loadServiceWorker();
    await sw.push({ title: '성수 카페', body: '내일이에요 · 12월 24일', url: '/items/abc', tag: 'item-abc' });
    expect(sw.shown).toEqual([
      {
        title: '성수 카페',
        options: expect.objectContaining({ body: '내일이에요 · 12월 24일', tag: 'item-abc', data: { url: '/items/abc' } }),
      },
    ]);
  });

  it('내용이 없거나 JSON이 아니어도 알림은 띄운다 (브라우저는 userVisibleOnly 구독에 알림을 요구)', async () => {
    const sw = loadServiceWorker();
    await sw.push(null);
    await sw.push(undefined, 'plain text');
    expect(sw.shown.map((s) => s.title)).toEqual(['두고두고', '두고두고']);
    expect(sw.shown[1].options.body).toBe('plain text');
    expect(sw.shown.every((s) => s.options.data.url === '/')).toBe(true);
  });

  it.each([
    ['https://evil.example/phish', '/'],
    ['//evil.example/x', '/'],
    ['/\\evil.example', '/'],
    ['javascript:alert(1)', '/'],
    [123, '/'],
    ['/notes/n1', '/notes/n1'],
  ])('탭 경로 %p → %p (우리 앱 안 경로만)', async (url, want) => {
    const sw = loadServiceWorker();
    await sw.push({ title: 't', url });
    expect(sw.shown[0].options.data.url).toBe(want);
  });
});

describe('REM-05 notificationclick → 해당 화면', () => {
  it('앱이 닫혀 있으면 새 창으로 상세를 연다', async () => {
    const sw = loadServiceWorker([]);
    await sw.click('/items/abc');
    expect(sw.opened).toEqual([`${ORIGIN}/items/abc`]);
  });

  it('앱 창이 열려 있으면 그 창을 앞으로 가져와 상세로 옮긴다 (새 창 안 엶)', async () => {
    const other = win('https://other.example/');
    const mine = win(`${ORIGIN}/search`);
    const sw = loadServiceWorker([other, mine]);
    await sw.click('/notes/n1');
    expect(mine.focus).toHaveBeenCalled();
    expect(mine.navigate).toHaveBeenCalledWith(`${ORIGIN}/notes/n1`);
    expect(other.navigate).not.toHaveBeenCalled();
    expect(sw.opened).toEqual([]);
  });

  it('데이터가 이상하면 첫 화면', async () => {
    const sw = loadServiceWorker([]);
    await sw.click('https://evil.example/');
    expect(sw.opened).toEqual([`${ORIGIN}/`]);
  });
});

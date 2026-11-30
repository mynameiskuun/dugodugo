import 'fake-indexeddb/auto';

import type { QueueOp } from '../queue';
import { createIndexedDbQueueStorage } from '../storage.web';

// 기대값 출처: CLAUDE.md "오프라인 대기열: 웹 IndexedDB", PRD SHARE-07 "네트워크 없이 저장 가능" —
// 앱(탭)을 닫았다 열어도 업로드 전 작업이 남아 있어야 한다.

const ops: QueueOp[] = [
  {
    opId: 'op-1',
    kind: 'create',
    id: 'a',
    userId: 'user-a',
    at: '2026-12-01T00:00:00.000Z',
    data: { id: 'a', url: 'https://youtu.be/x', url_raw: 'https://youtu.be/x', platform: 'youtube', is_closed: false, title: '제주 카페', category_id: null, memo: '메모' },
  },
  { opId: 'op-2', kind: 'delete', id: 'b', userId: 'user-a', at: '2026-12-01T00:00:01.000Z' },
];

describe('SHARE-07 IndexedDB 대기열 저장소', () => {
  it('처음에는 빈 대기열', async () => {
    const storage = createIndexedDbQueueStorage('moa-test-empty');
    expect(await storage.load()).toEqual([]);
  });

  it('저장한 작업이 새로 연 저장소(앱 재시작)에서 그대로 읽힌다', async () => {
    await createIndexedDbQueueStorage('moa-test-reload').save(ops);
    expect(await createIndexedDbQueueStorage('moa-test-reload').load()).toEqual(ops);
  });

  it('업로드가 끝나 빈 배열을 저장하면 비워진다', async () => {
    const storage = createIndexedDbQueueStorage('moa-test-clear');
    await storage.save(ops);
    await storage.save([]);
    expect(await createIndexedDbQueueStorage('moa-test-clear').load()).toEqual([]);
  });

  it('마지막 저장 값이 남는다 (덮어쓰기)', async () => {
    const storage = createIndexedDbQueueStorage('moa-test-overwrite');
    await storage.save(ops);
    await storage.save([ops[1]]);
    expect(await storage.load()).toEqual([ops[1]]);
  });
});

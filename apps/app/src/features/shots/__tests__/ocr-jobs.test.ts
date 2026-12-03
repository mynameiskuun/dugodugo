/**
 * SHOT-04 "기기 OCR → ocr_text 저장", "OCR 실패해도 저장은 성공", RULE-05(기기에서만). 결과는 대기열(shot_ocr)로 간다.
 * 대기열 쪽은 실제 병합 함수(enqueue)로 반영해 결과 상태를 본다.
 */
import { enqueue, type QueueOp } from '@/lib/offline-queue/queue';

import { OcrUnavailableError } from '../ocr-errors';
import { OCR_MAX_ATTEMPTS, parseJobs, runOcrJobs, type OcrJob, type OcrRunDeps } from '../ocr-jobs';

const U = 'user-a';
const job = (shotId: string, over: Partial<OcrJob> = {}): OcrJob => ({ shotId, itemId: 'i', userId: U, attempts: 0, ...over });

function env(initialJobs: OcrJob[], blobs: Record<string, Blob | null>, recognize: (b: Blob) => Promise<string>, initialOps: QueueOp[] = []) {
  const state = { jobs: initialJobs, ops: initialOps, cancelled: false };
  let n = 0;
  const deps: OcrRunDeps = {
    userId: U,
    readJobs: () => state.jobs,
    writeJobs: (j) => (state.jobs = j),
    getBlob: async (id) => blobs[id] ?? null,
    recognize,
    saveText: async (j, text) => {
      state.ops = enqueue(state.ops, { opId: `o${n++}`, kind: 'shot_ocr', id: j.itemId, userId: U, at: 'x', data: { shotId: j.shotId, ocr_text: text } });
    },
    isCancelled: () => state.cancelled,
  };
  return { state, deps };
}

const png = new Blob(['img'], { type: 'image/jpeg' });

describe('SHOT-04 OCR 대기 작업', () => {
  it('읽은 글자를 정리해 대기열로 보내고 작업을 지운다', async () => {
    const { state, deps } = env([job('s1')], { s1: png }, async () => '  성수 카페 \n\n소금빵 ');
    await runOcrJobs(deps);
    expect(state.ops).toEqual([expect.objectContaining({ kind: 'shot_ocr', data: { shotId: 's1', ocr_text: '성수 카페\n소금빵' } })]);
    expect(state.jobs).toEqual([]);
  });

  it('업로드 전 장이면 OCR 결과가 추가 요청에 합쳐진다', async () => {
    const pendingAdd: QueueOp = { opId: 'a', kind: 'shot_add', id: 'i', userId: U, at: 'x', data: { shotId: 's1', sortOrder: 0 } };
    const { state, deps } = env([job('s1')], { s1: png }, async () => '글자', [pendingAdd]);
    await runOcrJobs(deps);
    expect(state.ops).toEqual([expect.objectContaining({ kind: 'shot_add', data: { shotId: 's1', sortOrder: 0, ocr_text: '글자' } })]);
  });

  it('글자가 없는 이미지는 null로 보낸다 (작업은 끝)', async () => {
    const { state, deps } = env([job('s1')], { s1: png }, async () => '   ');
    await runOcrJobs(deps);
    expect(state.ops).toEqual([expect.objectContaining({ data: { shotId: 's1', ocr_text: null } })]);
    expect(state.jobs).toEqual([]);
  });

  it('여러 장을 차례로 처리한다', async () => {
    const { state, deps } = env([job('s1'), job('s2')], { s1: png, s2: png }, async () => 'x');
    await runOcrJobs(deps);
    expect(state.ops.map((o) => (o as Extract<QueueOp, { kind: 'shot_ocr' }>).data.shotId)).toEqual(['s1', 's2']);
  });

  it('엔진·모델을 못 불러오면(오프라인) 실패 횟수에 넣지 않고 작업을 남긴 채 멈춘다 — 몇 번이든', async () => {
    const { state, deps } = env([job('s1'), job('s2')], { s1: png, s2: png }, async () => {
      throw new OcrUnavailableError();
    });
    for (let i = 0; i < 5; i++) await runOcrJobs(deps);
    expect(state.ops).toEqual([]);
    expect(state.jobs).toEqual([job('s1'), job('s2')]);
  });

  it('오프라인에서 못 읽었던 장도 연결된 뒤 다시 돌면 글자가 대기열에 도착한다 (SHOT-04, 검색 가능)', async () => {
    let online = false;
    const { state, deps } = env([job('s1')], { s1: png }, async () => {
      if (!online) throw new OcrUnavailableError();
      return '오프라인에서 붙인 장';
    });
    await runOcrJobs(deps);
    online = true;
    await runOcrJobs(deps);
    expect(state.ops).toEqual([expect.objectContaining({ data: { shotId: 's1', ocr_text: '오프라인에서 붙인 장' } })]);
    expect(state.jobs).toEqual([]);
  });

  it('이미지 인식 실패는 횟수를 올리고 다음 장으로 넘어간다', async () => {
    const { state, deps } = env([job('bad'), job('ok')], { bad: png, ok: new Blob(['ok']) }, async (b) => {
      if (b === png) throw new Error('cannot read image');
      return '읽힘';
    });
    await runOcrJobs(deps);
    expect(state.ops).toEqual([expect.objectContaining({ data: { shotId: 'ok', ocr_text: '읽힘' } })]);
    expect(state.jobs).toEqual([]); // bad는 3번 실패로 포기
  });

  it(`${OCR_MAX_ATTEMPTS}번째 실패면 포기한다 — 글자 없이 끝, 저장은 이미 됨 (SHOT-04)`, async () => {
    const { state, deps } = env([job('s1', { attempts: OCR_MAX_ATTEMPTS - 1 }), job('s2')], { s1: png, s2: png }, async (b) => {
      if (b === png && state.jobs[0]?.shotId === 's1') throw new Error('broken image');
      return '두 번째';
    });
    await runOcrJobs(deps);
    expect(state.jobs).toEqual([]);
    expect(state.ops).toEqual([expect.objectContaining({ data: { shotId: 's2', ocr_text: '두 번째' } })]);
  });

  it('이미지가 없으면(이미 삭제됨) 작업만 지운다', async () => {
    const { state, deps } = env([job('gone')], {}, async () => 'x');
    await runOcrJobs(deps);
    expect(state.jobs).toEqual([]);
    expect(state.ops).toEqual([]);
  });

  it('다른 사용자의 작업은 처리하지 않는다 (계정 전환)', async () => {
    const { state, deps } = env([job('s1', { userId: 'user-b' })], { s1: png }, async () => 'x');
    await runOcrJobs(deps);
    expect(state.jobs).toHaveLength(1);
    expect(state.ops).toEqual([]);
  });

  it('도중에 취소되면 결과를 쓰지 않는다', async () => {
    const { state, deps } = env([job('s1')], { s1: png }, async () => {
      state.cancelled = true;
      return '글자';
    });
    await runOcrJobs(deps);
    expect(state.ops).toEqual([]);
    expect(state.jobs).toHaveLength(1);
  });

  it('깨진 저장값은 빈 작업 목록', () => {
    expect(parseJobs('{')).toEqual([]);
    expect(parseJobs('[{"shotId":1}]')).toEqual([]);
    expect(parseJobs(JSON.stringify([job('s1')]))).toEqual([job('s1')]);
  });
});

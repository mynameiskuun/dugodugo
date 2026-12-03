/**
 * SHOT-01·03·04 스크린샷 대기열 (M5). 기대값: PRD 11장 "스크린샷 추가는 오프라인 가능, 복구 시 동기화",
 * SHOT-01 "삭제는 즉시 반영", SHOT-04 "이미지 추가·삭제마다 ocr_text 재계산", ITEM-07 "아이템 삭제 시 스크린샷도 삭제",
 * SHARE-07 "중복 생성 없음·요청 병합".
 */
import { applyOps, applyShotOps, enqueue, nextSortOrder, orphanBlobIds, type QueueOp } from '../queue';

const U = 'user-a';
const AT = '2026-12-01T00:00:00.000Z';
let n = 0;
const base = (id: string) => ({ opId: `op${n++}`, id, userId: U, at: AT });
const add = (item: string, shotId: string, sortOrder = 0): QueueOp => ({ ...base(item), kind: 'shot_add', data: { shotId, sortOrder } });
const ocr = (item: string, shotId: string, text: string | null): QueueOp => ({ ...base(item), kind: 'shot_ocr', data: { shotId, ocr_text: text } });
const del = (item: string, shotId: string): QueueOp => ({ ...base(item), kind: 'shot_delete', data: { shotId } });
const delItem = (item: string): QueueOp => ({ ...base(item), kind: 'delete' });
const create = (item: string): QueueOp => ({
  ...base(item),
  kind: 'create',
  data: { id: item, url: null, url_raw: null, platform: null, is_closed: false, title: null, category_id: null, memo: null },
});
const server = (id: string, item: string, sort: number) => ({ id, item_id: item, sort_order: sort, storage_path: `${U}/${item}/${id}.jpg` });

describe('SHOT-01·SHOT-04·SHARE-07 스크린샷 대기열 병합 (enqueue)', () => {
  it('OCR 결과가 업로드 전에 나오면 추가 요청에 합쳐진다 (요청 1번)', () => {
    const ops = enqueue(enqueue([], add('i', 's1')), ocr('i', 's1', '성수 카페'));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ kind: 'shot_add', data: { shotId: 's1', ocr_text: '성수 카페' } });
  });

  it('이미 보낸(또는 전송 중인) 추가 작업에는 합치지 않고 OCR 수정 요청을 따로 쌓는다', () => {
    const sent = { ...add('i', 's1'), attempted: true };
    expect(enqueue([sent], ocr('i', 's1', '글자')).map((o) => o.kind)).toEqual(['shot_add', 'shot_ocr']);
    const locked = add('i', 's2');
    expect(enqueue([locked], ocr('i', 's2', '글자'), locked.opId).map((o) => o.kind)).toEqual(['shot_add', 'shot_ocr']);
  });

  it('업로드 전 장을 지우면 서버에 아무것도 보내지 않는다 (추가·OCR 작업 함께 제거)', () => {
    const ops = enqueue([add('i', 's1'), add('i', 's2', 1)], del('i', 's1'));
    expect(ops.map((o) => (o.kind === 'shot_add' ? o.data.shotId : o.kind))).toEqual(['s2']);
  });

  it('이미 올린 장을 지우면 삭제 요청이 쌓이고, 그 장의 대기 중 OCR 수정은 버린다', () => {
    const ops = enqueue([ocr('i', 's1', '글자')], del('i', 's1'));
    expect(ops.map((o) => o.kind)).toEqual(['shot_delete']);
  });

  it('보낸 적 있는 추가 작업 뒤의 삭제는 삭제 요청으로 남긴다 (서버에 있을 수 있음)', () => {
    const sent = { ...add('i', 's1'), attempted: true };
    expect(enqueue([sent], del('i', 's1')).map((o) => o.kind)).toEqual(['shot_delete']);
  });

  it('삭제 요청 뒤에 온 OCR 결과는 버린다', () => {
    expect(enqueue([del('i', 's1')], ocr('i', 's1', '늦은 글자')).map((o) => o.kind)).toEqual(['shot_delete']);
  });

  it('ITEM-07: 아이템을 지우면 그 아이템의 스크린샷 작업은 모두 버린다 (서버 삭제가 폴더째 지운다)', () => {
    const sent = { ...add('i', 's0'), attempted: true };
    const ops = enqueue([sent, add('i', 's1'), ocr('i', 's0', 'x'), add('other', 's9')], delItem('i'));
    expect(ops.map((o) => [o.kind, o.id])).toEqual([
      ['shot_add', 'other'],
      ['delete', 'i'],
    ]);
  });

  it('업로드 전 새 아이템을 지우면 생성·스크린샷 작업이 모두 사라지고 서버 요청이 없다', () => {
    expect(enqueue([create('i'), add('i', 's1')], delItem('i'))).toEqual([]);
  });

  it('전송 중인 스크린샷 작업은 아이템 삭제로도 지우지 않는다 (응답 후 정리)', () => {
    const inFlight = add('i', 's1');
    const ops = enqueue([inFlight], delItem('i'), inFlight.opId);
    expect(ops.map((o) => o.kind)).toEqual(['shot_add', 'delete']);
  });

  it('전송 중인 추가 작업 뒤의 삭제는 둘 다 남긴다 (응답 후 삭제 요청이 서버 파일·행을 지운다)', () => {
    const inFlight = add('i', 's1');
    expect(enqueue([inFlight], del('i', 's1'), inFlight.opId).map((o) => o.kind)).toEqual(['shot_add', 'shot_delete']);
  });

  it('삭제 대기 중인 아이템에는 스크린샷을 추가하지 않는다', () => {
    expect(enqueue([delItem('i')], add('i', 's1')).map((o) => o.kind)).toEqual(['delete']);
  });

  it('다른 사용자의 같은 장 작업과는 합치지 않는다', () => {
    const others = { ...add('i', 's1'), userId: 'user-b' };
    expect(enqueue([others], ocr('i', 's1', '글자')).map((o) => [o.kind, o.userId])).toEqual([
      ['shot_add', 'user-b'],
      ['shot_ocr', U],
    ]);
  });
});

describe('SHOT-01 화면 반영 (applyShotOps)', () => {
  it('업로드 전 장은 바로 보이고(local), 아이템별 순서대로', () => {
    const shots = applyShotOps([server('s1', 'i', 0)], [add('i', 's2', 1), add('j', 's3', 0)], U);
    expect(shots).toEqual([
      { id: 's1', item_id: 'i', sort_order: 0, storage_path: `${U}/i/s1.jpg`, local: false },
      { id: 's2', item_id: 'i', sort_order: 1, storage_path: null, local: true },
      { id: 's3', item_id: 'j', sort_order: 0, storage_path: null, local: true },
    ]);
  });

  it('삭제 대기 장은 바로 사라진다', () => {
    expect(applyShotOps([server('s1', 'i', 0), server('s2', 'i', 1)], [del('i', 's1')], U).map((s) => s.id)).toEqual(['s2']);
  });

  it('업로드는 끝났고 대기열 정리 전: 서버 행을 쓴다 (중복 표시 없음)', () => {
    const shots = applyShotOps([server('s1', 'i', 0)], [add('i', 's1', 0)], U);
    expect(shots).toEqual([expect.objectContaining({ id: 's1', local: false })]);
  });

  it('삭제 대기 중인 아이템의 스크린샷은 보이지 않는다', () => {
    expect(applyShotOps([server('s1', 'i', 0)], [delItem('i')], U)).toEqual([]);
  });

  it('다른 사용자의 대기 작업은 보이지 않는다', () => {
    expect(applyShotOps([], [{ ...add('i', 's1'), userId: 'user-b' }], U)).toEqual([]);
  });

  it('아이템 행 목록(applyOps)은 스크린샷 작업으로 바뀌지 않는다', () => {
    const row = {
      id: 'i',
      url: null,
      url_raw: null,
      platform: null,
      is_closed: false,
      title: '제목',
      category_id: null,
      memo: null,
      is_done: false,
      done_at: null,
      status: 'ready' as const,
      created_at: AT,
      og_image_url: null,
      og_title_suggestion: null,
    };
    expect(applyOps([row], [add('i', 's1'), del('i', 's2'), ocr('i', 's3', 'x')], U)).toEqual([row]);
  });
});

describe('SHOT-01 순서 값 · PRD 11장 기기 이미지 정리', () => {
  it('다음 장 순서 = 지금 가장 큰 값 + 1, 비었으면 0', () => {
    expect(nextSortOrder([])).toBe(0);
    expect(nextSortOrder([{ sort_order: 0 }, { sort_order: 4 }, { sort_order: 2 }])).toBe(5);
  });

  it('업로드 대기도 OCR 대기도 아닌 기기 이미지만 지운다', () => {
    const ops = [add('i', 'upload-pending')];
    expect(orphanBlobIds(['upload-pending', 'ocr-pending', 'done'], ops, new Set(['ocr-pending']))).toEqual(['done']);
  });
});

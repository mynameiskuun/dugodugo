import type { Item } from '@/features/items/types';

import { applyOps, enqueue, type QueueOp } from '../queue';

// 기대값 출처: PRD SHARE-07 "네트워크 없이 저장 가능. 연결 복구 시 자동 업로드, 중복 생성 없음",
// SHARE-03 "로컬 대기열에 먼저 쓰기", 10장 4단계 "로컬 DB에 아이템 기록 → UI 즉시 반영"

const U = 'user-a';
const AT = '2026-12-01T00:00:00.000Z';

const create = (id: string, over: Partial<Extract<QueueOp, { kind: 'create' }>['data']> = {}): QueueOp => ({
  opId: `c-${id}`,
  kind: 'create',
  id,
  userId: U,
  at: AT,
  data: {
    id,
    url: `https://www.youtube.com/watch?v=${id}`,
    url_raw: `https://youtu.be/${id}`,
    platform: 'youtube',
    is_closed: false,
    title: null,
    category_id: null,
    memo: null,
    ...over,
  },
});
const update = (id: string, data: Extract<QueueOp, { kind: 'update' }>['data'], opId = `u-${id}-${Math.random()}`): QueueOp => ({
  opId,
  kind: 'update',
  id,
  userId: U,
  at: AT,
  data,
});
const del = (id: string): QueueOp => ({ opId: `d-${id}`, kind: 'delete', id, userId: U, at: AT });

describe('SHARE-07 enqueue (대기열 병합)', () => {
  it('생성 후 수정: 생성 요청 하나로 합친다 (서버에 한 번만 보냄)', () => {
    const ops = enqueue(enqueue([], create('a')), update('a', { title: '제주 카페' }));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ kind: 'create', id: 'a', data: { title: '제주 카페' } });
  });

  it('생성 후 삭제: 서버에 아무것도 보내지 않는다', () => {
    const ops = enqueue(enqueue(enqueue([], create('a')), update('a', { title: 'x' })), del('a'));
    expect(ops).toEqual([]);
  });

  it('수정 두 번: 나중 값이 이긴다 (한 요청으로)', () => {
    const ops = enqueue(enqueue([], update('a', { title: '첫 제목', memo: '메모' })), update('a', { title: '둘째 제목' }));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ kind: 'update', data: { title: '둘째 제목', memo: '메모' } });
  });

  it('수정 후 삭제: 수정은 버리고 삭제만', () => {
    const ops = enqueue(enqueue([], update('a', { title: 'x' })), del('a'));
    expect(ops.map((o) => o.kind)).toEqual(['delete']);
  });

  it('삭제 대기 중인 항목의 수정은 무시', () => {
    const ops = enqueue(enqueue([], del('a')), update('a', { title: 'x' }));
    expect(ops.map((o) => o.kind)).toEqual(['delete']);
  });

  it('다른 항목의 작업은 순서대로 쌓인다', () => {
    const ops = enqueue(enqueue(enqueue([], create('a')), create('b')), update('a', { memo: 'm' }));
    expect(ops.map((o) => `${o.kind}:${o.id}`)).toEqual(['create:a', 'create:b']);
    expect(ops[0]).toMatchObject({ data: { memo: 'm' } });
  });

  it('전송 중인 생성 요청에는 합치지 않는다 (응답 후 지워지면서 수정이 사라지는 것 방지)', () => {
    const inFlight = create('a');
    const ops = enqueue([inFlight], update('a', { title: '전송 중 수정' }), inFlight.opId);
    expect(ops.map((o) => o.kind)).toEqual(['create', 'update']);
    expect(ops[0]).toMatchObject({ data: { title: null } });
    expect(ops[1]).toMatchObject({ data: { title: '전송 중 수정' } });
  });

  it('전송 중인 생성 요청이 있으면 삭제는 지우지 않고 뒤에 쌓는다', () => {
    const inFlight = create('a');
    const ops = enqueue([inFlight], del('a'), inFlight.opId);
    expect(ops.map((o) => o.kind)).toEqual(['create', 'delete']);
  });

  // 리뷰 지적: 생성 요청이 서버에 닿은 뒤 응답만 끊기면(retry) 재전송은 on conflict do nothing으로 무시된다.
  // 그 사이 수정을 생성에 합치면 수정이 영영 반영되지 않고, 생성+삭제를 상쇄하면 서버 행이 남아 되살아난다.
  it('한 번이라도 보낸 생성에는 수정을 합치지 않는다 (응답이 끊긴 생성 → 수정 유실 방지)', () => {
    const sent = { ...create('a'), attempted: true } as QueueOp;
    const ops = enqueue([sent], update('a', { title: '응답 끊긴 뒤 수정' }));
    expect(ops.map((o) => o.kind)).toEqual(['create', 'update']);
    expect(ops[0]).toMatchObject({ data: { title: null } });
    expect(ops[1]).toMatchObject({ data: { title: '응답 끊긴 뒤 수정' } });
  });

  it('한 번이라도 보낸 생성 뒤의 삭제는 삭제 요청으로 남긴다 (서버에 있을 수 있음 → 되살아남 방지)', () => {
    const sent = { ...create('a'), attempted: true } as QueueOp;
    const ops = enqueue([sent], del('a'));
    expect(ops.map((o) => o.kind)).toEqual(['create', 'delete']);
  });

  it('다른 사용자의 작업과는 합치지 않는다', () => {
    const other: QueueOp = { ...create('a'), opId: 'other', userId: 'user-b' };
    const ops = enqueue([other], update('a', { title: 'x' }));
    expect(ops).toHaveLength(2);
    expect(ops[0]).toMatchObject({ userId: 'user-b', data: { title: null } });
  });

  it('입력 배열을 바꾸지 않는다', () => {
    const before = [create('a')];
    const snapshot = JSON.stringify(before);
    enqueue(before, update('a', { title: 'x' }));
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});

function serverItem(id: string, over: Partial<Item> = {}): Item {
  return {
    id,
    url: null,
    url_raw: null,
    platform: null,
    is_closed: false,
    title: `서버 ${id}`,
    category_id: null,
    memo: null,
    is_done: false,
    done_at: null,
    status: 'ready',
    created_at: '2026-11-01T00:00:00.000Z',
    og_image_url: null,
    og_title_suggestion: null,
    ...over,
  };
}

describe('SHARE-07 applyOps (대기 중 변경을 화면에 즉시 반영)', () => {
  it('업로드 전 생성 항목이 목록에 보인다 (제목 없으면 pending)', () => {
    const rows = applyOps([], [create('a')], U);
    expect(rows).toEqual([
      expect.objectContaining({ id: 'a', title: null, status: 'pending', is_done: false, done_at: null, created_at: AT, platform: 'youtube' }),
    ]);
  });

  it('제목이 있으면 ready', () => {
    expect(applyOps([], [create('a', { title: '제주 카페' })], U)[0]).toMatchObject({ status: 'ready' });
  });

  it('수정 대기: 서버 값 위에 덮어 보이고, 제목을 지우면 pending', () => {
    const rows = applyOps([serverItem('s1')], [update('s1', { title: '   ', memo: '새 메모' })], U);
    expect(rows[0]).toMatchObject({ title: null, status: 'pending', memo: '새 메모' });
  });

  it('완료 토글 대기가 보인다', () => {
    const rows = applyOps([serverItem('s1')], [update('s1', { is_done: true, done_at: AT })], U);
    expect(rows[0]).toMatchObject({ is_done: true, done_at: AT });
  });

  it('RECORD-01: 업로드 전 생성 항목의 완료 토글이 보인다 (생성에 합쳐진 완료 상태)', () => {
    const ops = enqueue([create('a')], update('a', { is_done: true, done_at: AT }));
    expect(applyOps([], ops, U)[0]).toMatchObject({ is_done: true, done_at: AT });
  });

  it('RECORD-01: 업로드 전 생성 항목의 완료를 다시 누르면 취소로 보인다', () => {
    const done = enqueue([create('a')], update('a', { is_done: true, done_at: AT }));
    const undone = enqueue(done, update('a', { is_done: false, done_at: null }));
    expect(applyOps([], undone, U)[0]).toMatchObject({ is_done: false, done_at: null });
  });

  it('서버 행도 생성 대기도 없는 수정은 표시하지 않는다 (필드 빈 카드 방지)', () => {
    expect(applyOps([], [update('ghost', { title: '유령' })], U)).toEqual([]);
  });

  it('보낸 생성 + 별도 수정: 서버에 아직 없으면 생성 위에 수정이 보인다', () => {
    const sent = { ...create('a'), attempted: true } as QueueOp;
    const ops = enqueue([sent], update('a', { title: '수정됨' }));
    expect(applyOps([], ops, U)[0]).toMatchObject({ title: '수정됨', status: 'ready' });
  });

  it('삭제 대기: 목록에서 사라진다', () => {
    expect(applyOps([serverItem('s1'), serverItem('s2')], [del('s1')], U).map((r) => r.id)).toEqual(['s2']);
  });

  it('업로드는 끝났지만 아직 대기열에 남은 생성: 서버 행을 우선 (중복 표시 없음)', () => {
    const rows = applyOps([serverItem('a', { title: '서버 값' })], [create('a', { title: '로컬 값' })], U);
    expect(rows).toHaveLength(1);
    expect(rows[0].title).toBe('서버 값');
  });

  it('다른 사용자의 대기 작업은 보이지 않는다', () => {
    const other: QueueOp = { ...create('x'), userId: 'user-b' };
    expect(applyOps([], [other], U)).toEqual([]);
  });

  it('서버 목록 배열을 바꾸지 않는다', () => {
    const server = [serverItem('s1')];
    applyOps(server, [update('s1', { title: '변경' })], U);
    expect(server[0].title).toBe('서버 s1');
  });
});

describe('PREVIEW-01 미리보기 메타데이터도 대기열로 저장한다', () => {
  it('업로드 전 새 아이템에 도착한 og 값은 생성 요청에 합쳐진다 (요청 1번)', () => {
    const meta = { og_image_url: 'https://i.ytimg.com/a.jpg', og_title_suggestion: '제목 제안' };
    const ops = enqueue(enqueue([], create('a')), update('a', meta));
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ kind: 'create', data: meta });
  });

  it('업로드 전 새 아이템에도 og 이미지·제목 제안이 화면에 보인다 (제목은 비어 있는 채 pending)', () => {
    const rows = applyOps([], [create('a', { og_image_url: 'https://i.ytimg.com/a.jpg', og_title_suggestion: '제안' })], U);
    expect(rows[0]).toMatchObject({ og_image_url: 'https://i.ytimg.com/a.jpg', og_title_suggestion: '제안', title: null, status: 'pending' });
  });

  it('og 값 수정이 사용자가 입력한 제목·상태를 바꾸지 않는다', () => {
    const rows = applyOps([serverItem('s1', { title: '내 제목' })], [update('s1', { og_title_suggestion: '다른 제목' })], U);
    expect(rows[0]).toMatchObject({ title: '내 제목', status: 'ready', og_title_suggestion: '다른 제목' });
  });
});

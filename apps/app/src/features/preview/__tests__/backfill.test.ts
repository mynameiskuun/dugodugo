/**
 * PREVIEW-01 og 값 채우기 루프 (runBackfill). 저장은 실제 대기열 병합 함수(enqueue)로 반영해 결과 상태를 단언한다.
 * 기대값: PREVIEW-01 "개방형: 서버 og 조회 → og 이미지 URL 저장, 제목 제안"(PRD 10장 6단계, 실패해도 저장을 막지 않음),
 * RULE-01(폐쇄형은 묻지 않음), SHARE-07(대기열에 먼저 쓰기, 업로드 전 생성에 합치기), web-mvp 2-3(7일 / 일시 실패 1시간).
 */
import type { MetaPatch } from '@/features/items/types';
import { enqueue, type QueueOp } from '@/lib/offline-queue/queue';

import { runBackfill, type BackfillDeps } from '../backfill';
import type { MetadataOutcome } from '../metadata-api';
import { parseAttempts, RETRY_AFTER_MS, RETRY_TRANSIENT_MS } from '../open-metadata';

const U = 'user-a';
const NOW = new Date('2026-12-01T00:00:00.000Z');
const open = (id: string, url = `https://www.youtube.com/watch?v=${id}`) => ({
  id,
  url,
  is_closed: false,
  og_image_url: null,
  og_title_suggestion: null,
});

/** 대기열·기기 기록·서버 응답을 가진 가짜 환경. 요청한 URL을 기록한다 */
function env(responses: Record<string, MetadataOutcome | Error>, initialOps: QueueOp[] = []) {
  const state = { ops: initialOps, attempts: null as string | null, requested: [] as string[], cancelled: false, errors: [] as unknown[] };
  const inFlight = new Set<string>();
  let n = 0;
  const deps: BackfillDeps = {
    request: async (url) => {
      state.requested.push(url);
      const r = responses[url];
      if (r instanceof Error) throw r;
      return r ?? { kind: 'done', patch: null, retryAfterMs: RETRY_AFTER_MS };
    },
    save: async (id, patch: MetaPatch) => {
      state.ops = enqueue(state.ops, { opId: `op${n++}`, kind: 'update', id, userId: U, at: NOW.toISOString(), data: patch });
    },
    readAttempts: () => state.attempts,
    writeAttempts: (raw) => (state.attempts = raw),
    now: () => NOW,
    isCancelled: () => state.cancelled,
    inFlight,
    onError: (e) => state.errors.push(e),
  };
  return { state, deps, inFlight };
}

const yt = (id: string) => `https://www.youtube.com/watch?v=${id}`;
const meta = { og_image_url: 'https://i.ytimg.com/a.jpg', og_title_suggestion: '제목 제안' };

describe('PREVIEW-01 og 값 채우기 (runBackfill)', () => {
  it('값을 받으면 대기열에 og 이미지·제목 제안 update가 생기고, 7일 동안 다시 묻지 않게 기록한다', async () => {
    const { state, deps } = env({ [yt('a')]: { kind: 'done', patch: meta, retryAfterMs: RETRY_AFTER_MS } });
    await runBackfill([open('a')], deps);
    expect(state.ops).toEqual([expect.objectContaining({ kind: 'update', id: 'a', data: meta })]);
    expect(parseAttempts(state.attempts)).toEqual({ a: new Date(NOW.getTime() + RETRY_AFTER_MS).toISOString() });
  });

  it('업로드 전 새 아이템이면 생성 요청에 합쳐진다 (요청 1번)', async () => {
    const create: QueueOp = {
      opId: 'c',
      kind: 'create',
      id: 'a',
      userId: U,
      at: NOW.toISOString(),
      data: { id: 'a', url: yt('a'), url_raw: yt('a'), platform: 'youtube', is_closed: false, title: null, category_id: null, memo: null },
    };
    const { state, deps } = env({ [yt('a')]: { kind: 'done', patch: meta, retryAfterMs: RETRY_AFTER_MS } }, [create]);
    await runBackfill([open('a')], deps);
    expect(state.ops).toHaveLength(1);
    expect(state.ops[0]).toMatchObject({ kind: 'create', data: { ...meta, title: null } });
  });

  it('저장할 값이 없으면(og 없음·폐쇄형 skipped) 대기열은 그대로, 7일 기록만', async () => {
    const { state, deps } = env({ [yt('a')]: { kind: 'done', patch: null, retryAfterMs: RETRY_AFTER_MS } });
    await runBackfill([open('a')], deps);
    expect(state.ops).toEqual([]);
    expect(parseAttempts(state.attempts).a).toBe(new Date(NOW.getTime() + RETRY_AFTER_MS).toISOString());
  });

  it('서버가 상대 사이트에 닿지 못한 일시 실패는 1시간 뒤로 기록', async () => {
    const { state, deps } = env({ [yt('a')]: { kind: 'done', patch: null, retryAfterMs: RETRY_TRANSIENT_MS } });
    await runBackfill([open('a')], deps);
    expect(parseAttempts(state.attempts).a).toBe(new Date(NOW.getTime() + RETRY_TRANSIENT_MS).toISOString());
  });

  it('앱이 서버에 닿지 못하면(retry) 기록하지 않고 나머지도 묻지 않는다', async () => {
    const { state, deps } = env({ [yt('a')]: { kind: 'retry' } });
    await runBackfill([open('a'), open('b')], deps);
    expect(state.requested).toEqual([yt('a')]);
    expect(state.attempts).toBeNull();
    expect(state.ops).toEqual([]);
  });

  it('여러 아이템은 순서대로 묻고 각각 저장한다', async () => {
    const { state, deps } = env({
      [yt('a')]: { kind: 'done', patch: { og_title_suggestion: 'A' }, retryAfterMs: RETRY_AFTER_MS },
      [yt('b')]: { kind: 'done', patch: { og_title_suggestion: 'B' }, retryAfterMs: RETRY_AFTER_MS },
    });
    await runBackfill([open('a'), open('b')], deps);
    expect(state.requested).toEqual([yt('a'), yt('b')]);
    expect(state.ops.map((o) => [o.id, o.kind === 'update' && o.data.og_title_suggestion])).toEqual([
      ['a', 'A'],
      ['b', 'B'],
    ]);
  });

  it('RULE-01: 대상에 폐쇄형·og 있는 아이템·링크 없는 아이템이 섞여도 서버에 묻지 않는다', async () => {
    const { state, deps } = env({});
    await runBackfill(
      [
        { ...open('c'), url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/', is_closed: true },
        { ...open('t'), url: 'https://vm.tiktok.com/ZMabc/' }, // 저장값이 개방형이어도 주소가 폐쇄형
        { ...open('o'), og_image_url: 'https://i.ytimg.com/o.jpg' },
        { ...open('n'), url: null },
        open('a'),
      ],
      deps,
    );
    expect(state.requested).toEqual([yt('a')]);
  });

  it('응답을 기다리는 동안 취소되면(로그인 사용자 변경 등) 아무것도 쓰지 않는다', async () => {
    const { state, deps } = env({});
    deps.request = async (url) => {
      state.requested.push(url);
      state.cancelled = true; // 응답 도착 전에 화면이 바뀜
      return { kind: 'done', patch: meta, retryAfterMs: RETRY_AFTER_MS };
    };
    await runBackfill([open('a'), open('b')], deps);
    expect(state.ops).toEqual([]);
    expect(state.attempts).toBeNull();
    expect(state.requested).toEqual([yt('a')]);
  });

  it('이미 다른 실행이 묻고 있는 아이템은 건너뛴다', async () => {
    const { state, deps, inFlight } = env({});
    inFlight.add('a');
    await runBackfill([open('a'), open('b')], deps);
    expect(state.requested).toEqual([yt('b')]);
  });

  it('요청·저장이 예외를 던져도 밖으로 새지 않고, 진행 중 표시를 지운다', async () => {
    const { state, deps, inFlight } = env({ [yt('a')]: new Error('boom') });
    await expect(runBackfill([open('a'), open('b')], deps)).resolves.toBeUndefined();
    expect(state.errors).toHaveLength(1);
    expect(inFlight.size).toBe(0);

    const second = env({ [yt('a')]: { kind: 'done', patch: meta, retryAfterMs: RETRY_AFTER_MS } });
    second.deps.save = async () => {
      throw new Error('storage full');
    };
    await expect(runBackfill([open('a')], second.deps)).resolves.toBeUndefined();
    expect(second.inFlight.size).toBe(0);
  });
});

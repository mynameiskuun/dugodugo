import { applyOps, type QueueOp } from '@/lib/offline-queue/queue';

import { itemFromShare, planShare, shareOutcome, shareStart, type ShareAction } from '../share-flow';
import { parseShare } from '../share-intake';

// 기대값 출처: PRD SHARE-06 "공유 수신 즉시 아이템 생성 후 S-INPUT 표시 … 입력 없이 뒤로가면 제목 없는 아이템으로 남는다",
// ITEM-02 "제목 없는 아이템 = pending", SHARE-09 "[그래도 저장] [기존 항목 열기]" + 8장 "[그래도 저장] 시 별도 아이템 생성",
// AUTH-03 "로그아웃 상태에서 공유하면 '앱에서 로그인해 주세요' 표시 후 링크를 로컬 대기열에 보관, 로그인 직후 업로드",
// 12장 "URL이 없는 텍스트 공유 → 링크 없는 아이템 생성, 공유 텍스트를 메모 초깃값으로".

const reelShare = { text: '성수 카페 https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2' };

describe('SHARE-06 공유 수신 처리 순서 (planShare)', () => {
  it('AUTH-03: 로그인 상태 확인 중에는 아무것도 하지 않는다', () => {
    expect(planShare({ route: 'loading', params: reelShare, stashed: null, queueReady: true })).toEqual({ type: 'wait' });
  });

  it('AUTH-03: 로그아웃 상태면 받은 공유를 보관하고 로그인 안내', () => {
    expect(planShare({ route: 'login', params: reelShare, stashed: null, queueReady: false })).toEqual({
      type: 'signin',
      stash: reelShare,
      hasShare: true,
    });
  });

  it('AUTH-03: 프로필 입력 전(온보딩)도 로그인 전과 같이 보관한다', () => {
    expect(planShare({ route: 'onboarding', params: reelShare, stashed: null, queueReady: true })).toMatchObject({
      type: 'signin',
      stash: reelShare,
    });
  });

  it('AUTH-03: 프로필 조회 실패(error)에는 저장하지 않고 기다린다', () => {
    expect(planShare({ route: 'error', params: reelShare, stashed: null, queueReady: true })).toEqual({ type: 'wait' });
  });

  it('AUTH-03: 로그아웃 상태에서 보관본만 있으면(다시 열기) 로그인 안내를 유지하고, 새로 보관하지는 않는다', () => {
    expect(planShare({ route: 'login', params: {}, stashed: reelShare, queueReady: false })).toEqual({
      type: 'signin',
      stash: null,
      hasShare: true,
    });
  });

  it('AUTH-03: 로그아웃 상태에서 내용 없이 열면 보관할 것이 없다', () => {
    expect(planShare({ route: 'login', params: {}, stashed: null, queueReady: false })).toEqual({
      type: 'signin',
      stash: null,
      hasShare: false,
    });
  });

  it('AUTH-03: 로그인 직후에는 보관해 둔 공유를 저장하고, 끝나면 보관본을 지운다', () => {
    const action = planShare({ route: 'app', params: {}, stashed: reelShare, queueReady: true });
    expect(action).toMatchObject({ type: 'save', fromStash: true, checkDuplicate: true });
  });

  it('AUTH-03: 새로 받은 공유가 보관본보다 우선하고, 보관본은 지우지 않는다(다음에 처리)', () => {
    const action = planShare({ route: 'app', params: { url: 'https://x.com/a/status/1' }, stashed: reelShare, queueReady: true });
    expect(action).toMatchObject({ type: 'save', fromStash: false });
    expect(action.type === 'save' && action.intake.kind === 'link' && action.intake.link.url).toBe('https://x.com/a/status/1');
  });

  it('SHARE-07: 대기열을 기기에서 불러오기 전에는 기다린다 (업로드 대기 중인 같은 링크를 놓치지 않게)', () => {
    expect(planShare({ route: 'app', params: reelShare, stashed: null, queueReady: false })).toEqual({ type: 'wait' });
  });

  it('SHARE-09: 링크 공유는 중복 확인을 거친다', () => {
    expect(planShare({ route: 'app', params: reelShare, stashed: null, queueReady: true })).toMatchObject({
      type: 'save',
      checkDuplicate: true,
      fromStash: false,
    });
  });

  it('SHARE-09·12장: URL 없는 텍스트는 비교할 링크가 없어 중복 확인 없이 저장한다', () => {
    expect(planShare({ route: 'app', params: { text: '소금빵 맛집' }, stashed: null, queueReady: true })).toMatchObject({
      type: 'save',
      checkDuplicate: false,
      intake: { kind: 'text', memo: '소금빵 맛집' },
    });
  });

  it('SHARE-06: 받은 내용이 없으면 empty(아이템 없음), 비어 있는 보관본은 지운다', () => {
    expect(planShare({ route: 'app', params: {}, stashed: null, queueReady: true })).toEqual({ type: 'empty', clearStash: false });
    expect(planShare({ route: 'app', params: {}, stashed: { title: ' ' }, queueReady: true })).toEqual({ type: 'empty', clearStash: true });
  });
});

describe('공유 → 새 아이템 (itemFromShare)', () => {
  it('SHARE-06·ITEM-02: 제목 없이(pending) 정규화 URL·원문·플랫폼·메모 초깃값으로 만든다', () => {
    const intake = parseShare(reelShare);
    if (intake.kind === 'empty') throw new Error('unreachable');
    expect(itemFromShare(intake)).toEqual({
      url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/',
      url_raw: 'https://www.instagram.com/reel/C9xR2mKp7Ab/?igsh=MWZ2',
      platform: 'instagram',
      is_closed: true,
      title: null,
      category_id: null,
      memo: '성수 카페',
    });
  });

  it('12장: 텍스트만 공유하면 링크 없는 아이템, 텍스트는 메모', () => {
    expect(itemFromShare({ kind: 'text', memo: '소금빵 맛집' })).toEqual({
      url: null,
      url_raw: null,
      platform: null,
      is_closed: false,
      title: null,
      category_id: null,
      memo: '소금빵 맛집',
    });
  });

  it('SHARE-06: 입력 없이 나가도 보관함에 "정보 입력 필요"(pending) 항목으로 남는다', () => {
    const intake = parseShare(reelShare);
    if (intake.kind === 'empty') throw new Error('unreachable');
    const op: QueueOp = { opId: 'o1', kind: 'create', id: 'n1', userId: 'u', at: '2026-12-01T00:00:00Z', data: { id: 'n1', ...itemFromShare(intake) } };
    expect(applyOps([], [op], 'u')).toEqual([expect.objectContaining({ id: 'n1', status: 'pending', title: null })]);
  });

  it('SHARE-09 [그래도 저장]: 같은 링크라도 별도 아이템이 하나 더 생긴다 (덮어쓰지 않음)', () => {
    const intake = parseShare(reelShare);
    if (intake.kind === 'empty') throw new Error('unreachable');
    const data = itemFromShare(intake);
    const existing = { ...data, id: 'old', title: '성수 카페', status: 'ready' as const, is_done: false, done_at: null, created_at: '2026-11-30T00:00:00Z', og_image_url: null, og_title_suggestion: null };
    const op: QueueOp = { opId: 'o1', kind: 'create', id: 'new', userId: 'u', at: '2026-12-01T00:00:00Z', data: { id: 'new', ...data } };
    const items = applyOps([existing], [op], 'u');
    expect(items.map((i) => [i.id, i.url, i.status])).toEqual([
      ['old', data.url, 'ready'],
      ['new', data.url, 'pending'],
    ]);
  });
});

const linkSave = planShare({ route: 'app', params: reelShare, stashed: null, queueReady: true }) as Extract<ShareAction, { type: 'save' }>;

describe('SHARE-06 처리 시작 시 할 일 (shareStart)', () => {
  it('대기 중이면 아무것도 하지 않는다 (아직 한 번 처리로 치지 않음)', () => {
    expect(shareStart({ type: 'wait' })).toBeNull();
  });

  it('AUTH-03: 로그인 전이면 받은 공유를 보관만 하고, 게이트는 건드리지 않는다', () => {
    expect(shareStart({ type: 'signin', stash: reelShare, hasShare: true })).toEqual({
      stash: reelShare,
      clearStash: false,
      skipGate: false,
      next: 'none',
    });
  });

  it('ITEM-03: 빈 /share나 공유 없는 로그인 안내에서는 게이트를 끄지 않는다 (pending이 있으면 앱 열 때 게이트)', () => {
    expect(shareStart({ type: 'empty', clearStash: false })?.skipGate).toBe(false);
    expect(shareStart({ type: 'signin', stash: null, hasShare: false })?.skipGate).toBe(false);
  });

  it('SHARE-09: 링크 공유는 게이트를 끄고 중복 확인부터', () => {
    expect(shareStart(linkSave)).toEqual({ stash: null, clearStash: false, skipGate: true, next: 'check' });
  });

  it('SHARE-06: 텍스트 공유는 바로 저장', () => {
    const text = planShare({ route: 'app', params: { text: '메모' }, stashed: null, queueReady: true });
    expect(shareStart(text)).toMatchObject({ skipGate: true, next: 'save' });
  });

  it('비어 있는 보관본은 지운다', () => {
    expect(shareStart({ type: 'empty', clearStash: true })?.clearStash).toBe(true);
  });
});

describe('SHARE-09 중복 확인 결과·선택 (shareOutcome)', () => {
  it('같은 링크가 없으면 바로 새 아이템', () => {
    expect(shareOutcome({ existingId: null, fromStash: false })).toEqual({ type: 'create', clearStash: false });
  });

  it('같은 링크가 있으면 고를 때까지 아무것도 만들지 않는다 (시트)', () => {
    expect(shareOutcome({ existingId: 'old', fromStash: false })).toEqual({ type: 'ask' });
  });

  it('[그래도 저장] → 새 아이템 생성', () => {
    expect(shareOutcome({ existingId: 'old', choice: 'save', fromStash: false })).toEqual({ type: 'create', clearStash: false });
  });

  it('[기존 항목 열기] → 그 항목으로, 생성 없음', () => {
    expect(shareOutcome({ existingId: 'old', choice: 'open', fromStash: false })).toEqual({ type: 'open', id: 'old', clearStash: false });
  });

  it('AUTH-03: 보관본에서 온 공유는 어느 쪽이든 처리 뒤 보관본을 지운다 — 새로 받은 공유는 보관본을 지우지 않는다', () => {
    for (const choice of [undefined, 'save', 'open'] as const) {
      const fromStash = shareOutcome({ existingId: choice ? 'old' : null, choice, fromStash: true });
      const fresh = shareOutcome({ existingId: choice ? 'old' : null, choice, fromStash: false });
      expect(fromStash.type !== 'ask' && fromStash.clearStash).toBe(true);
      expect(fresh.type !== 'ask' && fresh.clearStash).toBe(false);
    }
  });
});

describe('SHOT-05·SHARE-02 이미지만 공유 (M5-2 files)', () => {
  const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';

  it('로그인 상태: 이미지만 와도 저장한다 — 링크 없는 아이템, 중복 확인 없음', () => {
    expect(planShare({ route: 'app', params: { files: ID }, stashed: null, queueReady: true })).toEqual({
      type: 'save',
      intake: { kind: 'text', memo: null, filesId: ID },
      checkDuplicate: false,
      fromStash: false,
    });
  });

  it('AUTH-03: 로그아웃 상태에서 이미지만 공유해도 보관하고 로그인 안내 (이미지를 잃지 않음)', () => {
    expect(planShare({ route: 'login', params: { files: ID }, stashed: null, queueReady: false })).toMatchObject({
      type: 'signin',
      stash: { files: ID },
      hasShare: true,
    });
  });

  it('AUTH-03: 로그인 뒤 보관본(이미지만)을 이어서 저장한다', () => {
    const stashed = { title: '', text: '', url: '', files: ID };
    expect(planShare({ route: 'app', params: {}, stashed, queueReady: true })).toMatchObject({
      type: 'save',
      intake: { kind: 'text', filesId: ID },
      fromStash: true,
    });
  });

  it('링크 + 이미지는 링크 공유로 중복 확인을 한다 (SHARE-09)', () => {
    expect(planShare({ route: 'app', params: { url: 'https://youtu.be/a', files: ID }, stashed: null, queueReady: true })).toMatchObject({
      type: 'save',
      intake: { kind: 'link', filesId: ID },
      checkDuplicate: true,
    });
  });

  it('보관함 id가 UUID가 아니면 없는 것으로 본다 (빈 공유)', () => {
    expect(planShare({ route: 'app', params: { files: '../x' }, stashed: null, queueReady: true })).toMatchObject({ type: 'empty' });
  });
});

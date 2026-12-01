import {
  dismissGate,
  gateProgress,
  initialGateState,
  inputExit,
  inputGate,
  nextGateItem,
  parseVia,
  pendingIdsOf,
  planHomeEntry,
  skipGate,
  startGate,
  useInputGate,
} from '../input-gate';

// 기대값 출처: PRD ITEM-03 "앱을 열 때 pending 아이템이 있으면 S-INPUT을 먼저 표시, 완료하면 다음 pending으로 이동(진행 표시 '1/3').
// '나중에 하기'를 누르면 이번 앱 세션 동안 게이트 해제. 다음 콜드 스타트 때 다시 표시",
// 6.3 Android 저장 흐름(공유 → S-INPUT → 완료 → 원래 앱 복귀: 공유로 들어온 세션은 게이트를 끼워 넣지 않는다).

const items = [
  { id: 'a', status: 'pending' as const, created_at: '2026-12-01T01:00:00Z' },
  { id: 'r', status: 'ready' as const, created_at: '2026-12-01T02:00:00Z' },
  { id: 'b', status: 'pending' as const, created_at: '2026-12-01T03:00:00Z' },
  { id: 'c', status: 'pending' as const, created_at: '2026-12-01T00:00:00Z' },
];

describe('ITEM-03 앱 실행 게이트 (상태 전이)', () => {
  it('ITEM-03: pending만, 최근 저장순으로 대상이 된다', () => {
    expect(pendingIdsOf(items)).toEqual(['b', 'a', 'c']);
  });

  it('pending이 있으면 첫 항목을 먼저 보여 주고 진행 표시는 1/3', () => {
    const { state, first } = startGate(initialGateState, ['b', 'a', 'c']);
    expect(first).toBe('b');
    expect(gateProgress(state, 'b')).toEqual({ current: 1, total: 3 });
  });

  it('완료하면 다음 pending으로 이동하고 진행 표시는 2/3, 3/3', () => {
    const { state } = startGate(initialGateState, ['b', 'a', 'c']);
    const pending = new Set(['a', 'c']);
    expect(nextGateItem(state, 'b', pending)).toBe('a');
    expect(gateProgress(state, 'a')).toEqual({ current: 2, total: 3 });
    expect(nextGateItem(state, 'a', new Set(['c']))).toBe('c');
    expect(gateProgress(state, 'c')).toEqual({ current: 3, total: 3 });
  });

  it('마지막 항목을 완료하면 다음이 없다 (게이트 종료)', () => {
    const { state } = startGate(initialGateState, ['b', 'a', 'c']);
    expect(nextGateItem(state, 'c', new Set())).toBeNull();
  });

  it('그 사이 다른 곳에서 입력·삭제돼 더는 pending이 아닌 항목은 건너뛴다', () => {
    const { state } = startGate(initialGateState, ['b', 'a', 'c']);
    expect(nextGateItem(state, 'b', new Set(['c']))).toBe('c');
  });

  it('pending이 없으면 게이트를 보여 주지 않는다', () => {
    const { first } = startGate(initialGateState, []);
    expect(first).toBeNull();
  });

  it('한 세션에 한 번만 판정한다 — 보관함으로 돌아와도 다시 띄우지 않는다', () => {
    const once = startGate(initialGateState, ['b']);
    expect(startGate(once.state, ['b']).first).toBeNull();
  });

  it("'나중에 하기' 후에는 이번 세션 동안 게이트가 해제된다 (진행 표시·다음 이동 없음)", () => {
    const { state } = startGate(initialGateState, ['b', 'a']);
    const dismissed = dismissGate(state);
    expect(startGate(dismissed, ['b', 'a']).first).toBeNull();
    expect(nextGateItem(dismissed, 'b', new Set(['a']))).toBeNull();
    expect(gateProgress(dismissed, 'b')).toBeNull();
  });

  it('공유로 들어온 세션은 게이트를 띄우지 않는다', () => {
    expect(startGate(skipGate(initialGateState), ['b']).first).toBeNull();
  });

  it('게이트 대상이 아닌 항목(카드 탭 등)에는 진행 표시가 없다', () => {
    const { state } = startGate(initialGateState, ['b']);
    expect(gateProgress(state, 'zzz')).toBeNull();
    expect(nextGateItem(state, 'zzz', new Set(['b']))).toBeNull();
  });
});

describe('ITEM-03 세션 상태 (useInputGate / inputGate)', () => {
  beforeEach(() => useInputGate.setState(initialGateState, true));

  it('start: 판정 결과가 세션 상태에 남아 S-INPUT 진행 표시에 쓰인다', () => {
    expect(inputGate.start(['b', 'a'])).toBe('b');
    expect(useInputGate.getState()).toEqual({ evaluated: true, dismissed: false, queue: ['b', 'a'] });
    expect(gateProgress(useInputGate.getState(), 'a')).toEqual({ current: 2, total: 2 });
  });

  it("dismiss('나중에 하기') 뒤에는 같은 세션에서 다시 판정해도 띄우지 않는다", () => {
    inputGate.start(['b']);
    inputGate.dismiss();
    expect(useInputGate.getState().dismissed).toBe(true);
    expect(inputGate.start(['b'])).toBeNull();
  });

  it('skip(공유로 들어온 세션) 뒤에는 게이트를 띄우지 않는다', () => {
    inputGate.skip();
    expect(inputGate.start(['b'])).toBeNull();
  });

  it("다음 콜드 스타트(앱을 새로 열어 모듈을 다시 불러옴)에는 '나중에 하기'를 눌렀어도 다시 표시된다", () => {
    inputGate.start(['b']);
    inputGate.dismiss();
    expect(useInputGate.getState().dismissed).toBe(true);

    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const fresh = require('../input-gate') as typeof import('../input-gate');
      expect(fresh.useInputGate.getState()).toEqual(initialGateState);
      expect(fresh.inputGate.start(['b'])).toBe('b');
    });
  });
});

describe('ITEM-03 보관함 진입 판정 (planHomeEntry)', () => {
  it('AUTH-03: 로그인 전에 받아 둔 공유가 있으면 게이트보다 먼저 /share로, 이번 세션 게이트는 끈다', () => {
    const r = planHomeEntry({ hasStash: true, ready: true, pendingIds: ['b'], gate: initialGateState });
    expect(r.go).toEqual({ type: 'share' });
    expect(startGate(r.gate, ['b']).first).toBeNull();
  });

  it('서버 목록·대기열이 준비되기 전에는 판정하지 않는다 (상태도 그대로 → 준비 뒤 판정)', () => {
    const r = planHomeEntry({ hasStash: false, ready: false, pendingIds: [], gate: initialGateState });
    expect(r).toEqual({ go: null, gate: initialGateState });
    const later = planHomeEntry({ hasStash: false, ready: true, pendingIds: ['b', 'a'], gate: r.gate });
    expect(later.go).toEqual({ type: 'input', id: 'b' });
  });

  it('준비됐고 pending이 있으면 첫 항목의 S-INPUT으로', () => {
    const r = planHomeEntry({ hasStash: false, ready: true, pendingIds: ['b', 'a'], gate: initialGateState });
    expect(r.go).toEqual({ type: 'input', id: 'b' });
    expect(r.gate.queue).toEqual(['b', 'a']);
  });

  it('준비됐고 pending이 없으면 이동 없음, 이번 세션 판정은 끝', () => {
    const r = planHomeEntry({ hasStash: false, ready: true, pendingIds: [], gate: initialGateState });
    expect(r.go).toBeNull();
    expect(planHomeEntry({ hasStash: false, ready: true, pendingIds: ['new'], gate: r.gate }).go).toBeNull();
  });
});

describe('S-INPUT 나가기 (inputExit)', () => {
  const gate = startGate(initialGateState, ['b', 'a']).state;
  const exit = (via: 'gate' | 'share' | 'card', action: 'complete' | 'later', currentId = 'b', stillPending = new Set(['a'])) =>
    inputExit({ via, action, gate, currentId, stillPending });

  it('ITEM-03: 게이트에서 [완료] → 다음 pending의 S-INPUT', () => {
    expect(exit('gate', 'complete')).toEqual({ dismissGate: false, go: { type: 'input', id: 'a' } });
  });

  it('ITEM-03: 게이트 마지막 항목 [완료] → 이전 화면(보관함)', () => {
    expect(exit('gate', 'complete', 'a', new Set())).toEqual({ dismissGate: false, go: { type: 'back' } });
  });

  it("ITEM-03: 게이트에서 '나중에 하기' → 이번 세션 게이트 해제", () => {
    expect(exit('gate', 'later')).toEqual({ dismissGate: true, go: { type: 'back' } });
  });

  it("ITEM-02: 카드에서 들어온 '나중에 하기'·[완료]는 게이트를 건드리지 않고 이전 화면으로 (다음 항목으로 넘기지 않음)", () => {
    expect(exit('card', 'later')).toEqual({ dismissGate: false, go: { type: 'back' } });
    expect(exit('card', 'complete')).toEqual({ dismissGate: false, go: { type: 'back' } });
  });

  it('SHARE-06: 공유에서 들어온 경우 [완료]·나중에 하기 모두 보관함으로 교체 (기록 없이 → 뒤로가기로 원래 앱)', () => {
    expect(exit('share', 'complete')).toEqual({ dismissGate: false, go: { type: 'home' } });
    expect(exit('share', 'later')).toEqual({ dismissGate: false, go: { type: 'home' } });
  });

  it('진입 경로 값이 없거나 이상하면 카드 경로로 본다 (게이트 해제 없음)', () => {
    expect([parseVia('gate'), parseVia('share'), parseVia(undefined), parseVia('x'), parseVia(['gate'])]).toEqual([
      'gate',
      'share',
      'card',
      'card',
      'card',
    ]);
  });
});

import {
  beginGate,
  dismissGate,
  gateProgress,
  initialGateState,
  inputExit,
  inputGate,
  nextGateItem,
  parseVia,
  pendingIdsOf,
  planHomeEntry,
  useInputGate,
} from '../input-gate';

// 기대값 출처: PRD ITEM-03 "pending 아이템을 S-INPUT으로 차례로, 완료하면 다음 pending으로 이동(진행 표시 '1/3'), '나중에 하기'로 해제"
// + 웹 대체(2026-12-01 결정, web-mvp 1장): 앱을 열 때 자동으로 옮기지 않고 보관함 배너 [지금 입력하기]로 시작한다
//   (웹은 페이지를 새로 열 때마다가 콜드 스타트라 로그인 직후·새로고침마다 끌려가던 문제).
// 6.3 Android 저장 흐름(공유 → S-INPUT → 완료 → 원래 앱 복귀).

const items = [
  { id: 'a', status: 'pending' as const, created_at: '2026-12-01T01:00:00Z' },
  { id: 'r', status: 'ready' as const, created_at: '2026-12-01T02:00:00Z' },
  { id: 'b', status: 'pending' as const, created_at: '2026-12-01T03:00:00Z' },
  { id: 'c', status: 'pending' as const, created_at: '2026-12-01T00:00:00Z' },
];

describe('ITEM-03 차례 입력 (상태 전이)', () => {
  it('ITEM-03: pending만, 최근 저장순으로 대상이 된다', () => {
    expect(pendingIdsOf(items)).toEqual(['b', 'a', 'c']);
  });

  it('[지금 입력하기]: 첫 항목부터, 진행 표시는 1/3', () => {
    const { state, first } = beginGate(['b', 'a', 'c']);
    expect(first).toBe('b');
    expect(gateProgress(state, 'b')).toEqual({ current: 1, total: 3 });
  });

  it('완료하면 다음 pending으로 이동하고 진행 표시는 2/3, 3/3', () => {
    const { state } = beginGate(['b', 'a', 'c']);
    expect(nextGateItem(state, 'b', new Set(['a', 'c']))).toBe('a');
    expect(gateProgress(state, 'a')).toEqual({ current: 2, total: 3 });
    expect(nextGateItem(state, 'a', new Set(['c']))).toBe('c');
    expect(gateProgress(state, 'c')).toEqual({ current: 3, total: 3 });
  });

  it('마지막 항목을 완료하면 다음이 없다', () => {
    const { state } = beginGate(['b', 'a', 'c']);
    expect(nextGateItem(state, 'c', new Set())).toBeNull();
  });

  it('그 사이 다른 곳에서 입력·삭제돼 더는 pending이 아닌 항목은 건너뛴다', () => {
    const { state } = beginGate(['b', 'a', 'c']);
    expect(nextGateItem(state, 'b', new Set(['c']))).toBe('c');
  });

  it('pending이 없으면 시작할 항목이 없다', () => {
    expect(beginGate([]).first).toBeNull();
  });

  it("'나중에 하기' 뒤에는 진행 표시·다음 이동이 없다", () => {
    const dismissed = dismissGate(beginGate(['b', 'a']).state);
    expect(gateProgress(dismissed, 'b')).toBeNull();
    expect(nextGateItem(dismissed, 'b', new Set(['a']))).toBeNull();
  });

  it('차례 입력 밖의 항목(카드 탭 등)에는 진행 표시가 없다', () => {
    expect(gateProgress(initialGateState, 'b')).toBeNull();
    expect(gateProgress(beginGate(['b']).state, 'z')).toBeNull();
  });
});

describe('ITEM-03 세션 상태 (useInputGate / inputGate)', () => {
  beforeEach(() => useInputGate.setState(initialGateState, true));

  it('begin: 순서가 세션 상태에 남아 S-INPUT 진행 표시에 쓰인다', () => {
    expect(inputGate.begin(['b', 'a'])).toBe('b');
    expect(gateProgress(useInputGate.getState(), 'a')).toEqual({ current: 2, total: 2 });
  });

  it("'나중에 하기' 뒤에도 배너로 다시 시작할 수 있다 (그때의 pending 순서로)", () => {
    inputGate.begin(['b', 'a']);
    inputGate.dismiss();
    expect(useInputGate.getState().queue).toEqual([]);
    expect(inputGate.begin(['a'])).toBe('a');
  });
});

describe('ITEM-03 웹 대체: 보관함 진입 (planHomeEntry)', () => {
  it('제목 없는 항목이 있어도 자동으로 S-INPUT으로 옮기지 않는다 (로그인 직후·새로고침 포함)', () => {
    expect(planHomeEntry({ hasStash: false })).toEqual({ go: null });
  });

  it('AUTH-03: 로그인 전에 받아 둔 공유가 있으면 /share로', () => {
    expect(planHomeEntry({ hasStash: true })).toEqual({ go: { type: 'share' } });
  });
});

describe('S-INPUT 나가기 (inputExit)', () => {
  const gate = beginGate(['b', 'a']).state;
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

/**
 * ITEM-03 앱 실행 게이트. 앱을 열 때 pending 아이템이 있으면 S-INPUT을 먼저 보여 주고,
 * 완료하면 다음 pending으로 이동(진행 표시 "1/3"). "나중에 하기"는 이번 앱 세션 동안 게이트 해제.
 * 상태는 메모리에만 둔다 → 웹은 페이지를 새로 열 때(= 콜드 스타트) 초기화돼 다시 표시된다.
 */
import { create } from 'zustand';

import type { Item } from './types';

export type GateState = {
  /** 이번 세션에 게이트를 이미 판정했는지 (한 번만 판정) */
  evaluated: boolean;
  /** 이번 세션 "나중에 하기" */
  dismissed: boolean;
  /** 판정 시점의 pending 아이템 순서 (진행 표시 기준) */
  queue: string[];
};

export const initialGateState: GateState = { evaluated: false, dismissed: false, queue: [] };

/** 게이트 대상 순서: 최근 저장순 (보관함 목록과 같은 순서) */
export function pendingIdsOf(items: readonly Pick<Item, 'id' | 'status' | 'created_at'>[]): string[] {
  return items
    .filter((i) => i.status === 'pending')
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    .map((i) => i.id);
}

/** 앱 진입 시 한 번 판정. 보여 줄 첫 아이템 id(없으면 null)와 다음 상태 */
export function startGate(state: GateState, pendingIds: readonly string[]): { state: GateState; first: string | null } {
  if (state.evaluated || state.dismissed) return { state, first: null };
  const queue = [...pendingIds];
  return { state: { ...state, evaluated: true, queue }, first: queue[0] ?? null };
}

/** 공유로 들어온 세션: 공유 흐름이 끝난 뒤 다른 항목 입력을 끼워 넣지 않는다 */
export function skipGate(state: GateState): GateState {
  return { ...state, evaluated: true };
}

/** "나중에 하기" — 이번 세션 동안 게이트 해제 */
export function dismissGate(state: GateState): GateState {
  return { ...state, evaluated: true, dismissed: true, queue: [] };
}

/** 진행 표시 "{current}/{total}". 게이트 대상이 아니면 null */
export function gateProgress(state: GateState, id: string): { current: number; total: number } | null {
  const idx = state.queue.indexOf(id);
  if (state.dismissed || idx < 0) return null;
  return { current: idx + 1, total: state.queue.length };
}

/** 현재 항목 다음의, 아직 pending인 항목 (그 사이 다른 곳에서 입력·삭제된 항목은 건너뛴다) */
export function nextGateItem(state: GateState, currentId: string, stillPending: ReadonlySet<string>): string | null {
  if (state.dismissed) return null;
  const idx = state.queue.indexOf(currentId);
  if (idx < 0) return null;
  return state.queue.slice(idx + 1).find((id) => stillPending.has(id)) ?? null;
}

/** S-INPUT 진입 경로: 앱 실행 게이트(ITEM-03) / 공유 수신(SHARE-06) / "정보 입력 필요" 카드(ITEM-02) */
export type InputVia = 'gate' | 'share' | 'card';

export function parseVia(raw: unknown): InputVia {
  return raw === 'gate' || raw === 'share' ? raw : 'card';
}

export type InputExit = {
  /** 이번 세션 게이트 해제 */
  dismissGate: boolean;
  /** input: 다음 게이트 항목 / back: 이전 화면(없으면 보관함) / home: 보관함으로 교체(공유 — 기록 없이 원래 앱으로 복귀) */
  go: { type: 'input'; id: string } | { type: 'back' } | { type: 'home' };
};

/** S-INPUT에서 [완료]·[나중에 하기] 뒤 이동 */
export function inputExit({
  via,
  action,
  gate,
  currentId,
  stillPending,
}: {
  via: InputVia;
  action: 'complete' | 'later';
  gate: GateState;
  currentId: string;
  stillPending: ReadonlySet<string>;
}): InputExit {
  const leave = via === 'share' ? ({ type: 'home' } as const) : ({ type: 'back' } as const);
  if (action === 'later') return { dismissGate: via === 'gate', go: leave };
  if (via === 'gate') {
    const next = nextGateItem(gate, currentId, stillPending);
    if (next) return { dismissGate: false, go: { type: 'input', id: next } };
  }
  return { dismissGate: false, go: leave };
}

/**
 * 보관함이 열릴 때: 로그인 전에 받아 둔 공유가 있으면 먼저 저장(AUTH-03 웹 대응, 게이트 없음),
 * 아니면 서버 목록·대기열이 준비된 뒤 게이트를 한 번 판정한다.
 */
export function planHomeEntry({
  hasStash,
  ready,
  pendingIds,
  gate,
}: {
  hasStash: boolean;
  ready: boolean;
  pendingIds: readonly string[];
  gate: GateState;
}): { go: { type: 'share' } | { type: 'input'; id: string } | null; gate: GateState } {
  if (hasStash) return { go: { type: 'share' }, gate: skipGate(gate) };
  if (!ready) return { go: null, gate };
  const { state, first } = startGate(gate, pendingIds);
  return { go: first ? { type: 'input', id: first } : null, gate: state };
}

/** 앱 세션 동안의 게이트 상태 */
export const useInputGate = create<GateState>(() => initialGateState);

export const inputGate = {
  start(pendingIds: readonly string[]): string | null {
    const { state, first } = startGate(useInputGate.getState(), pendingIds);
    useInputGate.setState(state, true);
    return first;
  },
  skip: () => useInputGate.setState(skipGate(useInputGate.getState()), true),
  dismiss: () => useInputGate.setState(dismissGate(useInputGate.getState()), true),
};

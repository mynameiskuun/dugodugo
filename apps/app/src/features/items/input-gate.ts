/**
 * ITEM-03 "앱 실행 게이트"의 웹 대체 (2026-12-01 결정, web-mvp 1장):
 * 웹은 페이지를 새로 열 때마다가 콜드 스타트라, 로그인 직후·새로고침 때마다 S-INPUT으로 끌려가는 것이 불편했다.
 * → 자동으로 옮기지 않고, 보관함 배너(ITEM-04) [지금 입력하기]를 누르면 pending 항목을 차례로 입력한다(진행 표시 "1/3").
 *   [완료]하면 다음 pending으로, "나중에 하기"면 순서를 끝내고 보관함으로(배너로 언제든 다시 시작).
 * 상태는 메모리에만 둔다.
 */
import { create } from 'zustand';

import type { Item } from './types';

export type GateState = {
  /** 이번 "차례로 입력"의 pending 아이템 순서 (진행 표시 기준). 비어 있으면 진행 중 아님 */
  queue: string[];
};

export const initialGateState: GateState = { queue: [] };

/** 게이트 대상 순서: 최근 저장순 (보관함 목록과 같은 순서) */
export function pendingIdsOf(items: readonly Pick<Item, 'id' | 'status' | 'created_at'>[]): string[] {
  return items
    .filter((i) => i.status === 'pending')
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))
    .map((i) => i.id);
}

/** 배너 [지금 입력하기]: 지금의 pending 순서로 시작. 보여 줄 첫 아이템 id(없으면 null) */
export function beginGate(pendingIds: readonly string[]): { state: GateState; first: string | null } {
  const queue = [...pendingIds];
  return { state: { queue }, first: queue[0] ?? null };
}

/** "나중에 하기" — 이번 차례 입력을 끝낸다 (진행 표시·다음 이동 없음) */
export function dismissGate(_state: GateState): GateState {
  return { queue: [] };
}

/** 진행 표시 "{current}/{total}". 게이트 대상이 아니면 null */
export function gateProgress(state: GateState, id: string): { current: number; total: number } | null {
  const idx = state.queue.indexOf(id);
  if (idx < 0) return null;
  return { current: idx + 1, total: state.queue.length };
}

/** 현재 항목 다음의, 아직 pending인 항목 (그 사이 다른 곳에서 입력·삭제된 항목은 건너뛴다) */
export function nextGateItem(state: GateState, currentId: string, stillPending: ReadonlySet<string>): string | null {
  const idx = state.queue.indexOf(currentId);
  if (idx < 0) return null;
  return state.queue.slice(idx + 1).find((id) => stillPending.has(id)) ?? null;
}

/** S-INPUT 진입 경로: 배너로 시작한 차례 입력(ITEM-03 웹 대체) / 공유 수신(SHARE-06) / "정보 입력 필요" 카드(ITEM-02) */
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
 * 보관함이 열릴 때: 로그인 전에 받아 둔 공유가 있으면 먼저 저장(AUTH-03 웹 대응). 그 밖에는 자동으로 옮기지 않는다 (ITEM-03 웹 대체).
 */
export function planHomeEntry({ hasStash }: { hasStash: boolean }): { go: { type: 'share' } | null } {
  return { go: hasStash ? { type: 'share' } : null };
}

/** 앱 세션 동안의 "차례로 입력" 상태 */
export const useInputGate = create<GateState>(() => initialGateState);

export const inputGate = {
  begin(pendingIds: readonly string[]): string | null {
    const { state, first } = beginGate(pendingIds);
    useInputGate.setState(state, true);
    return first;
  },
  dismiss: () => useInputGate.setState(dismissGate(useInputGate.getState()), true),
};

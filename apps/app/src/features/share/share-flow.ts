/**
 * /share 화면의 처리 순서 (순수 함수). 화면은 이 결정대로 보관·생성·이동만 한다.
 * - 로그인 전: 받은 내용을 기기에 보관하고 "앱에서 로그인해 주세요" (AUTH-03 웹 대응)
 * - 로그인 후: 링크면 SHARE-09 중복 확인 → 새 아이템(제목 없음 = pending) 생성 → S-INPUT (SHARE-06)
 */
import type { AuthRoute } from '@/features/auth/auth-route';
import type { ItemCreate } from '@/features/items/types';

import { hasShareParams, parseShare, type ShareIntake, type ShareParams } from './share-intake';

export type SavableIntake = Exclude<ShareIntake, { kind: 'empty' }>;

export type ShareAction =
  /** 로그인 상태·대기열 복원을 기다린다 */
  | { type: 'wait' }
  /** 로그인(또는 프로필 입력)이 필요하다. stash: 보관할 공유 내용 (이미 보관된 것만 있으면 null) */
  | { type: 'signin'; stash: ShareParams | null; hasShare: boolean }
  /** 받은 내용이 없다. clearStash: 보관된 빈 공유를 지운다 */
  | { type: 'empty'; clearStash: boolean }
  /** 저장한다. checkDuplicate: 링크면 SHARE-09 확인. fromStash: 끝나면 보관본을 지운다 */
  | { type: 'save'; intake: SavableIntake; checkDuplicate: boolean; fromStash: boolean };

export function planShare({
  route,
  params,
  stashed,
  queueReady,
}: {
  route: AuthRoute;
  params: ShareParams;
  stashed: ShareParams | null;
  /** 오프라인 대기열을 기기에서 불러왔는지 — 불러오기 전엔 업로드 대기 중인 같은 링크를 못 본다 */
  queueReady: boolean;
}): ShareAction {
  if (route === 'loading' || route === 'error') return { type: 'wait' };
  const fromParams = hasShareParams(params);

  if (route === 'login' || route === 'onboarding') {
    return { type: 'signin', stash: fromParams ? params : null, hasShare: fromParams || !!stashed };
  }

  if (!queueReady) return { type: 'wait' };
  // 새로 받은 공유가 우선. 보관본은 그대로 두었다가 다음에 처리한다
  const source = fromParams ? params : stashed;
  if (!source) return { type: 'empty', clearStash: false };
  const intake = parseShare(source);
  if (intake.kind === 'empty') return { type: 'empty', clearStash: !fromParams };
  return { type: 'save', intake, checkDuplicate: intake.kind === 'link', fromStash: !fromParams };
}

/** 처리를 시작할 때 할 일. wait면 null */
export type ShareStart = {
  /** 기기에 보관할 공유 (로그인 전) */
  stash: ShareParams | null;
  /** 비어 있는 보관본 지우기 */
  clearStash: boolean;
  /** 앱 실행 게이트(ITEM-03)를 이번 세션에 띄우지 않기 — 실제로 공유를 저장할 때만 */
  skipGate: boolean;
  next: 'none' | 'save' | 'check';
};

export function shareStart(action: ShareAction): ShareStart | null {
  switch (action.type) {
    case 'wait':
      return null;
    case 'signin':
      return { stash: action.stash, clearStash: false, skipGate: false, next: 'none' };
    case 'empty':
      return { stash: null, clearStash: action.clearStash, skipGate: false, next: 'none' };
    case 'save':
      return { stash: null, clearStash: false, skipGate: true, next: action.checkDuplicate ? 'check' : 'save' };
  }
}

/** SHARE-09 중복 확인 결과·사용자 선택에 따른 처리 */
export type ShareOutcome =
  /** 시트를 띄워 고르게 한다 (아무것도 만들지 않음) */
  | { type: 'ask' }
  /** 새 아이템 생성 → S-INPUT */
  | { type: 'create'; clearStash: boolean }
  /** 기존 항목 상세로 (생성 없음) */
  | { type: 'open'; id: string; clearStash: boolean };

export function shareOutcome({
  existingId,
  choice,
  fromStash,
}: {
  existingId: string | null;
  choice?: 'save' | 'open';
  fromStash: boolean;
}): ShareOutcome {
  if (!existingId || choice === 'save') return { type: 'create', clearStash: fromStash };
  if (choice === 'open') return { type: 'open', id: existingId, clearStash: fromStash };
  return { type: 'ask' };
}

/** 공유 내용 → 새 아이템. 제목은 비워 둔다(pending) — 사용자가 S-INPUT에서 입력한다 (ITEM-02, SHARE-06) */
export function itemFromShare(intake: SavableIntake): Omit<ItemCreate, 'id'> {
  if (intake.kind === 'text') {
    return { url: null, url_raw: null, platform: null, is_closed: false, title: null, category_id: null, memo: intake.memo ?? null };
  }
  const { link, memo } = intake;
  return {
    url: link.url,
    url_raw: link.urlRaw,
    platform: link.platform,
    is_closed: link.isClosed,
    title: null,
    category_id: null,
    memo,
  };
}

/**
 * 공유 저장 실행 (app/share.tsx가 부른다) — SHARE-02·06·09, SHOT-05, PRD 12장, AUTH-03.
 * 의존성을 주입받아 실제 대기열·보관함으로 테스트한다.
 *
 * - 링크(또는 텍스트) [+ 이미지] → 아이템 하나 생성, 이미지는 그 아이템의 스크린샷 (SHARE-02)
 * - 이미지만 → 스크린샷 아이템 (SHOT-05). 한 장도 못 열면 만들지 않고 실패 안내
 * - [기존 항목 열기] + 이미지 → 기존 항목에 붙임 (2026-12-01 결정). 10장 계산은 서버에서 다시 읽고, 못 읽으면(오프라인) 화면 목록으로
 * - 로그인 전 보관본은 아이템을 만든 **직후** 지운다 — 이미지 붙이기가 실패해도 다음 실행에서 같은 공유가 다시 저장되지 않게
 * - 예외를 밖으로 던지지 않는다 (스피너에서 멈추지 않게)
 */
import type { ItemCreate } from '@/features/items/types';
import type { AddShotsResult } from '@/features/shots/shot-writer';
import type { DisplayShot } from '@/lib/offline-queue/queue';

import { attachSharedImages, noteFor, type ShareNote } from './share-images';
import type { ShareInbox } from './share-inbox-types';
import { itemFromShare, type SavableIntake, type ShareOutcome } from './share-flow';

export type ApplyDeps = {
  createItem: (data: Omit<ItemCreate, 'id'>) => Promise<string>;
  createShotItem: (files: readonly Blob[]) => Promise<{ id: string | null } & AddShotsResult>;
  addShots: (itemId: string, files: readonly Blob[], current: readonly DisplayShot[]) => Promise<AddShotsResult>;
  /** 서버 + 대기열에서 지금 장 (오프라인이면 throw) */
  currentShotsOf: (itemId: string) => Promise<DisplayShot[]>;
  /** 화면이 이미 가진 목록 (오프라인 대체) */
  cachedShotsOf: (itemId: string) => DisplayShot[];
  inbox: ShareInbox;
  clearStash: () => void;
};

export type ApplyResult =
  | { go: 'input'; id: string; note: ShareNote | null }
  | { go: 'detail'; id: string; note: ShareNote | null }
  | { go: 'failed'; message: string };

export const SHARE_IMAGES_FAILED = '공유한 이미지를 열지 못했어요';

type Decided = Exclude<ShareOutcome, { type: 'ask' }>;

export async function applyShare(deps: ApplyDeps, outcome: Decided, intake: SavableIntake): Promise<ApplyResult> {
  const filesId = intake.filesId;

  if (outcome.type === 'open') {
    let note: ShareNote | null = null;
    if (filesId) {
      try {
        let current: DisplayShot[];
        try {
          current = await deps.currentShotsOf(outcome.id);
        } catch {
          current = deps.cachedShotsOf(outcome.id);
        }
        const result = await attachSharedImages({ inbox: deps.inbox, addShots: (files) => deps.addShots(outcome.id, files, current) }, filesId);
        note = result ? noteFor(result) : null;
      } catch {
        note = 'shot_failed'; // 보관분은 남는다 (7일 뒤 서비스 워커가 정리)
      }
    }
    if (outcome.clearStash) deps.clearStash();
    return { go: 'detail', id: outcome.id, note };
  }

  // 이미지만 공유 (SHOT-05)
  if (intake.kind === 'text' && !intake.memo && filesId) {
    let created: { id: string | null } & AddShotsResult = { id: null, added: 0, failed: 0, skipped: 0 };
    let result: AddShotsResult | null = null;
    try {
      result = await attachSharedImages(
        {
          inbox: deps.inbox,
          addShots: async (files) => {
            created = await deps.createShotItem(files);
            return created;
          },
        },
        filesId,
      );
    } catch {
      result = null;
    }
    if (outcome.clearStash) deps.clearStash();
    if (!created.id) return { go: 'failed', message: SHARE_IMAGES_FAILED };
    return { go: 'input', id: created.id, note: result ? noteFor(result) : null };
  }

  // 링크·텍스트 [+ 이미지]
  const id = await deps.createItem(itemFromShare(intake));
  if (outcome.clearStash) deps.clearStash(); // 만든 직후: 아래가 실패해도 같은 공유를 다시 저장하지 않게
  let note: ShareNote | null = null;
  if (filesId) {
    try {
      const result = await attachSharedImages({ inbox: deps.inbox, addShots: (files) => deps.addShots(id, files, []) }, filesId);
      note = result ? noteFor(result) : null;
    } catch {
      note = 'shot_failed';
    }
  }
  return { go: 'input', id, note };
}

/**
 * 링크 추가 화면(app/items/new.tsx) 저장 — 링크 아이템을 만들고 함께 고른 스크린샷을 붙인다 (SHOT-01, SHARE-02와 같은 "링크 + 이미지 = 아이템 하나").
 * 의존성을 주입받아 실제 대기열 병합 함수로 테스트한다. 대기열에 쓰므로 오프라인에서도 저장된다.
 *
 * - 새 아이템: 생성 → 스크린샷 붙이기(0장이면 생략). 일부 장을 못 열면 note로 알린다
 * - 같은 링크가 이미 있어 [기존 항목 열기]: 고른 스크린샷은 기존 항목에 붙인다 (공유 흐름과 같은 2026-12-01 결정).
 *   10장 계산은 서버에서 다시 읽고, 못 읽으면(오프라인) 화면 목록으로
 */
import { noteFor, type ShareNote } from '@/features/share/share-images';
import type { AddShotsResult } from '@/features/shots/shot-writer';
import type { DisplayShot } from '@/lib/offline-queue/queue';

import type { ItemCreate } from './types';

export type NewItemDeps = {
  createItem: (data: Omit<ItemCreate, 'id'>) => Promise<string>;
  addShots: (itemId: string, files: readonly Blob[], current: readonly DisplayShot[]) => Promise<AddShotsResult>;
  /** 서버 + 대기열에서 지금 장 (오프라인이면 throw) */
  currentShotsOf: (itemId: string) => Promise<DisplayShot[]>;
  /** 화면이 이미 가진 목록 (오프라인 대체) */
  cachedShotsOf: (itemId: string) => DisplayShot[];
};

export type NewItemResult = { id: string; note: ShareNote | null };

async function attach(deps: NewItemDeps, itemId: string, files: readonly Blob[], current: readonly DisplayShot[]) {
  if (!files.length) return null;
  try {
    return noteFor(await deps.addShots(itemId, files, current));
  } catch {
    return 'shot_failed' as const;
  }
}

export async function saveNewItem(deps: NewItemDeps, data: Omit<ItemCreate, 'id'>, files: readonly Blob[]): Promise<NewItemResult> {
  const id = await deps.createItem(data);
  return { id, note: await attach(deps, id, files, []) };
}

export async function attachToExisting(deps: NewItemDeps, itemId: string, files: readonly Blob[]): Promise<NewItemResult> {
  if (!files.length) return { id: itemId, note: null };
  const current = await deps.currentShotsOf(itemId).catch(() => deps.cachedShotsOf(itemId));
  return { id: itemId, note: await attach(deps, itemId, files, current) };
}

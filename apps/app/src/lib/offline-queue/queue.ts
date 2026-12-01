/**
 * SHARE-07 오프라인 대기열 — 순수 함수.
 * 저장·수정·삭제는 먼저 대기열에 쓰고(SHARE-03 "로컬 대기열에 먼저 쓰기") 화면은 대기열을 반영해 즉시 보여준다.
 * 같은 항목의 작업은 합쳐서 서버 요청 수를 줄인다. 생성 id는 클라이언트 UUID라 재전송해도 중복이 생기지 않는다.
 */
import type { Item, ItemCreate, ItemPatch, LinkPatch, MetaPatch } from '@/features/items/types';

/** attempted: 한 번 이상 서버로 보낸 작업 (응답을 못 받았어도 서버에 반영됐을 수 있음). id = 아이템 id */
type Base = { opId: string; id: string; userId: string; at: string; attempted?: boolean };
export type QueueOp =
  // 생성에는 업로드 전에 한 수정(완료 토글·미리보기 메타데이터 포함)이 합쳐질 수 있다
  | (Base & { kind: 'create'; data: ItemCreate & ItemPatch & MetaPatch })
  | (Base & { kind: 'update'; data: ItemPatch & MetaPatch & LinkPatch })
  | (Base & { kind: 'delete' })
  // SHOT-01·03·04 스크린샷 (M5). 이미지 바이트는 기기 저장소(shot-blobs)에 shotId로 두고, 작업에는 id만 담는다
  | (Base & { kind: 'shot_add'; data: { shotId: string; sortOrder: number; ocr_text?: string | null } })
  | (Base & { kind: 'shot_ocr'; data: { shotId: string; ocr_text: string | null } })
  | (Base & { kind: 'shot_delete'; data: { shotId: string } });

export type ShotOp = Extract<QueueOp, { kind: 'shot_add' | 'shot_ocr' | 'shot_delete' }>;
export const isShotOp = (o: QueueOp): o is ShotOp => o.kind === 'shot_add' || o.kind === 'shot_ocr' || o.kind === 'shot_delete';
const sameShot = (o: QueueOp, shotId: string) => isShotOp(o) && o.data.shotId === shotId;

const sameTarget = (a: QueueOp, b: QueueOp) => a.id === b.id && a.userId === b.userId;

/**
 * 작업 추가. 같은 항목의 작업은 합친다. 단 아래 생성에는 합치지 않는다:
 * - lockedOpId: 지금 전송 중 — 응답 후 대기열에서 지워지므로 합치면 변경이 사라진다.
 * - attempted: 이미 보낸 적 있음 — 서버에 반영됐다면 재전송은 on conflict do nothing으로 무시된다.
 */
export function enqueue(ops: readonly QueueOp[], op: QueueOp, lockedOpId?: string | null): QueueOp[] {
  const mergeable = (o: QueueOp) =>
    sameTarget(o, op) && o.opId !== lockedOpId && !(o.kind === 'create' && o.attempted);

  if (op.kind === 'update') {
    if (ops.some((o) => sameTarget(o, op) && o.kind === 'delete')) return [...ops];
    const idx = ops.findIndex((o) => mergeable(o) && (o.kind === 'create' || o.kind === 'update'));
    if (idx >= 0) {
      const target = ops[idx] as Extract<QueueOp, { kind: 'create' | 'update' }>;
      const merged = { ...target, data: { ...target.data, ...op.data } } as QueueOp;
      return ops.map((o, i) => (i === idx ? merged : o));
    }
    return [...ops, op];
  }

  if (op.kind === 'delete') {
    const pendingCreate = ops.some((o) => mergeable(o) && o.kind === 'create');
    // 아이템을 지우면 그 아이템의 스크린샷 작업도 필요 없다 — 서버 삭제가 폴더째 파일을 지운다(item-remote)
    const rest = ops.filter(
      (o) => !(sameTarget(o, op) && o.opId !== lockedOpId && isShotOp(o)) && !(mergeable(o) && (o.kind === 'create' || o.kind === 'update')),
    );
    // 서버에 아직 없는 항목이면 삭제 요청도 필요 없다
    return pendingCreate ? rest : [...rest, op];
  }

  if (op.kind === 'shot_add') {
    if (ops.some((o) => sameTarget(o, op) && o.kind === 'delete')) return [...ops];
    return [...ops, op];
  }

  // 아직 보내지 않은 같은 장의 추가 작업 (여기에 합치거나 함께 없앨 수 있다)
  const pendingAdd = (shotId: string) =>
    ops.findIndex((o) => o.userId === op.userId && o.kind === 'shot_add' && o.data.shotId === shotId && o.opId !== lockedOpId && !o.attempted);

  if (op.kind === 'shot_ocr') {
    if (ops.some((o) => o.userId === op.userId && o.kind === 'shot_delete' && o.data.shotId === op.data.shotId)) return [...ops];
    const idx = pendingAdd(op.data.shotId);
    if (idx >= 0) {
      // 업로드 전이면 OCR 결과를 추가 요청에 실어 보낸다 (요청 1번)
      const target = ops[idx] as Extract<QueueOp, { kind: 'shot_add' }>;
      return ops.map((o, i) => (i === idx ? { ...target, data: { ...target.data, ocr_text: op.data.ocr_text } } : o));
    }
    return [...ops, op];
  }

  if (op.kind === 'shot_delete') {
    const shotId = op.data.shotId;
    const neverSent = pendingAdd(shotId) >= 0;
    // 같은 장의 대기 작업(전송 중인 것 제외)은 지운다
    const rest = ops.filter((o) => !(o.userId === op.userId && sameShot(o, shotId) && o.opId !== lockedOpId));
    // 서버에 올라간 적 없는 장이면 삭제 요청도 필요 없다
    return neverSent ? rest : [...rest, op];
  }

  return [...ops, op];
}

const statusOf = (title: string | null | undefined): Item['status'] =>
  title != null && title.trim() !== '' ? 'ready' : 'pending';

/** 서버 목록 위에 이 사용자의 대기 작업을 반영한 결과 (화면 표시용) */
export function applyOps(serverRows: readonly Item[], ops: readonly QueueOp[], userId: string): Item[] {
  const rows = new Map<string, Item>(serverRows.map((r) => [r.id, r]));
  for (const op of ops) {
    if (op.userId !== userId || isShotOp(op)) continue; // 스크린샷 작업은 아이템 행을 바꾸지 않는다
    const current = rows.get(op.id);
    if (op.kind === 'create') {
      if (current) continue; // 업로드는 끝났고 대기열 정리 전: 서버 행 우선
      rows.set(op.id, {
        ...op.data,
        title: op.data.title?.trim() ? op.data.title.trim() : null,
        status: statusOf(op.data.title),
        is_done: op.data.is_done ?? false,
        done_at: op.data.done_at ?? null,
        created_at: op.at,
        og_image_url: op.data.og_image_url ?? null,
        og_title_suggestion: op.data.og_title_suggestion ?? null,
      });
    } else if (op.kind === 'update') {
      if (!current) continue;
      const next = { ...current, ...op.data };
      if ('title' in op.data) {
        next.title = op.data.title?.trim() ? op.data.title.trim() : null;
        next.status = statusOf(op.data.title);
      }
      rows.set(op.id, next);
    } else {
      rows.delete(op.id);
    }
  }
  return [...rows.values()];
}

/** 화면에 보일 스크린샷 (서버 행 + 대기 작업 반영). local: 아직 업로드 전 → 기기 저장소의 이미지를 보여 준다 */
export type DisplayShot = { id: string; item_id: string; sort_order: number; storage_path: string | null; local: boolean };
type ServerShot = { id: string; item_id: string; sort_order: number; storage_path: string };

/** SHOT-01: 서버 스크린샷 위에 이 사용자의 대기 작업을 반영 (추가는 바로 보이고 삭제는 바로 사라진다). 아이템별 순서대로 */
export function applyShotOps(serverShots: readonly ServerShot[], ops: readonly QueueOp[], userId: string): DisplayShot[] {
  const shots = new Map<string, DisplayShot>(serverShots.map((s) => [s.id, { ...s, local: false }]));
  const deletedItems = new Set<string>();
  for (const op of ops) {
    if (op.userId !== userId) continue;
    if (op.kind === 'delete') deletedItems.add(op.id);
    else if (op.kind === 'shot_add' && !shots.has(op.data.shotId)) {
      shots.set(op.data.shotId, { id: op.data.shotId, item_id: op.id, sort_order: op.data.sortOrder, storage_path: null, local: true });
    } else if (op.kind === 'shot_delete') shots.delete(op.data.shotId);
  }
  return [...shots.values()]
    .filter((s) => !deletedItems.has(s.item_id))
    .sort((a, b) => (a.item_id === b.item_id ? a.sort_order - b.sort_order : a.item_id < b.item_id ? -1 : 1));
}

/** 다음 장의 순서 값 (지금 보이는 장 중 가장 큰 값 + 1) */
export function nextSortOrder(shots: readonly Pick<DisplayShot, 'sort_order'>[]): number {
  return shots.reduce((max, s) => Math.max(max, s.sort_order), -1) + 1;
}

/** 기기에 남은 이미지 중 더 이상 필요 없는 것 (업로드 대기도, OCR 대기도 아닌 장) */
export function orphanBlobIds(blobIds: readonly string[], ops: readonly QueueOp[], ocrPendingShotIds: ReadonlySet<string>): string[] {
  const needed = new Set(ops.filter((o) => o.kind === 'shot_add').map((o) => (o as Extract<QueueOp, { kind: 'shot_add' }>).data.shotId));
  return blobIds.filter((id) => !needed.has(id) && !ocrPendingShotIds.has(id));
}

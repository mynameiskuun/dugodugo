/**
 * SHARE-07 오프라인 대기열 — 순수 함수.
 * 저장·수정·삭제는 먼저 대기열에 쓰고(SHARE-03 "로컬 대기열에 먼저 쓰기") 화면은 대기열을 반영해 즉시 보여준다.
 * 같은 항목의 작업은 합쳐서 서버 요청 수를 줄인다. 생성 id는 클라이언트 UUID라 재전송해도 중복이 생기지 않는다.
 */
import type { Item, ItemCreate, ItemPatch, MetaPatch } from '@/features/items/types';

/** attempted: 한 번 이상 서버로 보낸 작업 (응답을 못 받았어도 서버에 반영됐을 수 있음) */
type Base = { opId: string; id: string; userId: string; at: string; attempted?: boolean };
export type QueueOp =
  // 생성에는 업로드 전에 한 수정(완료 토글·미리보기 메타데이터 포함)이 합쳐질 수 있다
  | (Base & { kind: 'create'; data: ItemCreate & ItemPatch & MetaPatch })
  | (Base & { kind: 'update'; data: ItemPatch & MetaPatch })
  | (Base & { kind: 'delete' });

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
    const rest = ops.filter((o) => !(mergeable(o) && (o.kind === 'create' || o.kind === 'update')));
    // 서버에 아직 없는 항목이면 삭제 요청도 필요 없다
    return pendingCreate ? rest : [...rest, op];
  }

  return [...ops, op];
}

const statusOf = (title: string | null | undefined): Item['status'] =>
  title != null && title.trim() !== '' ? 'ready' : 'pending';

/** 서버 목록 위에 이 사용자의 대기 작업을 반영한 결과 (화면 표시용) */
export function applyOps(serverRows: readonly Item[], ops: readonly QueueOp[], userId: string): Item[] {
  const rows = new Map<string, Item>(serverRows.map((r) => [r.id, r]));
  for (const op of ops) {
    if (op.userId !== userId) continue;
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

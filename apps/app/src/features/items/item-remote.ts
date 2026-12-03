/**
 * SHARE-07 대기열 작업 → Supabase 요청. 클라이언트를 인자로 받아 실제 로컬 스택으로 통합 테스트한다.
 * 권한은 RLS가 강제한다: 남의 항목 수정·삭제는 0행 처리(ok)로 끝나고 아무것도 바뀌지 않는다.
 * M5: 스크린샷 업로드·OCR 결과·삭제, 아이템 삭제 시 Storage 파일 삭제(ITEM-07).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { shotBlobs } from '@/features/shots/shot-blobs';
import { itemFolder, SHOTS_BUCKET, shotPath } from '@/features/shots/shot-path';
import type { SendResult } from '@/lib/offline-queue/drain';
import type { QueueOp } from '@/lib/offline-queue/queue';
import type { Database } from '@/lib/supabase/database.types';

type Client = SupabaseClient<Database>;
type Outcome = { error: { code?: string; message: string } | null; status: number };

/** 네트워크·인증·서버 일시 장애는 retry, 그 외(제약 위반·잘못된 요청)는 다시 보내도 실패하므로 drop */
export function classify({ error, status }: Outcome): SendResult {
  if (!error) return 'ok';
  if (status === 0 || status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  if (!error.code || error.code.startsWith('PGRST30')) return 'retry'; // 응답 없음 / JWT 만료
  return 'drop';
}

/**
 * Storage 오류 분류. 응답 없음(네트워크)·토큰 만료·서버 장애는 retry, 정책 위반(403)·잘못된 파일(400·413 등)은 drop.
 * 정책 위반을 retry로 두면 그 작업이 대기열 맨 앞에서 뒤 작업을 영원히 막는다(drain은 retry에서 멈춤).
 */
export function classifyStorage(error: unknown): SendResult {
  if (!error) return 'ok';
  const e = error as { status?: number; statusCode?: string | number; message?: string };
  const status = Number(e.status ?? e.statusCode ?? 0);
  if (/jwt|token|expired/i.test(e.message ?? '')) return 'retry'; // 만료 토큰은 상태 코드가 400·403으로 올 수 있다
  if (!status || status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  return 'drop';
}

const FK_VIOLATION = '23503';

/** RECORD-01(해봤어요) 삭제(2026-12-03)로 서버에서 없어진 컬럼 */
const REMOVED_COLUMNS = ['is_done', 'done_at'] as const;

/**
 * 업데이트 전에 기기에 쌓인 작업에는 없어진 컬럼이 남아 있을 수 있다. 그대로 보내면 서버가 PGRST204(없는 컬럼)로 거부하고,
 * drop으로 분류돼 같은 작업의 제목·메모까지 잃는다 → 보내기 전에 뺀다.
 */
export function withoutRemovedColumns<T extends object>(data: T): T {
  if (!REMOVED_COLUMNS.some((k) => k in data)) return data;
  const copy = { ...data } as Record<string, unknown>;
  for (const k of REMOVED_COLUMNS) delete copy[k];
  return copy as unknown as T;
}

export type SendDeps = { getBlob?: (shotId: string) => Promise<Blob | null> };

export async function sendOp(client: Client, op: QueueOp, deps: SendDeps = {}): Promise<SendResult> {
  const items = () => client.from('items');
  const shots = () => client.from('item_shots');
  const storage = () => client.storage.from(SHOTS_BUCKET);
  const getBlob = deps.getBlob ?? ((id: string) => shotBlobs.get(id));

  if (op.kind === 'delete') {
    // ITEM-07: Storage 파일을 먼저 지운다 (SQL로는 storage.objects를 지울 수 없다 — 006 테스트).
    // 행이 아니라 폴더를 나열해 지우므로, 업로드 도중 끊겨 행 없이 남은 파일도 함께 지워진다.
    const folder = itemFolder(op.userId, op.id);
    const listed = await storage().list(folder, { limit: 100 });
    if (listed.error) return classifyStorage(listed.error);
    const paths = (listed.data ?? []).filter((f) => f.name).map((f) => `${folder}/${f.name}`);
    if (paths.length) {
      const removed = await storage().remove(paths);
      if (removed.error) return classifyStorage(removed.error);
    }
    return classify(await items().delete().eq('id', op.id));
  }

  if (op.kind === 'create') {
    // 이미 올라간 id면 아무것도 하지 않는다: 재전송이 먼저 저장된 값(또는 다른 기기의 수정)을 덮지 않게
    const write = (data: typeof op.data) => items().upsert(withoutRemovedColumns(data), { onConflict: 'id', ignoreDuplicates: true });
    let res = await write(op.data);
    // 오프라인 동안 다른 기기에서 카테고리가 삭제됐으면 미분류로 저장 (CAT-02 "삭제 시 미분류") — 항목은 잃지 않는다
    if (res.error?.code === FK_VIOLATION && op.data.category_id) res = await write({ ...op.data, category_id: null });
    return classify(res);
  }

  if (op.kind === 'update') {
    // 없어진 컬럼만 담긴 작업(예전 완료 토글)은 보낼 것이 없다 → 끝난 것으로
    if (Object.keys(withoutRemovedColumns(op.data)).length === 0) return 'ok';
    const write = (data: typeof op.data) => items().update(withoutRemovedColumns(data)).eq('id', op.id);
    let res = await write(op.data);
    if (res.error?.code === FK_VIOLATION && op.data.category_id) res = await write({ ...op.data, category_id: null });
    return classify(res);
  }

  if (op.kind === 'shot_add') {
    const { shotId, sortOrder, ocr_text } = op.data;
    const path = shotPath(op.userId, op.id, shotId);
    const blob = await getBlob(shotId);
    if (!blob) {
      // 기기 이미지가 없다: 이미 올라갔다면(재전송) 행만 확인하고, 아니면 올릴 수 없으니 버린다
      const existing = await shots().select('id').eq('id', shotId).maybeSingle();
      if (existing.error) return classify(existing);
      return existing.data ? 'ok' : 'drop';
    }
    // 1) 파일 (같은 경로 재전송은 덮어써도 같은 이미지)
    const uploaded = await storage().upload(path, blob, { contentType: 'image/jpeg', upsert: true });
    if (uploaded.error) return classifyStorage(uploaded.error);
    // 2) 행 (같은 id 재전송은 무시)
    const row = { id: shotId, item_id: op.id, storage_path: path, sort_order: sortOrder, ...(ocr_text !== undefined ? { ocr_text } : {}) };
    const res = await shots().upsert(row, { onConflict: 'id', ignoreDuplicates: true });
    const result = classify(res);
    if (result === 'drop') {
      // 행을 만들 수 없다(10장 초과 23514, 아이템이 지워짐 → RLS 42501 — FK보다 RLS가 먼저 거부한다).
      // 방금 올린 파일도 지운다: 아이템 행이 없으면 나중에 폴더를 정리할 기회가 없어 고아 파일로 남는다 (ITEM-07)
      await storage().remove([path]);
    }
    return result;
  }

  if (op.kind === 'shot_ocr') {
    return classify(await shots().update({ ocr_text: op.data.ocr_text }).eq('id', op.data.shotId));
  }

  // shot_delete: 파일 → 행 순서 (파일만 남는 일이 없게). 없는 파일·행이면 그대로 ok
  const removed = await storage().remove([shotPath(op.userId, op.id, op.data.shotId)]);
  if (removed.error) return classifyStorage(removed.error);
  return classify(await shots().delete().eq('id', op.data.shotId));
}

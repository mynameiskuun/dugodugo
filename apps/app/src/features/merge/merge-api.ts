/**
 * CLIP-03 병합 실행·거절. 클라이언트를 인자로 받아 실제 로컬 스택으로 통합 테스트한다.
 *
 * 스크린샷 파일은 아이템 폴더({user}/{item}/{shot}.jpg)에 있어 SQL로는 옮길 수 없다. 그래서:
 * 1) 스크린샷 아이템의 파일을 링크 아이템 폴더로 **복사**  (실패 → 복사한 것 지우고 중단: 아무것도 안 바뀜)
 * 2) merge_items RPC (트랜잭션: 행 이동·경로 변경·메모/카테고리/제목 승계·스크린샷 아이템 삭제) (실패 → 복사본 지우고 중단)
 * 3) 옛 폴더 파일 삭제 (실패해도 결과는 정상 — 옛 폴더는 아무 행도 가리키지 않는 고아 파일로 남을 뿐)
 * 복사 → RPC 순서라서 어느 단계에서 끊겨도 행이 없는 파일을 가리키는 일(깨진 이미지)이 없다.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Item } from '@/features/items/types';
import { itemFolder, SHOTS_BUCKET, shotPath } from '@/features/shots/shot-path';
import type { Database } from '@/lib/supabase/database.types';

type Client = SupabaseClient<Database>;

export class MergeError extends Error {
  constructor(
    readonly stage: 'list' | 'copy' | 'rpc',
    message: string,
  ) {
    super(message);
    this.name = 'MergeError';
  }
}

const alreadyExists = (e: { message?: string; statusCode?: string | number } | null) =>
  !!e && (/exists|duplicate/i.test(e.message ?? '') || String(e.statusCode) === '409');

export async function mergeItems(client: Client, userId: string, linkId: string, shotId: string): Promise<Item> {
  const storage = client.storage.from(SHOTS_BUCKET);

  const rows = await client.from('item_shots').select('id, storage_path').eq('item_id', shotId);
  if (rows.error) throw new MergeError('list', rows.error.message);

  // 1) 복사
  const copied: string[] = [];
  for (const row of rows.data) {
    const to = shotPath(userId, linkId, row.id);
    const { error } = await storage.copy(row.storage_path, to);
    if (error && !alreadyExists(error)) {
      if (copied.length) await storage.remove(copied);
      throw new MergeError('copy', error.message);
    }
    copied.push(to);
  }

  // 2) RPC — 복사한 장 목록을 함께 보낸다(그 사이 장이 바뀌면 MERGE_CHANGED로 거부)
  const shotIds = rows.data.map((r) => r.id);
  const { data, error } = await client.rpc('merge_items', { link_item_id: linkId, shot_item_id: shotId, shot_ids: shotIds });
  if (error || !data) {
    // 응답을 못 받았을 수도 있다(연결 끊김·게이트웨이 시간 초과). 서버가 이미 커밋했다면 행은 새 경로를 가리키므로
    // 복사본을 지우면 합친 스크린샷이 모두 깨진다 → 커밋 여부를 확인하고, 확실히 안 됐을 때만 복사본을 지운다
    const committed = await mergeCommitted(client, shotId, error);
    if (committed === 'yes') return finish(client, storage, userId, linkId, shotId);
    if (committed === 'no' && copied.length) await storage.remove(copied);
    // 'unknown'(확인도 못 함): 복사본을 남긴다 — 링크 아이템 폴더에 있어 그 아이템을 지울 때 함께 정리된다
    throw new MergeError('rpc', error?.message ?? 'no result');
  }
  return finish(client, storage, userId, linkId, shotId, data as unknown as Item);
}

/** PostgREST가 답한 오류(코드 있음)면 커밋되지 않은 것. 응답이 없으면 스크린샷 아이템이 아직 있는지로 판단 */
async function mergeCommitted(client: Client, shotId: string, error: { code?: string } | null): Promise<'yes' | 'no' | 'unknown'> {
  if (error?.code && !error.code.startsWith('PGRST0') && error.code !== '') return 'no';
  const check = await client.from('items').select('id').eq('id', shotId).maybeSingle();
  if (check.error) return 'unknown';
  return check.data ? 'no' : 'yes';
}

async function finish(
  client: Client,
  storage: ReturnType<Client['storage']['from']>,
  userId: string,
  linkId: string,
  shotId: string,
  merged?: Item,
): Promise<Item> {
  // 3) 옛 폴더 정리 (행 없이 남은 파일까지). 실패해도 결과는 정상 — 아무 행도 가리키지 않는 고아 파일로 남을 뿐
  const folder = itemFolder(userId, shotId);
  const listed = await storage.list(folder, { limit: 100 });
  const old = (listed.data ?? []).filter((f) => f.name).map((f) => `${folder}/${f.name}`);
  if (old.length) await storage.remove(old);

  if (merged) return merged;
  const { data, error } = await client.from('items').select('*').eq('id', linkId).single();
  if (error) throw new MergeError('rpc', error.message);
  return data as unknown as Item;
}

/** CLIP-03 [아니요]: 그 쌍은 다시 묻지 않는다 (서버 기록 — 다른 기기에서도) */
export async function dismissMerge(client: Client, userId: string, linkId: string, shotId: string): Promise<void> {
  const { error } = await client
    .from('dismissed_merges')
    .upsert({ user_id: userId, link_item_id: linkId, shot_item_id: shotId }, { onConflict: 'user_id,link_item_id,shot_item_id', ignoreDuplicates: true });
  if (error) throw error;
}

export async function fetchDismissedMerges(client: Client): Promise<string[]> {
  const { data, error } = await client.from('dismissed_merges').select('link_item_id, shot_item_id');
  if (error) throw error;
  return data.map((d) => `${d.link_item_id}|${d.shot_item_id}`);
}

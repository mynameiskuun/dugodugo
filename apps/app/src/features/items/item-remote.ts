/**
 * SHARE-07 대기열 작업 → Supabase 요청. 클라이언트를 인자로 받아 실제 로컬 스택으로 통합 테스트한다.
 * 권한은 RLS가 강제한다: 남의 항목 수정·삭제는 0행 처리(ok)로 끝나고 아무것도 바뀌지 않는다.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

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

const FK_VIOLATION = '23503';

export async function sendOp(client: Client, op: QueueOp): Promise<SendResult> {
  const items = () => client.from('items');

  if (op.kind === 'delete') return classify(await items().delete().eq('id', op.id));

  if (op.kind === 'create') {
    // 이미 올라간 id면 아무것도 하지 않는다: 재전송이 먼저 저장된 값(또는 다른 기기의 수정)을 덮지 않게
    const write = (data: typeof op.data) => items().upsert(data, { onConflict: 'id', ignoreDuplicates: true });
    let res = await write(op.data);
    // 오프라인 동안 다른 기기에서 카테고리가 삭제됐으면 미분류로 저장 (CAT-02 "삭제 시 미분류") — 항목은 잃지 않는다
    if (res.error?.code === FK_VIOLATION && op.data.category_id) res = await write({ ...op.data, category_id: null });
    return classify(res);
  }

  const write = (data: typeof op.data) => items().update(data).eq('id', op.id);
  let res = await write(op.data);
  if (res.error?.code === FK_VIOLATION && op.data.category_id) res = await write({ ...op.data, category_id: null });
  return classify(res);
}

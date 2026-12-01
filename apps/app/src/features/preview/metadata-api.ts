/**
 * PREVIEW-01 Edge Function `fetch_open_metadata` 호출. 클라이언트를 인자로 받아 로컬 스택으로 통합 테스트한다.
 */
import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';

import type { MetaPatch } from '@/features/items/types';
import type { Database } from '@/lib/supabase/database.types';

import { metaPatchFrom, RETRY_AFTER_MS, retryDelayFor } from './open-metadata';

export const OPEN_METADATA_FUNCTION = 'fetch_open_metadata';

/**
 * done: 서버가 답했다(저장할 값이 없으면 patch null) → 기기에 "retryAfterMs 동안 묻지 않음" 기록.
 *   서버가 상대 사이트에 닿지 못한 일시 실패(timeout·network)는 짧게, 그 외는 7일.
 * retry: 서버에 닿지 못함·인증·서버 장애 → 기록하지 않고 다음 기회에 다시 묻는다.
 */
export type MetadataOutcome = { kind: 'done'; patch: MetaPatch | null; retryAfterMs: number } | { kind: 'retry' };

export async function requestOpenMetadata(client: SupabaseClient<Database>, url: string): Promise<MetadataOutcome> {
  const { data, error } = await client.functions.invoke(OPEN_METADATA_FUNCTION, { body: { url } });
  if (error) {
    const status = error instanceof FunctionsHttpError ? (error.context as Response | undefined)?.status : undefined;
    // 400(잘못된 주소)은 다시 물어도 같다. 그 외(네트워크·401·5xx)는 재시도
    if (status === 400) return { kind: 'done', patch: null, retryAfterMs: RETRY_AFTER_MS };
    return { kind: 'retry' };
  }
  return { kind: 'done', patch: metaPatchFrom(data), retryAfterMs: retryDelayFor(data) };
}

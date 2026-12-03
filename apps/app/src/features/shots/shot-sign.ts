/** SHOT-03 "서명 URL(1시간)로만 표시" — 경로 → 서명 URL. 클라이언트를 인자로 받아 통합 테스트한다 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import { SHOTS_BUCKET } from './shot-path';

export const SIGNED_URL_SECONDS = 60 * 60;

export async function signShotUrls(client: SupabaseClient<Database>, paths: readonly string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await client.storage.from(SHOTS_BUCKET).createSignedUrls([...paths], SIGNED_URL_SECONDS);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

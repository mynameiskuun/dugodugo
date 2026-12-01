/**
 * M8 푸시 구독 — 네이티브(보류). 웹은 web-push.web.ts. 네이티브 출시 때 Expo Notifications(APNs·FCM)로 채운다.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import type { PushState } from './web-push-rules';

type Client = SupabaseClient<Database>;

export function getPushState(): PushState {
  return 'unsupported';
}

export async function enablePush(_client: Client, _userId: string): Promise<PushState> {
  return 'unsupported';
}

export async function syncPushSubscription(_client: Client, _userId: string): Promise<void> {}

export async function removePushSubscription(_client: Client, _userId: string): Promise<void> {}

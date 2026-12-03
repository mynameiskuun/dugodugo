/**
 * M9-1 마이페이지 설정 서버 요청 — 클라이언트를 주입받는다(실제 로컬 Supabase로 통합 테스트). 권한은 서버 RLS가 강제.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import { DEFAULT_NOTIFY, type NotifyKey, type NotifySettings, type SettingsError } from './settings-rules';

type Client = SupabaseClient<Database>;

export const DELETE_ACCOUNT_FUNCTION = 'delete_account';

export class SettingsActionError extends Error {
  constructor(readonly reason: SettingsError) {
    super(reason);
    this.name = 'SettingsActionError';
  }
}

export async function getNotifySettings(client: Client, userId: string): Promise<NotifySettings> {
  const { data, error } = await client
    .from('profiles')
    .select('notify_reminders, notify_note_activity, notify_input_guide')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new SettingsActionError('failed');
  return data ?? DEFAULT_NOTIFY;
}

/** SET-02 알림 종류 하나 켜기·끄기 */
export async function setNotifySetting(client: Client, userId: string, key: NotifyKey, on: boolean): Promise<void> {
  const { data, error } = await client
    .from('profiles')
    .update({ [key]: on } as Partial<NotifySettings>)
    .eq('id', userId)
    .select('id');
  if (error || !data?.length) throw new SettingsActionError('failed');
}

/** PRD 12장 시간대 변경 — 서버 트리거가 예정 알림을 새 시간대로 다시 계산한다 */
export async function setTimezone(client: Client, userId: string, timezone: string): Promise<void> {
  const { data, error } = await client.from('profiles').update({ timezone }).eq('id', userId).select('id');
  if (error) throw new SettingsActionError(error.message?.startsWith('TIMEZONE_INVALID') ? 'timezone_invalid' : 'failed');
  if (!data?.length) throw new SettingsActionError('failed');
}

/** AUTH-04 내 계정 삭제 (Edge Function이 로그인한 본인만 지운다) */
export async function deleteAccount(client: Client): Promise<{ transferred_notes: number; deleted_notes: number }> {
  const { data, error } = await client.functions.invoke(DELETE_ACCOUNT_FUNCTION, { body: {} });
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new SettingsActionError(status === 401 ? 'unauthorized' : 'delete_failed');
  }
  if (!data || (data as { ok?: unknown }).ok !== true) throw new SettingsActionError('delete_failed');
  return data as { transferred_notes: number; deleted_notes: number };
}

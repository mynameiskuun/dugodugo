/**
 * M8 알림 서버 요청 — 클라이언트를 주입받는다(실제 로컬 Supabase로 통합 테스트). 화면용 훅은 reminders-api.ts.
 * 만들기·바꾸기는 RPC set_reminder로만(서버가 발송 시각을 계산), 끄기는 행 삭제(REM-07). 온라인 전용.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import { RECEIVED_LIMIT, reminderErrorOf, type Delivery, type Reminder, type ReminderError, type ReminderInput } from './reminder-rules';

type Client = SupabaseClient<Database>;

export class ReminderActionError extends Error {
  constructor(readonly reason: ReminderError) {
    super(reason);
    this.name = 'ReminderActionError';
  }
}

const COLUMNS = 'id, item_id, type, target_date, lead_days, every_days, next_fire_at, fired, enabled';

/** REM-01·02·07 알림 설정(아이템당 1개 — 있으면 바꾼다). 발송 시각이 지났으면 in_past */
export async function setReminder(client: Client, itemId: string, input: ReminderInput): Promise<Reminder> {
  const { data, error } = await client.rpc('set_reminder', {
    item_id: itemId,
    type: input.type,
    target_date: input.type === 'date' ? input.target_date : undefined,
    lead_days: input.type === 'date' ? input.lead_days : undefined,
    every_days: input.type === 'repeat' ? input.every_days : undefined,
  });
  if (error) throw new ReminderActionError(reminderErrorOf(error));
  if (!data) throw new ReminderActionError('failed');
  return data as unknown as Reminder;
}

/** REM-07 알림 끄기 (행 삭제 — RLS: 본인 것만) */
export async function deleteReminder(client: Client, itemId: string): Promise<void> {
  const { error } = await client.from('reminders').delete().eq('item_id', itemId);
  if (error) throw new ReminderActionError('failed');
}

/** 내 알림 전체 (아이템당 1개라 많지 않다) */
export async function listReminders(client: Client): Promise<Reminder[]> {
  const { data, error } = await client.from('reminders').select(COLUMNS);
  if (error) throw new ReminderActionError('failed');
  return (data ?? []) as Reminder[];
}

/** REM-06 받은 알림 최근 50개 */
export async function listDeliveries(client: Client, limit = RECEIVED_LIMIT): Promise<Delivery[]> {
  const { data, error } = await client
    .from('reminder_deliveries')
    .select('id, item_id, fire_at, reason, sent_at')
    .order('fire_at', { ascending: false })
    .limit(limit);
  if (error) throw new ReminderActionError('failed');
  return (data ?? []) as Delivery[];
}

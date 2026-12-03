/// <reference types="node" />
/**
 * M8 앱 알림 요청(reminders-request.ts) → 실제 로컬 Supabase(RPC set_reminder + RLS). DB는 모킹하지 않는다.
 * 기대값: REM-01(아이템당 1개, 발송 시각 = (날짜 − 시점) 09:00 사용자 시간대), REM-02("알림 시각이 이미 지났어요"),
 * REM-07(변경·끄기), PRD 8장 RLS(남의 알림·발송 기록은 안 보이고 못 지운다).
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { todayIn } from '../reminder-rules';
import { deleteReminder, listDeliveries, listReminders, ReminderActionError, setReminder } from '../reminders-request';

type Client = SupabaseClient<Database>;

const repoRoot = join(__dirname, '../../../../../..');
const status = (() => {
  const res = spawnSync('pnpm exec supabase status -o json', { cwd: repoRoot, encoding: 'utf8', shell: true });
  const out = res.stdout ?? '';
  const json = out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1);
  if (!json) throw new Error('로컬 Supabase가 실행 중이 아닙니다. pnpm db:start 후 다시 실행하세요.');
  return JSON.parse(json) as { API_URL: string; PUBLISHABLE_KEY: string; SECRET_KEY: string };
})();

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient<Database>(status.API_URL, status.SECRET_KEY, noSession);
const users: string[] = [];

async function makeUser(timezone = 'Asia/Seoul') {
  const email = `rem-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client: Client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const p = await client.from('profiles').insert({ id: data.user.id, display_name: '알림', avatar_color: '#208AEF', timezone });
  if (p.error) throw p.error;
  return { id: data.user.id, client };
}

async function makeItem(u: { id: string; client: Client }, title = '항목') {
  const r = await u.client.from('items').insert({ user_id: u.id, title }).select('id').single();
  if (r.error) throw r.error;
  return r.data.id;
}

const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: unknown) => (e instanceof ReminderActionError ? e.reason : `unexpected: ${String(e)}`),
  );

/** 'YYYY-MM-DD' + n일 */
const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

afterAll(async () => {
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

describe('REM-01·02·07 setReminder / deleteReminder', () => {
  it('날짜 기준: 발송 시각 = (날짜 − 시점) 09:00 서울 = 00:00Z', async () => {
    const u = await makeUser();
    const itemId = await makeItem(u);
    const target = addDays(todayIn('Asia/Seoul'), 30);
    const r = await setReminder(u.client, itemId, { type: 'date', target_date: target, lead_days: 7 });
    expect(r).toMatchObject({ item_id: itemId, type: 'date', target_date: target, lead_days: 7, fired: false, enabled: true });
    expect(new Date(r.next_fire_at).toISOString()).toBe(`${addDays(target, -7)}T00:00:00.000Z`);
  });

  it('사용자 시간대 기준: 뉴욕 09:00 = 14:00Z (겨울, EST)', async () => {
    const u = await makeUser('America/New_York');
    const itemId = await makeItem(u);
    const target = '2027-01-20';
    const r = await setReminder(u.client, itemId, { type: 'date', target_date: target, lead_days: 0 });
    expect(new Date(r.next_fire_at).toISOString()).toBe('2027-01-20T14:00:00.000Z');
  });

  it('REM-02: 오늘 날짜 + 1일 전 → 발송 시각(어제 09:00)이 지났으므로 in_past, 저장 안 됨', async () => {
    const u = await makeUser();
    const itemId = await makeItem(u);
    expect(await reasonOf(setReminder(u.client, itemId, { type: 'date', target_date: todayIn('Asia/Seoul'), lead_days: 1 }))).toBe('in_past');
    expect(await listReminders(u.client)).toEqual([]);
  });

  it('REM-01 아이템당 1개: 다시 설정하면 바뀐다(반복으로), 끄면 사라진다', async () => {
    const u = await makeUser();
    const itemId = await makeItem(u);
    await setReminder(u.client, itemId, { type: 'date', target_date: addDays(todayIn('Asia/Seoul'), 10), lead_days: 0 });
    const r = await setReminder(u.client, itemId, { type: 'repeat', every_days: 14 });
    expect(r).toMatchObject({ type: 'repeat', every_days: 14, target_date: null, lead_days: null });
    const mine = await listReminders(u.client);
    expect(mine).toHaveLength(1);
    expect(mine[0].type).toBe('repeat');

    await deleteReminder(u.client, itemId);
    expect(await listReminders(u.client)).toEqual([]);
  });

  it('목록에 없는 주기 → invalid', async () => {
    const u = await makeUser();
    const itemId = await makeItem(u);
    expect(await reasonOf(setReminder(u.client, itemId, { type: 'repeat', every_days: 10 }))).toBe('invalid');
  });
});

describe('RLS: 남의 알림', () => {
  it('남의 아이템에는 설정할 수 없고(not_found), 남의 알림·발송 기록은 안 보이고 못 지운다', async () => {
    const a = await makeUser();
    const b = await makeUser();
    const itemId = await makeItem(a, 'A 항목');
    const rem = await setReminder(a.client, itemId, { type: 'repeat', every_days: 7 });
    await admin
      .from('reminder_deliveries')
      .insert({ reminder_id: rem.id, user_id: a.id, item_id: itemId, fire_at: new Date().toISOString(), reason: 'repeat' })
      .throwOnError();

    expect(await reasonOf(setReminder(b.client, itemId, { type: 'repeat', every_days: 7 }))).toBe('not_found');
    expect(await listReminders(b.client)).toEqual([]);
    expect(await listDeliveries(b.client)).toEqual([]);
    await deleteReminder(b.client, itemId); // RLS로 0행 — 오류 없이 아무 일도 없다
    expect(await listReminders(a.client)).toHaveLength(1);
    expect((await listDeliveries(a.client)).map((d) => d.item_id)).toEqual([itemId]);
  });
});

describe('REM-06 받은 알림 최근 50개', () => {
  it('51건이면 최근 50건만, 발송 시각 최신순 (가장 오래된 1건 제외)', async () => {
    const u = await makeUser();
    const itemId = await makeItem(u);
    const rem = await setReminder(u.client, itemId, { type: 'repeat', every_days: 7 });
    const base = Date.parse('2026-01-01T00:00:00Z');
    const rows = Array.from({ length: 51 }, (_, i) => ({
      reminder_id: rem.id,
      user_id: u.id,
      item_id: itemId,
      fire_at: new Date(base + i * 7 * 24 * 3600 * 1000).toISOString(),
      reason: 'repeat',
    }));
    await admin.from('reminder_deliveries').insert(rows).throwOnError();

    const got = await listDeliveries(u.client);
    expect(got).toHaveLength(50);
    expect(new Date(got[0].fire_at).toISOString()).toBe(rows[50].fire_at);
    expect(new Date(got[49].fire_at).toISOString()).toBe(rows[1].fire_at);
    expect(got.some((d) => new Date(d.fire_at).toISOString() === rows[0].fire_at)).toBe(false);
  });
});

/// <reference types="node" />
/**
 * M9-1 마이페이지 설정 요청 → 실제 로컬 Supabase(RLS + 트리거 + Edge Function delete_account + Storage). DB는 모킹하지 않는다.
 * 기대값: SET-02(알림 종류 켜기·끄기, 본인만), PRD 12장(시간대 변경 → 예정 알림 재계산, 없는 시간대 거부),
 * AUTH-04(모든 데이터 영구 삭제, 소유 노트는 가장 먼저 참여한 멤버에게, 없으면 삭제) + 결정(남의 노트에 담은 항목·댓글도 삭제).
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { setReminder } from '../../reminders/reminders-request';
import { DELETE_ACCOUNT_FUNCTION, deleteAccount, getNotifySettings, setNotifySetting, setTimezone, SettingsActionError } from '../settings-request';

type Client = SupabaseClient<Database>;
type User = { id: string; client: Client };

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

async function makeUser(name: string, timezone = 'Asia/Seoul'): Promise<User> {
  const email = `settings-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const p = await client.from('profiles').insert({ id: data.user.id, display_name: name, avatar_color: '#208AEF', timezone });
  if (p.error) throw p.error;
  return { id: data.user.id, client };
}

const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: unknown) => (e instanceof SettingsActionError ? e.reason : `unexpected: ${String(e)}`),
  );

async function userExists(id: string) {
  const { data } = await admin.auth.admin.getUserById(id);
  return !!data.user;
}

afterAll(async () => {
  for (const id of users) if (await userExists(id)) await admin.auth.admin.deleteUser(id);
});

describe('SET-02 알림 종류별 켜기·끄기', () => {
  it('처음엔 모두 켜짐, 본인 것은 끌 수 있고 남의 것은 바뀌지 않는다', async () => {
    const a = await makeUser('설정A');
    const b = await makeUser('설정B');
    expect(await getNotifySettings(a.client, a.id)).toEqual({ notify_reminders: true, notify_note_activity: true, notify_input_guide: true });

    await setNotifySetting(a.client, a.id, 'notify_note_activity', false);
    expect(await getNotifySettings(a.client, a.id)).toMatchObject({ notify_reminders: true, notify_note_activity: false });

    expect(await reasonOf(setNotifySetting(a.client, b.id, 'notify_reminders', false))).toBe('failed'); // RLS로 0행
    expect(await getNotifySettings(b.client, b.id)).toMatchObject({ notify_reminders: true });
  });
});

describe('PRD 12장 시간대 변경', () => {
  it('바꾸면 예정 알림이 새 시간대 09:00으로 다시 계산된다 (서울 → 뉴욕)', async () => {
    const a = await makeUser('시간대A');
    const item = await a.client.from('items').insert({ user_id: a.id, title: '연말 공연' }).select('id').single();
    if (item.error) throw item.error;
    const r = await setReminder(a.client, item.data.id, { type: 'date', target_date: '2030-12-24', lead_days: 0 });
    expect(new Date(r.next_fire_at).toISOString()).toBe('2030-12-24T00:00:00.000Z'); // 서울 09:00

    await setTimezone(a.client, a.id, 'America/New_York');
    const after = await a.client.from('reminders').select('next_fire_at').eq('item_id', item.data.id).single();
    expect(new Date(after.data!.next_fire_at).toISOString()).toBe('2030-12-24T14:00:00.000Z'); // 뉴욕 09:00 (EST)
    const profile = await a.client.from('profiles').select('timezone').eq('id', a.id).single();
    expect(profile.data?.timezone).toBe('America/New_York');
  });

  it('없는 시간대 이름은 거부하고 그대로 둔다', async () => {
    const a = await makeUser('시간대B');
    expect(await reasonOf(setTimezone(a.client, a.id, 'Asia/Atlantis'))).toBe('timezone_invalid');
    const profile = await a.client.from('profiles').select('timezone').eq('id', a.id).single();
    expect(profile.data?.timezone).toBe('Asia/Seoul');
  });
});

describe('AUTH-04 계정 삭제 (Edge Function delete_account)', () => {
  it('AUTH-04: 로그인하지 않으면 401 → unauthorized', async () => {
    const anon = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
    expect(await reasonOf(deleteAccount(anon))).toBe('unauthorized');
  });

  it('AUTH-04: 1단계(DB 정리)만 끝나고 멈췄어도 다시 부르면 마저 지운다, 이미 지운 뒤 또 부르면 unauthorized(앱은 로그아웃)', async () => {
    const a = await makeUser('재시도A');
    const c = await makeUser('재시도C');
    const note = (await a.client.from('notes').insert({ owner_id: a.id, title: '재시도 노트' }).select('id').single()).data!.id;
    await admin.from('note_members').insert({ note_id: note, user_id: c.id, role: 'member', push_enabled: true }).throwOnError();
    const item = await a.client.from('items').insert({ user_id: a.id, title: '남은 항목' }).select('id').single();
    if (item.error) throw item.error;

    // 1단계만 실행된 상황 (함수가 Storage·auth 삭제 전에 멈춤)
    const first = await admin.rpc('prepare_account_deletion', { p_user: a.id });
    expect(first.error).toBeNull();
    expect(await userExists(a.id)).toBe(true);

    const res = await deleteAccount(a.client);
    expect(res).toMatchObject({ transferred_notes: 0, deleted_notes: 0 }); // 이미 넘겨서 다시 넘기지 않는다
    expect(await userExists(a.id)).toBe(false);
    expect((await admin.from('items').select('id').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('notes').select('owner_id').eq('id', note).single()).data?.owner_id).toBe(c.id);

    // 응답을 못 받은 앱이 다시 누른 경우: 서버는 이 로그인을 모른다 → unauthorized (화면은 이 기기에서 로그아웃)
    expect(await reasonOf(deleteAccount(a.client))).toBe('unauthorized');
  });

  it('요청 본문으로 다른 사람 id를 보내도 로그인한 본인 계정만 지운다', async () => {
    const x = await makeUser('본인X');
    const victim = await makeUser('다른Y');
    const res = await x.client.functions.invoke(DELETE_ACCOUNT_FUNCTION, { body: { user_id: victim.id, p_user: victim.id } });
    expect(res.error).toBeNull();
    expect(await userExists(x.id)).toBe(false);
    expect(await userExists(victim.id)).toBe(true);
    const vp = await admin.from('profiles').select('id').eq('id', victim.id);
    expect(vp.data).toHaveLength(1);
  });

  it('모든 데이터를 지우고, 소유 노트는 가장 먼저 참여한 멤버에게·혼자면 삭제, 남의 노트에 담은 항목·댓글도 삭제', async () => {
    const a = await makeUser('떠나는A');
    const b = await makeUser('멤버B');
    const c = await makeUser('멤버C');
    // 다른 사용자의 파일은 남아야 한다 (prefix 범위 확인)
    const bItem0 = await b.client.from('items').insert({ user_id: b.id, title: 'B 항목' }).select('id').single();
    if (bItem0.error) throw bItem0.error;
    const bPath = `${b.id}/${bItem0.data.id}/${randomUUID()}.jpg`;
    const bUp = await b.client.storage.from('shots').upload(bPath, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' });
    if (bUp.error) throw bUp.error;

    // 아이템 + 스크린샷 파일(Storage) + 알림 + 구독
    const item = await a.client.from('items').insert({ user_id: a.id, title: '내 항목' }).select('id').single();
    if (item.error) throw item.error;
    const shotId = randomUUID();
    const path = `${a.id}/${item.data.id}/${shotId}.jpg`;
    const up = await a.client.storage.from('shots').upload(path, new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), { contentType: 'image/jpeg' });
    if (up.error) throw up.error;
    await a.client.from('item_shots').insert({ id: shotId, item_id: item.data.id, storage_path: path, sort_order: 0 }).throwOnError();
    await setReminder(a.client, item.data.id, { type: 'repeat', every_days: 7 });
    await a.client
      .from('push_tokens')
      .insert({ user_id: a.id, token: 'https://fcm.googleapis.com/fcm/send/x', platform: 'web', p256dh: 'P', auth: 'A' })
      .throwOnError();

    // N1: A 소유, C가 B보다 먼저 참여 / N2: A 혼자 / N3: B 소유, A가 항목·댓글
    const n1 = (await a.client.from('notes').insert({ owner_id: a.id, title: 'A의 여행' }).select('id').single()).data!.id;
    const n2 = (await a.client.from('notes').insert({ owner_id: a.id, title: 'A 혼자' }).select('id').single()).data!.id;
    const n3 = (await b.client.from('notes').insert({ owner_id: b.id, title: 'B의 맛집' }).select('id').single()).data!.id;
    await admin
      .from('note_members')
      .insert([
        { note_id: n1, user_id: c.id, role: 'member', push_enabled: true, joined_at: '2026-11-01T00:00:00Z' },
        { note_id: n1, user_id: b.id, role: 'member', push_enabled: true, joined_at: '2026-11-02T00:00:00Z' },
        { note_id: n3, user_id: a.id, role: 'member', push_enabled: true, joined_at: '2026-11-01T00:00:00Z' },
      ])
      .throwOnError();
    const aItemInB = await a.client.from('note_items').insert({ note_id: n3, title: 'A가 B 노트에', added_by: a.id }).select('id').single();
    if (aItemInB.error) throw aItemInB.error;
    const bItem = await b.client.from('note_items').insert({ note_id: n3, title: 'B 항목', added_by: b.id }).select('id').single();
    if (bItem.error) throw bItem.error;
    await a.client.from('note_comments').insert({ note_item_id: bItem.data.id, user_id: a.id, body: 'A 댓글' }).throwOnError();
    await a.client.from('note_item_likes').insert({ note_item_id: bItem.data.id, user_id: a.id }).throwOnError();
    const rem = await a.client.from('reminders').select('id').eq('item_id', item.data.id).single();
    await admin
      .from('reminder_deliveries')
      .insert({ reminder_id: rem.data!.id, user_id: a.id, item_id: item.data.id, fire_at: new Date().toISOString(), reason: 'repeat' })
      .throwOnError();
    await admin
      .from('note_push_state')
      .insert({ note_id: n3, user_id: a.id, last_sent_at: new Date().toISOString(), last_activity_at: new Date().toISOString() })
      .throwOnError();

    const result = await deleteAccount(a.client);
    expect(result).toMatchObject({ transferred_notes: 1, deleted_notes: 1 });

    // 계정·프로필·아이템·알림·구독이 없다
    expect(await userExists(a.id)).toBe(false);
    expect((await admin.from('profiles').select('id').eq('id', a.id)).data).toEqual([]);
    expect((await admin.from('items').select('id').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('item_shots').select('id').eq('id', shotId)).data).toEqual([]);
    expect((await admin.from('reminders').select('id').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('push_tokens').select('token').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('categories').select('id').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('note_members').select('note_id').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('reminder_deliveries').select('id').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('note_push_state').select('note_id').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('note_item_likes').select('user_id').eq('user_id', a.id)).data).toEqual([]);
    expect((await admin.from('note_activities').select('id').eq('actor_id', a.id)).data).toEqual([]);
    // Storage: A의 파일은 없고, B의 파일은 남는다
    const files = await admin.storage.from('shots').list(`${a.id}/${item.data.id}`);
    expect(files.error).toBeNull();
    expect(files.data).toEqual([]);
    const top = await admin.storage.from('shots').list(a.id);
    expect(top.error).toBeNull();
    expect(top.data).toEqual([]);
    const bFile = await admin.storage.from('shots').download(bPath);
    expect(bFile.error).toBeNull();

    // 노트: N1은 C에게, N2는 삭제, N3의 A 항목·댓글 삭제 / B 것은 그대로
    expect((await admin.from('notes').select('owner_id').eq('id', n1).single()).data?.owner_id).toBe(c.id);
    expect((await admin.from('notes').select('id').eq('id', n2)).data).toEqual([]);
    const n3items = (await admin.from('note_items').select('title').eq('note_id', n3)).data?.map((i) => i.title);
    expect(n3items).toEqual(['B 항목']);
    expect((await admin.from('note_comments').select('id').eq('user_id', a.id)).data).toEqual([]);
    // B는 영향 없음
    expect(await userExists(b.id)).toBe(true);
  });
});

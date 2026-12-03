/// <reference types="node" />
/**
 * 공유 노트 스크린샷 (2026-12-03 결정: PRD 15장 이슈 4 허용, RULE-06·NOTE-05 변경) → 실제 로컬 Supabase(API·RLS·Storage). DB는 모킹하지 않는다.
 * 기대값: 보관함에서 담으면 올라간 스크린샷이 노트 버킷으로 복사, 직접 추가는 고른 이미지를 올림, 멤버만 보기(서명 URL),
 *         항목 빼기·노트 삭제 시 파일도 정리, 보관함 원본을 지워도 노트 복사본은 남는다.
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { SHOTS_BUCKET, shotPath } from '../../shots/shot-path';
import { NOTE_SHOTS_BUCKET, signNoteShotUrls, uploadNoteShots } from '../note-shots';
import { acceptInvite, addDirectItem, addFromItem, createInvite, createNote, deleteNote, listNoteItems, NoteActionError, removeNoteItem } from '../notes-request';

// expo-crypto는 앱 런타임 모듈이라 node 테스트에서는 node:crypto로 대신한다 (DB·Storage는 실제)
jest.mock('expo-crypto', () => ({ randomUUID: () => jest.requireActual<typeof import('node:crypto')>('node:crypto').randomUUID() }));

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

async function makeUser(name: string): Promise<User> {
  const email = `notes-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const p = await client.from('profiles').insert({ id: data.user.id, display_name: name, avatar_color: '#208AEF' });
  if (p.error) throw p.error;
  return { id: data.user.id, client };
}

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9])], { type: 'image/jpeg' });
const files = async (client: Client, folder: string) =>
  ((await client.storage.from(NOTE_SHOTS_BUCKET).list(folder)).data ?? []).filter((f) => f.id).map((f) => f.name);

let o: User;
let m: User;
let x: User;
let noteId = '';

beforeAll(async () => {
  o = await makeUser('소유자');
  m = await makeUser('멤버');
  x = await makeUser('외부인');
  noteId = await createNote(o.client, o.id, '스크린샷 노트');
  const inv = await createInvite(o.client, noteId);
  await acceptInvite(m.client, inv.token);
});

afterAll(async () => {
  for (const id of users) await admin.from('notes').delete().eq('owner_id', id);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`);
  }
});

describe('공유 노트 스크린샷 (실제 Supabase)', () => {
  let fromItemId = '';

  it('NOTE-05 (2): 보관함에서 담으면 올라간 스크린샷이 순서대로 노트 버킷에 복사되고, 원본을 지워도 남는다', async () => {
    const itemId = randomUUID();
    expect((await m.client.from('items').insert({ id: itemId, user_id: m.id, title: '성수 카페' })).error).toBeNull();
    for (const [i, shotId] of [randomUUID(), randomUUID()].entries()) {
      const path = shotPath(m.id, itemId, shotId);
      expect((await m.client.storage.from(SHOTS_BUCKET).upload(path, jpeg(), { contentType: 'image/jpeg' })).error).toBeNull();
      expect((await m.client.from('item_shots').insert({ id: shotId, item_id: itemId, storage_path: path, sort_order: i })).error).toBeNull();
    }
    expect(await addFromItem(m.client, m.id, noteId, { id: itemId, title: '성수 카페', url: null, platform: null, category_name: null })).toEqual({ added: 2, failed: 0 });
    const item = (await listNoteItems(o.client, noteId)).find((i) => i.title === '성수 카페')!;
    fromItemId = item.id;
    expect(item.shots).toHaveLength(2);
    expect(item.shots.map((s) => s.sort_order)).toEqual([0, 1]);
    expect(item.shots.every((s) => s.storage_path.startsWith(`${noteId}/${item.id}/`))).toBe(true);
    // 다른 멤버(소유자)가 서명 URL로 실제 파일을 받는다
    const urls = await signNoteShotUrls(o.client, item.shots.map((s) => s.storage_path));
    expect((await fetch(urls[item.shots[0].storage_path])).status).toBe(200);
    // 보관함 원본 파일을 지워도 노트 복사본은 그대로
    const own = ((await m.client.storage.from(SHOTS_BUCKET).list(`${m.id}/${itemId}`)).data ?? []).map((f) => `${m.id}/${itemId}/${f.name}`);
    expect((await m.client.storage.from(SHOTS_BUCKET).remove(own)).error).toBeNull();
    expect(await files(o.client, `${noteId}/${item.id}`)).toHaveLength(2);
  });

  it('NOTE-05 (3): 직접 추가에 고른 스크린샷이 붙는다 (최대 10장 — 넘는 장은 올리지 않음)', async () => {
    const r = await addDirectItem(o.client, o.id, noteId, { title: '렌터카', url: null, platform: null });
    expect(r).toEqual({ added: 0, failed: 0 });
    const item = (await listNoteItems(o.client, noteId)).find((i) => i.title === '렌터카')!;
    const many = Array.from({ length: 11 }, jpeg);
    expect(await uploadNoteShots(o.client, noteId, item.id, many, async (b) => b)).toEqual({ added: 10, failed: 0 });
    expect((await listNoteItems(m.client, noteId)).find((i) => i.id === item.id)!.shots).toHaveLength(10);
  });

  it('권한: 외부인은 행·파일 모두 볼 수 없고, 남이 담은 항목에는 붙일 수 없다', async () => {
    expect((await x.client.from('note_item_shots').select('id')).data).toEqual([]);
    const item = (await listNoteItems(o.client, noteId)).find((i) => i.id === fromItemId)!;
    const signed = await x.client.storage.from(NOTE_SHOTS_BUCKET).createSignedUrls([item.shots[0].storage_path], 60);
    expect(signed.error !== null || signed.data?.every((d) => !d.signedUrl)).toBe(true);
    // 소유자가 멤버가 담은 항목에 붙이려 하면 실패
    expect(await uploadNoteShots(o.client, noteId, fromItemId, [jpeg()], async (b) => b)).toEqual({ added: 0, failed: 1 });
  });

  it('NOTE-07: 항목을 빼면 그 항목의 파일도 지워진다 (다른 멤버가 빼도)', async () => {
    await removeNoteItem(o.client, fromItemId, noteId);
    expect(await files(m.client, `${noteId}/${fromItemId}`)).toEqual([]);
    expect((await admin.from('note_item_shots').select('id').eq('note_item_id', fromItemId)).data).toEqual([]);
  });

  it('노트 삭제: 모든 스크린샷 파일이 지워진다 (소유자만)', async () => {
    const reason = await deleteNote(m.client, noteId).then(() => 'ok', (e: unknown) => (e instanceof NoteActionError ? e.reason : String(e)));
    expect(reason).toBe('not_allowed');
    expect((await admin.storage.from(NOTE_SHOTS_BUCKET).list(noteId)).data?.length).toBeGreaterThan(0); // 거부된 삭제는 파일도 건드리지 않는다
    await deleteNote(o.client, noteId);
    const left = await admin.storage.from(NOTE_SHOTS_BUCKET).list(noteId);
    expect((left.data ?? []).length).toBe(0);
  });
});

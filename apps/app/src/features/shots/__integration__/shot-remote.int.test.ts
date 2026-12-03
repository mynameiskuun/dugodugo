/// <reference types="node" />
/**
 * 실제 로컬 Supabase(Storage + DB + RLS)로 스크린샷 대기열 작업을 검증한다. DB·Storage는 모킹하지 않는다 (docs/testing.md).
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { sendOp } from '../../items/item-remote';
import type { QueueOp } from '../../../lib/offline-queue/queue';
import type { Database } from '../../../lib/supabase/database.types';
import { SHOTS_BUCKET, shotPath } from '../shot-path';
import { SIGNED_URL_SECONDS, signShotUrls } from '../shot-sign';

// 기대값 출처: SHOT-01 "0~10장", SHOT-03 "비공개 버킷, 서명 URL(1시간)로만 표시, 본인 외 접근 시 403",
// SHOT-04 "추가·삭제마다 ocr_text 재계산", ITEM-07 "스크린샷 파일도 Storage에서 삭제"(web-mvp 2-1: 삭제 후 객체 0개), PRD 8장 경로.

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
type User = { id: string; client: Client };
let a: User;
let b: User;

async function makeUser(label: string): Promise<User> {
  const email = `m5-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const profile = await client.from('profiles').insert({ id: data.user.id, display_name: label, avatar_color: '#208AEF' });
  if (profile.error) throw profile.error;
  return { id: data.user.id, client };
}

beforeAll(async () => {
  a = await makeUser('사용자A');
  b = await makeUser('사용자B');
});

afterAll(async () => {
  for (const id of users) {
    const folders = await admin.storage.from(SHOTS_BUCKET).list(id, { limit: 100 });
    for (const f of folders.data ?? []) {
      const files = await admin.storage.from(SHOTS_BUCKET).list(`${id}/${f.name}`, { limit: 100 });
      const paths = (files.data ?? []).map((x) => `${id}/${f.name}/${x.name}`);
      if (paths.length) await admin.storage.from(SHOTS_BUCKET).remove(paths);
    }
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`); // 조용히 남지 않게
  }
});

const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9])], { type: 'image/jpeg' });
const at = () => new Date().toISOString();

async function newItem(user: User): Promise<string> {
  const id = randomUUID();
  const op: QueueOp = {
    opId: randomUUID(),
    kind: 'create',
    id,
    userId: user.id,
    at: at(),
    data: { id, url: null, url_raw: null, platform: null, is_closed: false, title: null, category_id: null, memo: null },
  };
  expect(await sendOp(user.client, op)).toBe('ok');
  return id;
}

const addOp = (user: User, itemId: string, shotId: string, sortOrder: number, ocr_text?: string | null): QueueOp => ({
  opId: randomUUID(),
  kind: 'shot_add',
  id: itemId,
  userId: user.id,
  at: at(),
  data: { shotId, sortOrder, ...(ocr_text !== undefined ? { ocr_text } : {}) },
});
const withBlob = { getBlob: async () => jpeg() };

async function objectsIn(userId: string, itemId: string): Promise<string[]> {
  const { data, error } = await admin.storage.from(SHOTS_BUCKET).list(`${userId}/${itemId}`, { limit: 100 });
  if (error) throw error;
  return (data ?? []).map((f) => f.name).sort();
}
async function shotRows(itemId: string) {
  const { data, error } = await admin.from('item_shots').select('id, storage_path, sort_order, ocr_text').eq('item_id', itemId).order('sort_order');
  if (error) throw error;
  return data;
}
async function itemOcr(itemId: string) {
  const { data } = await admin.from('items').select('ocr_text').eq('id', itemId).maybeSingle();
  return data?.ocr_text ?? null;
}

describe('SHOT-01·03·04 스크린샷 업로드·삭제 (실제 로컬 Storage)', () => {
  it('추가: 파일을 {user}/{item}/{shot}.jpg에 올리고 행을 만든다. OCR 결과가 실려 있으면 아이템 합본까지', async () => {
    const itemId = await newItem(a);
    const shotId = randomUUID();
    expect(await sendOp(a.client, addOp(a, itemId, shotId, 0, '성수 카페 소금빵'), withBlob)).toBe('ok');
    expect(await objectsIn(a.id, itemId)).toEqual([`${shotId}.jpg`]);
    expect(await shotRows(itemId)).toEqual([{ id: shotId, storage_path: shotPath(a.id, itemId, shotId), sort_order: 0, ocr_text: '성수 카페 소금빵' }]);
    expect(await itemOcr(itemId)).toBe('성수 카페 소금빵');
  });

  it('재전송(같은 장)해도 파일·행이 하나뿐 (SHARE-07 중복 없음)', async () => {
    const itemId = await newItem(a);
    const op = addOp(a, itemId, randomUUID(), 0);
    expect(await sendOp(a.client, op, withBlob)).toBe('ok');
    expect(await sendOp(a.client, op, withBlob)).toBe('ok');
    expect(await objectsIn(a.id, itemId)).toHaveLength(1);
    expect(await shotRows(itemId)).toHaveLength(1);
  });

  it('OCR 결과가 업로드 뒤에 오면 행을 고치고 아이템 합본이 다시 계산된다', async () => {
    const itemId = await newItem(a);
    const [s1, s2] = [randomUUID(), randomUUID()];
    await sendOp(a.client, addOp(a, itemId, s1, 0), withBlob);
    await sendOp(a.client, addOp(a, itemId, s2, 1, '두 번째'), withBlob);
    const ocrOp: QueueOp = { opId: randomUUID(), kind: 'shot_ocr', id: itemId, userId: a.id, at: at(), data: { shotId: s1, ocr_text: '첫 번째' } };
    expect(await sendOp(a.client, ocrOp)).toBe('ok');
    expect(await itemOcr(itemId)).toBe('첫 번째\n두 번째');
  });

  it('SHOT-03: 본인은 서명 URL로 볼 수 있고, 다른 사용자는 서명 URL을 만들 수 없다', async () => {
    const itemId = await newItem(a);
    const shotId = randomUUID();
    await sendOp(a.client, addOp(a, itemId, shotId, 0), withBlob);
    const path = shotPath(a.id, itemId, shotId);

    const mine = await a.client.storage.from(SHOTS_BUCKET).createSignedUrl(path, 3600);
    expect(mine.error).toBeNull();
    const res = await fetch(mine.data!.signedUrl);
    expect(res.status).toBe(200);

    const others = await b.client.storage.from(SHOTS_BUCKET).createSignedUrl(path, 3600);
    expect(others.data).toBeNull();
    expect(others.error).not.toBeNull();
    const direct = await b.client.storage.from(SHOTS_BUCKET).download(path);
    expect(direct.data).toBeNull();
  });

  it('SHOT-03: 앱이 만드는 서명 URL은 1시간짜리다 (signShotUrls)', async () => {
    const itemId = await newItem(a);
    const shotId = randomUUID();
    await sendOp(a.client, addOp(a, itemId, shotId, 0), withBlob);
    const path = shotPath(a.id, itemId, shotId);
    const urls = await signShotUrls(a.client, [path]);
    const token = new URL(urls[path]).searchParams.get('token')!;
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as { exp: number; iat: number };
    expect(SIGNED_URL_SECONDS).toBe(3600);
    expect(claims.exp - claims.iat).toBe(3600);
    expect((await fetch(urls[path])).status).toBe(200);
  });

  it('SHOT-03: 다른 사용자는 내 파일을 받지도 서명하지도 못한다 — 상태 코드 확인', async () => {
    const itemId = await newItem(a);
    const shotId = randomUUID();
    await sendOp(a.client, addOp(a, itemId, shotId, 0), withBlob);
    const path = shotPath(a.id, itemId, shotId);
    const { data: session } = await b.client.auth.getSession();
    const headers = { apikey: status.PUBLISHABLE_KEY, Authorization: `Bearer ${session.session!.access_token}` };
    // Supabase Storage는 RLS로 보이지 않는 객체를 "없음"으로 답한다(존재 여부를 숨김) — PRD "403"과 같은 의미의 접근 거부
    const download = await fetch(`${status.API_URL}/storage/v1/object/authenticated/${SHOTS_BUCKET}/${path}`, { headers });
    expect([400, 403, 404]).toContain(download.status);
    expect(download.status).not.toBe(200);
    const sign = await fetch(`${status.API_URL}/storage/v1/object/sign/${SHOTS_BUCKET}/${path}`, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ expiresIn: 3600 }),
    });
    expect([400, 403, 404]).toContain(sign.status);
  });

  it('SHOT-03: 공개 주소로는 볼 수 없다 (비공개 버킷)', async () => {
    const itemId = await newItem(a);
    const shotId = randomUUID();
    await sendOp(a.client, addOp(a, itemId, shotId, 0), withBlob);
    const publicUrl = a.client.storage.from(SHOTS_BUCKET).getPublicUrl(shotPath(a.id, itemId, shotId)).data.publicUrl;
    expect((await fetch(publicUrl)).status).not.toBe(200);
  });

  it('SHOT-03: 버킷은 JPEG만 받는다', async () => {
    const itemId = await newItem(a);
    const up = await a.client.storage
      .from(SHOTS_BUCKET)
      .upload(`${a.id}/${itemId}/x.png`, new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' }), { contentType: 'image/png' });
    expect(up.error).not.toBeNull();
  });

  it('SHOT-01 삭제: 파일과 행이 모두 사라지고 합본에서 빠진다', async () => {
    const itemId = await newItem(a);
    const shotId = randomUUID();
    await sendOp(a.client, addOp(a, itemId, shotId, 0, '지울 글자'), withBlob);
    const op: QueueOp = { opId: randomUUID(), kind: 'shot_delete', id: itemId, userId: a.id, at: at(), data: { shotId } };
    expect(await sendOp(a.client, op)).toBe('ok');
    expect(await objectsIn(a.id, itemId)).toEqual([]);
    expect(await shotRows(itemId)).toEqual([]);
    expect(await itemOcr(itemId)).toBeNull();
    expect(await sendOp(a.client, op)).toBe('ok'); // 재전송해도 ok
  });

  it('SHOT-01 경계: 10장까지 올라가고 11번째는 버려지며 파일도 남지 않는다', async () => {
    const itemId = await newItem(a);
    for (let i = 0; i < 10; i++) expect(await sendOp(a.client, addOp(a, itemId, randomUUID(), i), withBlob)).toBe('ok');
    const eleventh = randomUUID();
    expect(await sendOp(a.client, addOp(a, itemId, eleventh, 10), withBlob)).toBe('drop');
    expect(await shotRows(itemId)).toHaveLength(10);
    expect(await objectsIn(a.id, itemId)).not.toContain(`${eleventh}.jpg`);
    expect(await objectsIn(a.id, itemId)).toHaveLength(10);
  });

  it('ITEM-07: 다른 기기에서 아이템을 지운 뒤 이 기기의 업로드 대기 장이 올라가도 파일이 남지 않는다', async () => {
    const itemId = await newItem(a);
    const del: QueueOp = { opId: randomUUID(), kind: 'delete', id: itemId, userId: a.id, at: at() };
    expect(await sendOp(a.client, del)).toBe('ok'); // 다른 기기에서 삭제
    expect(await sendOp(a.client, addOp(a, itemId, randomUUID(), 0), withBlob)).toBe('drop'); // RLS 42501
    expect(await objectsIn(a.id, itemId)).toEqual([]);
  });

  it('ITEM-07: 아이템을 지우면 폴더의 파일이 모두 지워진다 — 행 없이 남은 파일까지 (객체 0개)', async () => {
    const itemId = await newItem(a);
    await sendOp(a.client, addOp(a, itemId, randomUUID(), 0), withBlob);
    await sendOp(a.client, addOp(a, itemId, randomUUID(), 1), withBlob);
    // 업로드 도중 끊겨 행 없이 남은 파일
    await a.client.storage.from(SHOTS_BUCKET).upload(`${a.id}/${itemId}/${randomUUID()}.jpg`, jpeg(), { contentType: 'image/jpeg' });
    expect(await objectsIn(a.id, itemId)).toHaveLength(3);

    const del: QueueOp = { opId: randomUUID(), kind: 'delete', id: itemId, userId: a.id, at: at() };
    expect(await sendOp(a.client, del)).toBe('ok');
    expect(await objectsIn(a.id, itemId)).toEqual([]);
    expect(await shotRows(itemId)).toEqual([]);
    expect((await admin.from('items').select('id').eq('id', itemId)).data).toEqual([]);
  });

  it('기기 이미지가 없을 때: 이미 올라간 장이면 ok, 아니면 버린다', async () => {
    const itemId = await newItem(a);
    const uploaded = randomUUID();
    await sendOp(a.client, addOp(a, itemId, uploaded, 0), withBlob);
    const noBlob = { getBlob: async () => null };
    expect(await sendOp(a.client, addOp(a, itemId, uploaded, 0), noBlob)).toBe('ok');
    expect(await sendOp(a.client, addOp(a, itemId, randomUUID(), 1), noBlob)).toBe('drop');
  });

  it('RLS: 다른 사용자 이름으로 만든 작업은 Storage 정책에 막혀 버려진다 (대기열을 막지 않음, 파일·행 없음)', async () => {
    const itemId = await newItem(a);
    const shotId = randomUUID();
    const forged = { ...addOp(a, itemId, shotId, 0) }; // A의 경로·아이템
    expect(await sendOp(b.client, forged, withBlob)).toBe('drop'); // B의 세션으로
    expect(await objectsIn(a.id, itemId)).toEqual([]);
    expect(await shotRows(itemId)).toEqual([]);
  });

  it('AUTH-04 전제: 스크린샷이 있는 사용자도 Auth 관리 API로 삭제된다 (아이템·장·병합 기록 연쇄 삭제)', async () => {
    // 회귀: OCR 합본 트리거가 Auth 역할 권한으로 items를 갱신하다 "Database error deleting user" (20261202110000에서 수정)
    const c = await makeUser('탈퇴할 사용자');
    const itemId = await newItem(c);
    const shotOnly = await newItem(c);
    await sendOp(c.client, addOp(c, itemId, randomUUID(), 0, '글자'), withBlob);
    const dismissed = await c.client.from('dismissed_merges').insert({ user_id: c.id, link_item_id: itemId, shot_item_id: shotOnly });
    expect(dismissed.error).toBeNull();
    const { error } = await admin.auth.admin.deleteUser(c.id);
    expect(error).toBeNull();
    expect((await admin.from('items').select('id').eq('user_id', c.id)).data).toEqual([]);
    expect((await admin.from('item_shots').select('id').eq('item_id', itemId)).data).toEqual([]);
    expect((await admin.from('dismissed_merges').select('user_id').eq('user_id', c.id)).data).toEqual([]);
    users.splice(users.indexOf(c.id), 1);
  });

  it('RLS: 다른 사용자는 내 아이템을 지워도 파일이 지워지지 않는다', async () => {
    const itemId = await newItem(a);
    await sendOp(a.client, addOp(a, itemId, randomUUID(), 0), withBlob);
    const forged: QueueOp = { opId: randomUUID(), kind: 'delete', id: itemId, userId: a.id, at: at() };
    await sendOp(b.client, forged);
    expect(await objectsIn(a.id, itemId)).toHaveLength(1);
    expect((await admin.from('items').select('id').eq('id', itemId)).data).toHaveLength(1);
  });
});

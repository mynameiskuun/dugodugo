/// <reference types="node" />
/**
 * CLIP-03 병합을 실제 로컬 Supabase(Storage + RPC + RLS)로 검증한다. 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import { sendOp } from '../../items/item-remote';
import { SHOTS_BUCKET } from '../../shots/shot-path';
import type { QueueOp } from '../../../lib/offline-queue/queue';
import type { Database } from '../../../lib/supabase/database.types';
import { dismissMerge, fetchDismissedMerges, mergeItems } from '../merge-api';

// 기대값 출처: CLIP-03 "합치면 스크린샷·메모·카테고리를 링크 아이템으로 옮기고 스크린샷 아이템 삭제. [아니요]는 그 쌍에 대해 다시 묻지 않음",
// PRD 9장 merge_items "트랜잭션", SHOT-03 "본인 외 접근 불가", ITEM-07 "고아 파일 없음"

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
type User = { id: string; client: Client };
const users: string[] = [];
let a: User;
let b: User;

async function makeUser(label: string): Promise<User> {
  const email = `m52-${randomUUID()}@test.local`;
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

const at = () => new Date().toISOString();
const jpeg = () => new Blob([new Uint8Array([0xff, 0xd8, 1, 2, 0xff, 0xd9])], { type: 'image/jpeg' });

async function item(user: User, data: { url: string | null; title?: string | null; memo?: string | null }): Promise<string> {
  const id = randomUUID();
  const op: QueueOp = {
    opId: randomUUID(),
    kind: 'create',
    id,
    userId: user.id,
    at: at(),
    data: { id, url: data.url, url_raw: data.url, platform: data.url ? 'instagram' : null, is_closed: !!data.url, title: data.title ?? null, category_id: null, memo: data.memo ?? null },
  };
  expect(await sendOp(user.client, op)).toBe('ok');
  return id;
}
async function shot(user: User, itemId: string, sortOrder: number, ocr: string): Promise<string> {
  const shotId = randomUUID();
  const op: QueueOp = { opId: randomUUID(), kind: 'shot_add', id: itemId, userId: user.id, at: at(), data: { shotId, sortOrder, ocr_text: ocr } };
  expect(await sendOp(user.client, op, { getBlob: async () => jpeg() })).toBe('ok');
  return shotId;
}
const objects = async (userId: string, itemId: string) =>
  ((await admin.storage.from(SHOTS_BUCKET).list(`${userId}/${itemId}`, { limit: 100 })).data ?? []).map((f) => f.name).sort();

describe('CLIP-03 병합 (실제 로컬 Storage + RPC)', () => {
  it('스크린샷 파일·행이 링크 아이템으로 옮겨지고, 스크린샷 아이템과 옛 파일은 사라진다', async () => {
    const link = await item(a, { url: 'https://www.instagram.com/reel/M52aaaa/', memo: '링크 메모' });
    const shotItem = await item(a, { url: null, title: '성수 소금빵 카페', memo: '캡처 메모' });
    const s1 = await shot(a, shotItem, 0, '첫째');
    const s2 = await shot(a, shotItem, 1, '둘째');

    const merged = await mergeItems(a.client, a.id, link, shotItem);
    expect(merged).toMatchObject({ id: link, title: '성수 소금빵 카페', memo: '링크 메모 / 캡처 메모', status: 'ready', ocr_text: '첫째\n둘째' });
    expect(await objects(a.id, link)).toEqual([`${s1}.jpg`, `${s2}.jpg`].sort());
    expect(await objects(a.id, shotItem)).toEqual([]);
    expect((await admin.from('items').select('id').eq('id', shotItem)).data).toEqual([]);
    const rows = (await admin.from('item_shots').select('id, storage_path').eq('item_id', link).order('sort_order')).data!;
    expect(rows.map((r) => r.storage_path)).toEqual([`${a.id}/${link}/${s1}.jpg`, `${a.id}/${link}/${s2}.jpg`]);

    // 옮긴 파일을 서명 URL로 볼 수 있다
    const signed = await a.client.storage.from(SHOTS_BUCKET).createSignedUrl(rows[0].storage_path, 60);
    expect((await fetch(signed.data!.signedUrl)).status).toBe(200);
  });

  it('RPC가 거부하면(11장 초과) 아무것도 바뀌지 않고 복사본도 남지 않는다 (트랜잭션 + 정리)', async () => {
    const link = await item(a, { url: 'https://www.instagram.com/reel/M52bbbb/' });
    const shotItem = await item(a, { url: null });
    for (let i = 0; i < 6; i++) await shot(a, link, i, `링크${i}`);
    for (let i = 0; i < 5; i++) await shot(a, shotItem, i, `캡처${i}`);
    // 링크 아이템은 "스크린샷 0장" 조건이 아니지만 RPC 자체의 10장 검사를 본다
    await expect(mergeItems(a.client, a.id, link, shotItem)).rejects.toMatchObject({ stage: 'rpc' });
    expect(await objects(a.id, link)).toHaveLength(6);
    expect(await objects(a.id, shotItem)).toHaveLength(5);
    expect((await admin.from('item_shots').select('id').eq('item_id', shotItem)).data).toHaveLength(5);
  });

  it('RLS: 다른 사용자는 내 아이템을 합칠 수 없고 파일도 그대로다', async () => {
    const link = await item(a, { url: 'https://www.instagram.com/reel/M52cccc/' });
    const shotItem = await item(a, { url: null });
    await shot(a, shotItem, 0, 'x');
    // B에게는 A의 장이 보이지 않아(RLS) 복사할 것이 없고, RPC는 아이템을 찾지 못한다
    await expect(mergeItems(b.client, a.id, link, shotItem)).rejects.toMatchObject({ stage: 'rpc', message: expect.stringContaining('MERGE_NOT_FOUND') });
    expect(await objects(a.id, shotItem)).toHaveLength(1);
    expect(await objects(a.id, link)).toEqual([]);
    expect((await admin.from('items').select('id').eq('id', shotItem)).data).toHaveLength(1);
  });

  it('[아니요]는 기록돼 다시 조회되고, 다른 사용자는 남의 쌍을 기록할 수 없다', async () => {
    const link = await item(a, { url: 'https://www.instagram.com/reel/M52dddd/' });
    const shotItem = await item(a, { url: null });
    await dismissMerge(a.client, a.id, link, shotItem);
    await dismissMerge(a.client, a.id, link, shotItem); // 두 번 눌러도 오류 없음
    expect(await fetchDismissedMerges(a.client)).toContain(`${link}|${shotItem}`);
    // 남의 아이템 쌍: (아이템, user_id) 외래 키가 맞지 않아 거부 — 23503
    await expect(dismissMerge(b.client, b.id, link, shotItem)).rejects.toMatchObject({ code: '23503' });
    expect(await fetchDismissedMerges(b.client)).toEqual([]);
  });

  it('응답만 끊겨도(서버는 커밋) 합친 스크린샷이 깨지지 않는다 — 복사본을 지우지 않고 정상 결과', async () => {
    const link = await item(a, { url: 'https://www.instagram.com/reel/M52eeee/' });
    const shotItem = await item(a, { url: null, title: '응답 유실' });
    await shot(a, shotItem, 0, '글자');
    // RPC 요청은 서버에 그대로 보내고, 응답만 504로 바꾸는 클라이언트 (게이트웨이 시간 초과·모바일 연결 끊김)
    const { data: session } = await a.client.auth.getSession();
    const flaky = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, {
      ...noSession,
      global: {
        headers: { Authorization: `Bearer ${session.session!.access_token}` },
        fetch: async (input, init) => {
          const res = await fetch(input, init);
          return String(input).includes('/rpc/merge_items') ? new Response('upstream timeout', { status: 504 }) : res;
        },
      },
    });
    const merged = await mergeItems(flaky, a.id, link, shotItem);
    expect(merged).toMatchObject({ id: link, title: '응답 유실' });
    const rows = (await admin.from('item_shots').select('storage_path').eq('item_id', link)).data!;
    expect(rows).toHaveLength(1);
    for (const r of rows) {
      const signed = await a.client.storage.from(SHOTS_BUCKET).createSignedUrl(r.storage_path, 60);
      expect((await fetch(signed.data!.signedUrl)).status).toBe(200); // 새 경로의 파일이 실제로 있다
    }
    expect(await objects(a.id, shotItem)).toEqual([]);
  });

  it('파일 복사가 실패하면 아무것도 바뀌지 않고 이미 복사한 것도 지운다', async () => {
    const link = await item(a, { url: 'https://www.instagram.com/reel/M52ffff/' });
    const shotItem = await item(a, { url: null });
    const s1 = await shot(a, shotItem, 0, '첫째');
    const s2 = await shot(a, shotItem, 1, '둘째');
    await admin.storage.from(SHOTS_BUCKET).remove([`${a.id}/${shotItem}/${s2}.jpg`]); // 두 번째 파일이 사라진 상태
    await expect(mergeItems(a.client, a.id, link, shotItem)).rejects.toMatchObject({ stage: 'copy' });
    expect(await objects(a.id, link)).toEqual([]);
    expect(await objects(a.id, shotItem)).toEqual([`${s1}.jpg`]);
    expect((await admin.from('items').select('id').eq('id', shotItem)).data).toHaveLength(1);
  });

  it('지난번에 일부만 복사하고 끊겼어도 다시 합치면 성공한다 (이미 있는 복사본은 그대로 사용)', async () => {
    const link = await item(a, { url: 'https://www.instagram.com/reel/M52gggg/' });
    const shotItem = await item(a, { url: null });
    const s1 = await shot(a, shotItem, 0, '첫째');
    await a.client.storage.from(SHOTS_BUCKET).copy(`${a.id}/${shotItem}/${s1}.jpg`, `${a.id}/${link}/${s1}.jpg`);
    await expect(mergeItems(a.client, a.id, link, shotItem)).resolves.toMatchObject({ id: link });
    expect(await objects(a.id, link)).toEqual([`${s1}.jpg`]);
  });
});

/// <reference types="node" />
/**
 * SEARCH-04 "아이템 5,000개 기준 응답 300ms 이내 (서버)" — 실제 로컬 Supabase(PostgREST + RLS)로 잰다.
 * 측정값은 HTTP 왕복 시간(서버 시간 + 로컬 네트워크)이라 서버 시간보다 크다 → 이 값이 300ms 안이면 서버 기준도 만족.
 * 다른 사용자의 5,000개도 함께 넣어 "남의 데이터가 많아도" 내 검색이 느려지지 않는지 본다.
 * PRD 15장 오픈 이슈 7(pg_trgm으로 충분한지)의 근거: 한국어 1·2글자 검색을 함께 잰다.
 * 실행: pnpm db:start 후 pnpm --filter @moa/app test:perf (다른 통합 테스트와 섞으면 부하로 서로 느려진다)
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';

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

async function makeUser(slug: string): Promise<{ id: string; client: Client }> {
  const email = `search-${slug}-${randomUUID()}@test.local`;
  const password = randomUUID();
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const client = createClient<Database>(status.API_URL, status.PUBLISHABLE_KEY, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password });
  if (signIn.error) throw signIn.error;
  const profile = await client.from('profiles').insert({ id: data.user.id, display_name: slug, avatar_color: '#208AEF' });
  if (profile.error) throw profile.error;
  return { id: data.user.id, client };
}

const WORDS = ['성수', '소금빵', '제주', '카페', '맛집', '여행', '데이트', '전시', '브런치', '캠핑', '오마카세', '파스타', '야경', '산책', '서점', '빈티지', '팝업', '와인', '베이커리', '한옥'];
const pick = (i: number, k: number) => WORDS[(i * 7 + k * 13) % WORDS.length];

/** 5,000개: 제목(2~3단어), 메모(절반), OCR(4개 중 1개, 300자 정도) — 실제 사용보다 무겁게 */
async function seed(userId: string, categoryIds: string[], tag: string) {
  const rows = Array.from({ length: 5000 }, (_, i) => ({
    user_id: userId,
    title: `${pick(i, 1)} ${pick(i, 2)} ${tag}${i}`,
    memo: i % 2 ? `${pick(i, 3)} 메모 ${pick(i, 4)} 다시 가 보기` : null,
    ocr_text: i % 4 === 0 ? Array.from({ length: 30 }, (_, k) => pick(i, k)).join(' ') + ' 영업시간 10:00~21:00' : null,
    category_id: categoryIds[i % categoryIds.length],
    is_done: false,
  }));
  for (let i = 0; i < rows.length; i += 1000) {
    const { error } = await admin.from('items').insert(rows.slice(i, i + 1000));
    if (error) throw error;
  }
}

let me: { id: string; client: Client };

/** 내가 소유한 공유 노트 1개 + 항목 1,000개 + 댓글 500개 (노트 결합 경로 측정) */
async function seedNote(userId: string) {
  const note = await admin.from('notes').insert({ owner_id: userId, title: '여행 후보 모음', memo: '' }).select('id').single();
  if (note.error) throw note.error;
  const items = Array.from({ length: 1000 }, (_, i) => ({ note_id: note.data.id, title: `${pick(i, 5)} 후보 ${i}`, added_by: userId }));
  const ins = await admin.from('note_items').insert(items).select('id');
  if (ins.error) throw ins.error;
  const comments = ins.data.slice(0, 500).map((r, i) => ({ note_item_id: r.id, user_id: userId, body: `노트댓글 ${pick(i, 6)} 가 보자` }));
  const c = await admin.from('note_comments').insert(comments);
  if (c.error) throw c.error;
}

beforeAll(async () => {
  me = await makeUser('me');
  const other = await makeUser('other');
  const cats = async (uid: string) => ((await admin.from('categories').select('id').eq('user_id', uid)).data ?? []).map((c) => c.id);
  await seed(me.id, await cats(me.id), '내것');
  await seedNote(me.id);
  await seed(other.id, await cats(other.id), '남의것');
  // 통계 갱신 (대량 입력 직후 계획이 엉뚱하지 않게 — 운영에서는 autovacuum이 한다)
  const analyzed = spawnSync('docker exec supabase_db_moa psql -U postgres -c "analyze public.items, public.note_items, public.note_comments"', {
    shell: true,
    encoding: 'utf8',
  });
  if (analyzed.status !== 0) console.warn(`analyze 실패(측정은 계속): ${analyzed.stderr}`);
}, 120_000);

afterAll(async () => {
  // 노트를 소유한 사용자는 바로 지울 수 없다 (AUTH-04 소유권 처리는 M9)
  for (const id of users) await admin.from('notes').delete().eq('owner_id', id);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`);
  }
}, 120_000);

async function timed(q: string, extra: Record<string, unknown> = {}) {
  const times: number[] = [];
  let rows = 0;
  for (let k = 0; k < 6; k++) {
    const t = performance.now();
    const { data, error } = await me.client.rpc('search', { q, ...extra });
    const ms = performance.now() - t;
    if (error) throw error;
    rows = data.length;
    if (k > 0) times.push(ms); // 첫 번째는 연결·계획 캐시 준비로 제외
  }
  times.sort((a, b) => a - b);
  return { median: times[Math.floor(times.length / 2)], max: times.at(-1)!, rows };
}

describe('SEARCH-04 성능: 5,000개(+ 다른 사용자 5,000개)에서 300ms 이내', () => {
  it.each([
    ['빵', '1글자', 30],
    ['소금', '2글자', 30],
    ['소금빵', '3글자', 30],
    ['영업시간', 'OCR에만 있는 말', 30],
    ['내것4999', '한 개만 맞음', 1],
    ['노트댓글', '노트 댓글에만 있는 말 (노트 1,000항목 결합 경로)', 30],
    ['없는검색어', '결과 없음', 0],
  ])('"%s" (%s)', async (q, _label, rows) => {
    const r = await timed(q);
    // 보고용 (pnpm test:integration 출력에 남는다)
    console.log(`search "${q}": median ${r.median.toFixed(1)}ms, max ${r.max.toFixed(1)}ms, rows ${r.rows}`);
    expect(r.rows).toBe(rows); // 빈 결과를 빨리 돌려주는 회귀는 통과하지 못하게
    expect(r.max).toBeLessThan(300);
  });

  it('필터를 켜도 300ms 이내 (완료만)', async () => {
    const r = await timed('소금빵', { done_only: true });
    expect(r.rows).toBe(0);
    expect(r.max).toBeLessThan(300);
  });

  it('다른 사용자의 데이터는 나오지 않는다 (같은 단어가 5,000개 있어도)', async () => {
    const { data, error } = await me.client.rpc('search', { q: '남의것', limit: 50 });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });
});

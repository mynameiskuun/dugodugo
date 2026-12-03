/// <reference types="node" />
/**
 * M7 공유 노트 요청 → 실제 로컬 Supabase(API + RLS + 트리거 + RPC). DB는 모킹하지 않는다.
 * 기대값: PRD 7.12 NOTE-01~12와 권한표. 소유자 O, 멤버 M, 외부인 X.
 * 실행: pnpm db:start 후 pnpm test:integration
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

import type { Database } from '../../../lib/supabase/database.types';
import { ACTIVITY_LIMIT } from '../note-rules';
import {
  acceptInvite,
  addComment,
  addDirectItem,
  addFromItem,
  createInvite,
  createNote,
  deleteComment,
  deleteNote,
  getInviteInfo,
  getNote,
  leaveNote,
  listActivities,
  listComments,
  listMyNotes,
  listNoteItems,
  NoteActionError,
  removeMember,
  removeNoteItem,
  renameNote,
  saveMemo,
  setLike,
  setNotePush,
  transferOwnership,
} from '../notes-request';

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

const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => 'ok',
    (e: unknown) => (e instanceof NoteActionError ? e.reason : `unexpected: ${String(e)}`),
  );

let o: User;
let m: User;
let x: User;
let noteId = '';

beforeAll(async () => {
  o = await makeUser('소유자');
  m = await makeUser('지수');
  x = await makeUser('외부인');
});

afterAll(async () => {
  // 노트를 소유한 사용자는 바로 지울 수 없다 (AUTH-04 소유권 처리는 M9)
  for (const id of users) await admin.from('notes').delete().eq('owner_id', id);
  for (const id of users) {
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) throw new Error(`테스트 사용자 삭제 실패(${id}): ${error.message}`);
  }
});

describe('M7 공유 노트 (실제 Supabase)', () => {
  it('NOTE-01·09: 만들면 내 목록 맨 위, 내가 소유자, 활동 "노트를 만들었어요"', async () => {
    await createNote(o.client, o.id, '먼저 만든 노트');
    noteId = await createNote(o.client, o.id, '제주 3박 4일');
    const list = await listMyNotes(o.client);
    expect(list.map((n) => [n.title, n.my_role, n.member_count, n.item_count])).toEqual([
      ['제주 3박 4일', 'owner', 1, 0],
      ['먼저 만든 노트', 'owner', 1, 0],
    ]);
    expect(list[0].last_activity).toMatchObject({ type: 'created', actor_name: '소유자' });
  });

  it('NOTE-01 경계: 이름 31자는 서버도 거부', async () => {
    expect(await reasonOf(createNote(o.client, o.id, '가'.repeat(31)))).toBe('failed');
  });

  it('NOTE-02: 소유자가 초대 → 링크 정보 → 멤버가 수락, 외부인은 노트를 볼 수 없다', async () => {
    expect(await reasonOf(createInvite(m.client, noteId))).toBe('not_allowed'); // 아직 멤버도 아님
    const { token } = await createInvite(o.client, noteId);
    expect(await getInviteInfo(m.client, token)).toEqual({ status: 'ok', noteId, noteTitle: '제주 3박 4일', ownerName: '소유자', memberCount: 1 });
    expect(await acceptInvite(m.client, token)).toBe(noteId);
    expect((await getNote(m.client, noteId))?.members.map((u) => [u.display_name, u.role])).toEqual([
      ['소유자', 'owner'],
      ['지수', 'member'],
    ]);
    expect(await getNote(x.client, noteId)).toBeNull();
    expect(await reasonOf(acceptInvite(x.client, 'no-such-token'))).toBe('invite_not_found');
  });

  it('NOTE-05: 보관함 아이템을 담으면 복사본(제목·카테고리·링크·플랫폼), 같은 원본 두 번은 "이미 담긴 항목"', async () => {
    const itemId = randomUUID();
    const ins = await m.client.from('items').insert({ id: itemId, user_id: m.id, title: '흑돼지 맛집', url: 'https://youtu.be/m7', platform: 'youtube', memo: '메모는 복사 안 됨' });
    expect(ins.error).toBeNull();
    const src = { id: itemId, title: '흑돼지 맛집', url: 'https://youtu.be/m7', platform: 'youtube', category_name: '맛집' };
    await addFromItem(m.client, m.id, noteId, src);
    expect(await reasonOf(addFromItem(m.client, m.id, noteId, src))).toBe('duplicate_item');
    // 남의 아이템은 원본으로 담을 수 없다 (RLS)
    expect(await reasonOf(addFromItem(o.client, o.id, noteId, src))).toBe('not_allowed');
    await addDirectItem(o.client, o.id, noteId, { title: '렌터카', url: null, platform: null });
    const items = await listNoteItems(o.client, noteId);
    expect(items.map((i) => [i.title, i.category_name, i.url, i.source_item_id])).toEqual([
      ['렌터카', null, null, null],
      ['흑돼지 맛집', '맛집', 'https://youtu.be/m7', itemId],
    ]);
    expect(await reasonOf(addDirectItem(x.client, x.id, noteId, { title: '끼어들기', url: null, platform: null }))).toBe('not_allowed');
  });

  it('NOTE-06: 좋아요 토글(멤버당 1회), 댓글 1~300자, 본인·소유자만 댓글 삭제', async () => {
    const [car, pork] = await listNoteItems(m.client, noteId);
    await setLike(m.client, m.id, pork.id, true);
    await setLike(m.client, m.id, pork.id, true); // 두 번 눌러도 1회
    await setLike(o.client, o.id, pork.id, true);
    expect((await listNoteItems(o.client, noteId)).find((i) => i.id === pork.id)?.like_user_ids.sort()).toEqual([m.id, o.id].sort());
    await setLike(m.client, m.id, pork.id, false);
    expect((await listNoteItems(o.client, noteId)).find((i) => i.id === pork.id)?.like_user_ids).toEqual([o.id]);

    await addComment(o.client, o.id, pork.id, '여기 꼭 가자');
    await addComment(m.client, m.id, pork.id, '좋아');
    expect(await reasonOf(addComment(m.client, m.id, pork.id, '가'.repeat(301)))).toBe('failed');
    const comments = await listComments(m.client, pork.id);
    expect(comments.map((c) => [c.display_name, c.body])).toEqual([
      ['소유자', '여기 꼭 가자'],
      ['지수', '좋아'],
    ]);
    expect(await reasonOf(deleteComment(m.client, comments[0].id))).toBe('not_allowed'); // 멤버는 남의 댓글 X
    await deleteComment(o.client, comments[1].id); // 소유자는 남의 댓글 O
    expect((await listNoteItems(o.client, noteId)).find((i) => i.id === pork.id)?.comment_count).toBe(1);
    expect(car.comment_count).toBe(0);
  });

  it('NOTE-04: 메모 공동 편집 — 그 사이 다른 멤버가 저장했으면 충돌 알림, 마지막 저장이 이김', async () => {
    const first = await saveMemo(o.client, noteId, '렌터카 예약', null);
    expect(first).toMatchObject({ memo: '렌터카 예약', savedByName: '소유자', conflict: false });
    const base = (await getNote(m.client, noteId))!.memo_updated_at;
    await saveMemo(m.client, noteId, '지수가 고침', base);
    const late = await saveMemo(o.client, noteId, '소유자가 늦게 저장', base);
    expect(late).toMatchObject({ conflict: true, previousByName: '지수', memo: '소유자가 늦게 저장' });
    expect((await getNote(m.client, noteId))?.memo).toBe('소유자가 늦게 저장');
    expect(await reasonOf(saveMemo(o.client, noteId, '가'.repeat(2001), null))).toBe('memo_long');
  });

  it('NOTE-07: 항목 빼기는 모든 멤버, 활동에 남는다 (NOTE-08 최신순)', async () => {
    const car = (await listNoteItems(m.client, noteId)).find((i) => i.title === '렌터카')!;
    await removeNoteItem(m.client, car.id); // 소유자가 담은 항목을 멤버가 뺀다
    const acts = await listActivities(o.client, noteId, 20);
    expect(acts[0]).toMatchObject({ type: 'item_removed', actor_name: '지수', payload: { title: '렌터카' } });
    expect(acts.map((a) => a.type)).toEqual(
      expect.arrayContaining(['created', 'invited', 'joined', 'item_added', 'liked', 'commented', 'memo_updated', 'item_removed']),
    );
  });

  it('NOTE-08 경계: 상세에는 최근 20개만 (활동이 더 있어도)', async () => {
    expect(ACTIVITY_LIMIT).toBe(20);
    const pork = (await listNoteItems(o.client, noteId)).find((i) => i.title === '흑돼지 맛집')!;
    for (let i = 0; i < 20; i++) await setLike(o.client, o.id, pork.id, i % 2 === 0); // 좋아요 10번 더(취소는 활동 없음) → 활동 22개
    const acts = await listActivities(m.client, noteId, ACTIVITY_LIMIT);
    expect(acts).toHaveLength(20);
    expect(acts[0].type).toBe('liked'); // 최신순
  });

  it('보안: 링크는 http(s)만 — API로 javascript: 링크를 넣어도 서버가 거부', async () => {
    expect(await reasonOf(addDirectItem(m.client, m.id, noteId, { title: '위험', url: 'javascript:alert(1)', platform: null }))).toBe('failed');
  });

  it('NOTE-03 권한표: 이름 변경·노트 삭제·멤버 내보내기는 소유자만', async () => {
    expect(await reasonOf(renameNote(m.client, noteId, '바꿈'))).toBe('not_allowed');
    expect(await reasonOf(deleteNote(m.client, noteId))).toBe('not_allowed');
    expect(await reasonOf(removeMember(m.client, noteId, o.id))).toBe('not_allowed');
    await renameNote(o.client, noteId, '제주 여행');
    expect((await getNote(m.client, noteId))?.title).toBe('제주 여행');
  });

  it('NOTE-10: 노트별 알림 끄기는 본인 설정만 바뀐다', async () => {
    await setNotePush(m.client, m.id, noteId, false);
    const members = (await getNote(o.client, noteId))!.members;
    expect(members.map((u) => [u.display_name, u.push_enabled])).toEqual([
      ['소유자', true],
      ['지수', false],
    ]);
  });

  it('NOTE-11: 소유자는 이전 전에 못 나가고, 이전 후 나갈 수 있다. 새 소유자가 내보내기·삭제', async () => {
    expect(await reasonOf(leaveNote(o.client, o.id, noteId))).toBe('not_allowed');
    await transferOwnership(o.client, noteId, m.id);
    await leaveNote(o.client, o.id, noteId);
    expect(await getNote(o.client, noteId)).toBeNull();
    expect((await listMyNotes(m.client)).find((n) => n.id === noteId)).toMatchObject({ my_role: 'owner', member_count: 1 });

    // 다시 초대해서 내보내기 → 내보낸 사람은 남아 있던 링크로 다시 못 들어온다 (리뷰에서 찾은 결함)
    const { token } = await createInvite(m.client, noteId);
    await acceptInvite(x.client, token);
    await removeMember(m.client, noteId, x.id);
    expect(await getNote(x.client, noteId)).toBeNull();
    expect(await reasonOf(acceptInvite(x.client, token))).toBe('invite_revoked');
    expect(await getNote(x.client, noteId)).toBeNull();
    await deleteNote(m.client, noteId);
    expect(await listMyNotes(m.client)).toEqual([]);
  });
});

/**
 * M7 공유 노트 서버 요청 — 클라이언트를 주입받는다(실제 로컬 Supabase로 통합 테스트). 화면용 훅은 notes-api.ts.
 * 공유 노트는 여러 사람이 함께 쓰므로 **온라인 전용**(오프라인 대기열에 넣지 않음 — 충돌·권한을 서버가 바로 판정해야 한다).
 * 오류는 NoteActionError(reason)로 던진다 → note-rules.ts NOTE_ERROR 문구.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

import { noteErrorOf, type Activity, type NoteError, type NoteRole } from './note-rules';
import { copyItemShotsToNote, removeNoteFiles, removeNoteItemFiles, sortNoteShots, uploadNoteShots, type AttachResult, type NoteShot } from './note-shots';

type Client = SupabaseClient<Database>;

export class NoteActionError extends Error {
  constructor(readonly reason: NoteError) {
    super(reason);
    this.name = 'NoteActionError';
  }
}

type Res<T> = { data: T; error: { code?: string; message?: string } | null };

/** 오류면 사유와 함께 던지고, 값이 없으면(예상 밖) failed */
function check<T>(res: Res<T>): NonNullable<T> {
  if (res.error) throw new NoteActionError(noteErrorOf(res.error));
  if (res.data == null) throw new NoteActionError('failed');
  return res.data as NonNullable<T>;
}

/** 돌려받는 값이 없는 쓰기(insert·update·void RPC): 오류만 확인 */
function done(res: { error: { code?: string; message?: string } | null }): void {
  if (res.error) throw new NoteActionError(noteErrorOf(res.error));
}

/** 없을 수 있는 한 행 (maybeSingle) */
function checkMaybe<T>(res: Res<T>): T {
  if (res.error) throw new NoteActionError(noteErrorOf(res.error));
  return res.data;
}

// ── 목록 (NOTE-09)
export type MemberAvatar = { user_id: string; display_name: string; avatar_color: string };
export type NoteSummary = {
  id: string;
  title: string;
  my_role: NoteRole;
  member_count: number;
  item_count: number;
  members: MemberAvatar[];
  last_activity: (Activity & { created_at: string }) | null;
  last_activity_at: string;
};

export async function listMyNotes(client: Client): Promise<NoteSummary[]> {
  return check(await client.rpc('my_notes')) as unknown as NoteSummary[];
}

// ── 생성·이름·삭제 (NOTE-01·11)
export async function createNote(client: Client, userId: string, title: string): Promise<string> {
  const row = check(await client.from('notes').insert({ owner_id: userId, title }).select('id').single());
  return row.id;
}

export async function renameNote(client: Client, noteId: string, title: string): Promise<void> {
  const rows = check(await client.from('notes').update({ title }).eq('id', noteId).select('id'));
  if (!rows.length) throw new NoteActionError('not_allowed'); // 소유자가 아니면 RLS로 0행
}

export async function deleteNote(client: Client, noteId: string): Promise<void> {
  // 소유자인지 먼저 — 파일 삭제 정책은 멤버 누구나(항목 빼기용)라, 확인 없이 지우면 거부될 삭제 요청이 파일만 지운다
  const owner = await client.rpc('is_note_owner', { p_note_id: noteId });
  if (owner.error) throw new NoteActionError(noteErrorOf(owner.error));
  if (!owner.data) throw new NoteActionError('not_allowed');
  // 스크린샷 파일 먼저 (행은 노트와 함께 연쇄 삭제되지만 Storage 파일은 SQL로 지울 수 없다)
  await removeNoteFiles(client, noteId).catch(() => undefined);
  const rows = check(await client.from('notes').delete().eq('id', noteId).select('id'));
  if (!rows.length) throw new NoteActionError('not_allowed');
}

// ── 상세
export type NoteMember = { user_id: string; role: NoteRole; joined_at: string; push_enabled: boolean; display_name: string; avatar_color: string };
export type NoteDetail = {
  id: string;
  title: string;
  owner_id: string;
  memo: string;
  memo_updated_at: string | null;
  memo_updated_by: string | null;
  memo_updated_by_name: string | null;
  members: NoteMember[];
};

export async function getNote(client: Client, noteId: string): Promise<NoteDetail | null> {
  const note = checkMaybe(
    await client.from('notes').select('id, title, owner_id, memo, memo_updated_at, memo_updated_by').eq('id', noteId).maybeSingle(),
  );
  if (!note) return null; // 없거나 멤버가 아님(RLS)
  const rows = check(
    await client.from('note_members').select('user_id, role, joined_at, push_enabled, profiles(display_name, avatar_color)').eq('note_id', noteId).order('joined_at'),
  );
  const members: NoteMember[] = rows.map((m) => ({
    user_id: m.user_id,
    role: m.role as NoteRole,
    joined_at: m.joined_at,
    push_enabled: m.push_enabled,
    display_name: m.profiles?.display_name ?? '알 수 없음',
    avatar_color: m.profiles?.avatar_color ?? '#999999',
  }));
  return {
    id: note.id,
    title: note.title,
    owner_id: note.owner_id,
    memo: note.memo,
    memo_updated_at: note.memo_updated_at,
    memo_updated_by: note.memo_updated_by,
    memo_updated_by_name: members.find((m) => m.user_id === note.memo_updated_by)?.display_name ?? null,
    members,
  };
}

// ── 항목 (NOTE-05·06·07)
export type NoteItem = {
  id: string;
  title: string;
  url: string | null;
  platform: string | null;
  category_name: string | null;
  source_item_id: string | null;
  added_by: string;
  created_at: string;
  like_user_ids: string[];
  comment_count: number;
  /** 공유 노트 스크린샷 (순서대로, 최대 10장) */
  shots: NoteShot[];
};

export async function listNoteItems(client: Client, noteId: string): Promise<NoteItem[]> {
  const rows = check(
    await client
      .from('note_items')
      .select('id, title, url, platform, category_name, source_item_id, added_by, created_at, note_item_likes(user_id), note_comments(count), note_item_shots(id, storage_path, sort_order)')
      .eq('note_id', noteId)
      .order('created_at', { ascending: false })
      .order('id'),
  );
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    url: r.url,
    platform: r.platform,
    category_name: r.category_name,
    source_item_id: r.source_item_id,
    added_by: r.added_by,
    created_at: r.created_at,
    like_user_ids: (r.note_item_likes ?? []).map((l) => l.user_id),
    comment_count: (r.note_comments as unknown as { count: number }[] | null)?.[0]?.count ?? 0,
    shots: sortNoteShots(r.note_item_shots ?? []),
  }));
}

/** (3) 노트 안 "직접 추가": 제목 필수, 링크·스크린샷(최대 10장) 선택. 스크린샷은 항목을 담은 뒤 붙인다 */
export async function addDirectItem(
  client: Client,
  userId: string,
  noteId: string,
  item: { title: string; url: string | null; platform: string | null; files?: readonly Blob[] },
): Promise<AttachResult> {
  const row = check(
    await client.from('note_items').insert({ note_id: noteId, added_by: userId, title: item.title, url: item.url, platform: item.platform }).select('id').single(),
  );
  return item.files?.length ? uploadNoteShots(client, noteId, row.id, item.files) : { added: 0, failed: 0 };
}

/**
 * (2) 보관함 아이템을 노트에 담기 — 복사본(제목·카테고리·링크·플랫폼 + source_item_id). 메모는 복사하지 않는다.
 * 스크린샷은 서버에 올라간 장(최대 10장)을 노트 버킷으로 복사한다(2026-12-03 결정, RULE-06 변경). 기기에서 아직 올리는 중인 장은 빠진다.
 * 같은 원본을 같은 노트에 두 번 담으면 duplicate_item ("이미 담긴 항목이에요")
 */
export async function addFromItem(
  client: Client,
  userId: string,
  noteId: string,
  src: { id: string; title: string; url: string | null; platform: string | null; category_name: string | null },
): Promise<AttachResult> {
  const row = check(
    await client.from('note_items').insert({
      note_id: noteId,
      added_by: userId,
      source_item_id: src.id,
      title: src.title,
      url: src.url,
      platform: src.platform,
      category_name: src.category_name,
    }).select('id').single(),
  );
  return copyItemShotsToNote(client, noteId, row.id, src.id);
}

export async function removeNoteItem(client: Client, noteItemId: string, noteId?: string): Promise<void> {
  // 스크린샷 파일 먼저 (실패해도 항목 빼기는 진행 — 남은 파일은 노트 멤버만 볼 수 있는 비공개 경로)
  if (noteId) await removeNoteItemFiles(client, noteId, noteItemId).catch(() => undefined);
  const rows = check(await client.from('note_items').delete().eq('id', noteItemId).select('id'));
  if (!rows.length) throw new NoteActionError('not_allowed');
}

/** NOTE-06 좋아요: 멤버당 1회 토글 */
export async function setLike(client: Client, userId: string, noteItemId: string, liked: boolean): Promise<void> {
  if (liked) {
    const res = await client.from('note_item_likes').insert({ note_item_id: noteItemId, user_id: userId });
    if (res.error && res.error.code !== '23505') throw new NoteActionError(noteErrorOf(res.error)); // 이미 좋아요(다른 기기) → 그대로
  } else {
    done(await client.from('note_item_likes').delete().eq('note_item_id', noteItemId).eq('user_id', userId));
  }
}

// ── 댓글 (NOTE-06)
export type NoteComment = { id: string; body: string; created_at: string; user_id: string; display_name: string; avatar_color: string };

export async function listComments(client: Client, noteItemId: string): Promise<NoteComment[]> {
  const rows = check(
    await client
      .from('note_comments')
      .select('id, body, created_at, user_id, profiles(display_name, avatar_color)')
      .eq('note_item_id', noteItemId)
      .order('created_at')
      .order('id'),
  );
  return rows.map((c) => ({
    id: c.id,
    body: c.body,
    created_at: c.created_at,
    user_id: c.user_id,
    display_name: c.profiles?.display_name ?? '알 수 없음',
    avatar_color: c.profiles?.avatar_color ?? '#999999',
  }));
}

export async function addComment(client: Client, userId: string, noteItemId: string, body: string) {
  done(await client.from('note_comments').insert({ note_item_id: noteItemId, user_id: userId, body }));
}

export async function deleteComment(client: Client, commentId: string): Promise<void> {
  const rows = check(await client.from('note_comments').delete().eq('id', commentId).select('id'));
  if (!rows.length) throw new NoteActionError('not_allowed'); // 남의 댓글(소유자 아님)
}

// ── 활동 (NOTE-08)
export type NoteActivity = Activity & { id: string; created_at: string; actor_id: string };

export async function listActivities(client: Client, noteId: string, limit: number): Promise<NoteActivity[]> {
  const rows = check(
    await client
      .from('note_activities')
      .select('id, type, payload, created_at, actor_id, profiles(display_name)')
      .eq('note_id', noteId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit),
  );
  return rows.map((a) => ({
    id: a.id,
    type: a.type as Activity['type'],
    payload: a.payload as Activity['payload'],
    created_at: a.created_at,
    actor_id: a.actor_id,
    actor_name: a.profiles?.display_name ?? null,
  }));
}

// ── 메모 (NOTE-04)
export type MemoSaveResult = { memo: string; savedAt: string; savedByName: string | null; conflict: boolean; previousByName: string | null };

export async function saveMemo(client: Client, noteId: string, memo: string, baseUpdatedAt: string | null): Promise<MemoSaveResult> {
  // base_updated_at은 null 허용(처음 저장) — 생성된 타입이 string이라 캐스트
  const rows = check(await client.rpc('update_note_memo', { note_id: noteId, memo, base_updated_at: baseUpdatedAt as string }));
  const r = rows[0];
  return { memo: r.saved_memo, savedAt: r.saved_at, savedByName: r.saved_by_name, conflict: r.conflict, previousByName: r.previous_by_name };
}

// ── 멤버·초대 (NOTE-02·11)
export async function createInvite(client: Client, noteId: string): Promise<{ token: string; expiresAt: string }> {
  const rows = check(await client.rpc('create_invite', { note_id: noteId }));
  return { token: rows[0].token, expiresAt: rows[0].expires_at };
}

export type InviteInfo = {
  status: 'ok' | 'member' | 'expired' | 'revoked' | 'full' | 'not_found';
  noteId: string | null;
  noteTitle: string | null;
  ownerName: string | null;
  memberCount: number | null;
};

export async function getInviteInfo(client: Client, token: string): Promise<InviteInfo> {
  const r = check(await client.rpc('invite_info', { token }))[0];
  if (!r) throw new NoteActionError('failed');
  return { status: r.status as InviteInfo['status'], noteId: r.note_id, noteTitle: r.note_title, ownerName: r.owner_name, memberCount: r.member_count };
}

export async function acceptInvite(client: Client, token: string): Promise<string> {
  return check(await client.rpc('accept_invite', { token }));
}

export async function leaveNote(client: Client, userId: string, noteId: string): Promise<void> {
  const rows = check(await client.from('note_members').delete().eq('note_id', noteId).eq('user_id', userId).select('user_id'));
  if (!rows.length) throw new NoteActionError('not_allowed'); // 소유자는 소유권 이전 전에 나갈 수 없다
}

export async function removeMember(client: Client, noteId: string, memberId: string): Promise<void> {
  const rows = check(await client.from('note_members').delete().eq('note_id', noteId).eq('user_id', memberId).select('user_id'));
  if (!rows.length) throw new NoteActionError('not_allowed');
}

export async function transferOwnership(client: Client, noteId: string, newOwnerId: string): Promise<void> {
  done(await client.rpc('transfer_ownership', { note_id: noteId, new_owner_id: newOwnerId }));
}

/** NOTE-10 노트별 알림 끄기 (발송은 M8) */
export async function setNotePush(client: Client, userId: string, noteId: string, enabled: boolean): Promise<void> {
  const rows = check(await client.from('note_members').update({ push_enabled: enabled }).eq('note_id', noteId).eq('user_id', userId).select('user_id'));
  if (!rows.length) throw new NoteActionError('not_allowed');
}

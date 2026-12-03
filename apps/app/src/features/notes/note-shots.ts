/**
 * 공유 노트 스크린샷 (2026-12-03 결정 — PRD 15장 이슈 4 허용, RULE-06·NOTE-05 변경).
 * 노트 전용 비공개 버킷 note-shots/{note_id}/{note_item_id}/{shot_id}.jpg. 노트 멤버만 보고(RLS), 항목을 담은 본인만 올린다.
 * - 보관함에서 담기: 내 shots 버킷의 파일을 서버에서 복사(storage copy) — 기기에서 다시 올리지 않는다
 * - 직접 추가: 고른 이미지를 기기에서 줄여(SHOT-03 긴 변 1600px·JPEG 80%) 올린다
 * Storage 파일은 SQL로 지울 수 없어 항목 빼기·노트 삭제 전에 앱이 먼저 지운다(ITEM-07과 같은 방식). 계정 삭제는 delete_account.
 * 클라이언트를 주입받는다(실제 로컬 Supabase로 통합 테스트).
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import { prepareShot } from '@/features/shots/image-prepare';
import { SHOT_MAX } from '@/features/shots/shot-limits';
import { SHOTS_BUCKET } from '@/features/shots/shot-path';
import { SIGNED_URL_SECONDS } from '@/features/shots/shot-sign';
import type { Database } from '@/lib/supabase/database.types';
import { randomUUID } from 'expo-crypto';

type Client = SupabaseClient<Database>;

export const NOTE_SHOTS_BUCKET = 'note-shots';

export type NoteShot = { id: string; storage_path: string; sort_order: number };

export function noteShotPath(noteId: string, noteItemId: string, shotId: string): string {
  return `${noteId}/${noteItemId}/${shotId}.jpg`;
}

/** 장 순서: sort_order → 경로(같은 순서면 고정) */
export function sortNoteShots<T extends Pick<NoteShot, 'sort_order' | 'storage_path'>>(shots: readonly T[]): T[] {
  return [...shots].sort((a, b) => a.sort_order - b.sort_order || a.storage_path.localeCompare(b.storage_path));
}

/** 붙인 결과: 몇 장 붙었고 몇 장 실패했는지 (항목 자체는 이미 담겼다) */
export type AttachResult = { added: number; failed: number };

async function insertRow(client: Client, noteId: string, noteItemId: string, shotId: string, sortOrder: number) {
  const { error } = await client
    .from('note_item_shots')
    .insert({ id: shotId, note_id: noteId, note_item_id: noteItemId, storage_path: noteShotPath(noteId, noteItemId, shotId), sort_order: sortOrder });
  return !error;
}

/** NOTE-05 (2) 보관함에서 담기: 내 아이템의 올라간 스크린샷(최대 10장)을 노트 버킷으로 복사 */
export async function copyItemShotsToNote(client: Client, noteId: string, noteItemId: string, sourceItemId: string): Promise<AttachResult> {
  const { data, error } = await client
    .from('item_shots')
    .select('storage_path, sort_order')
    .eq('item_id', sourceItemId)
    .order('sort_order')
    .order('created_at')
    .limit(SHOT_MAX);
  if (error) return { added: 0, failed: 1 };
  let added = 0;
  let failed = 0;
  for (const [i, src] of (data ?? []).entries()) {
    const shotId = randomUUID();
    const copied = await client.storage
      .from(SHOTS_BUCKET)
      .copy(src.storage_path, noteShotPath(noteId, noteItemId, shotId), { destinationBucket: NOTE_SHOTS_BUCKET });
    if (!copied.error && (await insertRow(client, noteId, noteItemId, shotId, i))) added++;
    else failed++;
  }
  return { added, failed };
}

/** NOTE-05 (3) 직접 추가: 고른 이미지를 줄여서 올린다 (최대 10장) */
export async function uploadNoteShots(
  client: Client,
  noteId: string,
  noteItemId: string,
  files: readonly Blob[],
  prepare: (file: Blob) => Promise<Blob> = prepareShot,
): Promise<AttachResult> {
  let added = 0;
  let failed = 0;
  for (const [i, file] of files.slice(0, SHOT_MAX).entries()) {
    try {
      const shotId = randomUUID();
      const jpeg = await prepare(file);
      const up = await client.storage.from(NOTE_SHOTS_BUCKET).upload(noteShotPath(noteId, noteItemId, shotId), jpeg, { contentType: 'image/jpeg', upsert: false });
      if (!up.error && (await insertRow(client, noteId, noteItemId, shotId, i))) added++;
      else failed++;
    } catch {
      failed++;
    }
  }
  return { added, failed };
}

/** 폴더 아래 파일 경로 (한 단계) */
async function listFolder(client: Client, folder: string): Promise<{ files: string[]; folders: string[] }> {
  const { data, error } = await client.storage.from(NOTE_SHOTS_BUCKET).list(folder, { limit: 1000 });
  if (error) throw error;
  const files: string[] = [];
  const folders: string[] = [];
  for (const e of data ?? []) {
    // 폴더는 id가 없다
    if (e.id) files.push(`${folder}/${e.name}`);
    else folders.push(`${folder}/${e.name}`);
  }
  return { files, folders };
}

async function removePaths(client: Client, paths: readonly string[]) {
  for (let i = 0; i < paths.length; i += 1000) {
    const { error } = await client.storage.from(NOTE_SHOTS_BUCKET).remove(paths.slice(i, i + 1000));
    if (error) throw error;
  }
}

/** NOTE-07 항목 빼기 전에: 그 항목의 노트 스크린샷 파일 삭제 (행은 항목과 함께 연쇄 삭제) */
export async function removeNoteItemFiles(client: Client, noteId: string, noteItemId: string): Promise<void> {
  await removePaths(client, (await listFolder(client, `${noteId}/${noteItemId}`)).files);
}

/** 노트 삭제 전에: 노트의 모든 스크린샷 파일 삭제 */
export async function removeNoteFiles(client: Client, noteId: string): Promise<void> {
  const { folders } = await listFolder(client, noteId);
  const files: string[] = [];
  for (const f of folders) files.push(...(await listFolder(client, f)).files);
  await removePaths(client, files);
}

/** 서명 URL(1시간, SHOT-03과 같음) — 경로 → URL */
export async function signNoteShotUrls(client: Client, paths: readonly string[]): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data, error } = await client.storage.from(NOTE_SHOTS_BUCKET).createSignedUrls([...paths], SIGNED_URL_SECONDS);
  if (error) throw error;
  const out: Record<string, string> = {};
  for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}

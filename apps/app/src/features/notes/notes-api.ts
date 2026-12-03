/**
 * M7 공유 노트 화면 훅 (React Query). 요청 자체는 notes-request.ts(클라이언트 주입·통합 테스트).
 * 쓰기는 useNoteAction으로 감싸 실행 중 표시·오류 문구·관련 목록 다시 읽기를 한곳에서 한다.
 */
import { keepPreviousData, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { supabase } from '@/lib/supabase/client';

import { ACTIVITY_LIMIT, type NoteError } from './note-rules';
import { signNoteShotUrls } from './note-shots';
import { getNote, listActivities, listComments, listMyNotes, listNoteItems, NoteActionError } from './notes-request';

export const noteKeys = {
  list: (userId: string | undefined) => ['notes', userId] as const,
  note: (noteId: string | undefined) => ['note', noteId] as const,
  items: (noteId: string | undefined) => ['note-items', noteId] as const,
  activities: (noteId: string | undefined) => ['note-activities', noteId] as const,
  comments: (noteItemId: string | undefined) => ['note-comments', noteItemId] as const,
};

export function useMyNotes(userId: string | undefined) {
  return useQuery({ queryKey: noteKeys.list(userId), enabled: !!userId, queryFn: () => listMyNotes(supabase) });
}

export function useNote(noteId: string | undefined) {
  return useQuery({ queryKey: noteKeys.note(noteId), enabled: !!noteId, queryFn: () => getNote(supabase, noteId!) });
}

export function useNoteItems(noteId: string | undefined) {
  return useQuery({ queryKey: noteKeys.items(noteId), enabled: !!noteId, queryFn: () => listNoteItems(supabase, noteId!) });
}

export function useNoteActivities(noteId: string | undefined) {
  return useQuery({ queryKey: noteKeys.activities(noteId), enabled: !!noteId, queryFn: () => listActivities(supabase, noteId!, ACTIVITY_LIMIT) });
}

export function useComments(noteItemId: string | undefined) {
  return useQuery({ queryKey: noteKeys.comments(noteItemId), enabled: !!noteItemId, queryFn: () => listComments(supabase, noteItemId!) });
}

/** 노트 스크린샷 서명 URL (경로 → URL). 1시간짜리라 50분 동안 다시 받지 않는다 */
export function useNoteShotUris(paths: readonly string[]): Record<string, string> {
  const key = [...paths].sort();
  const q = useQuery({
    queryKey: ['note-shot-urls', ...key],
    enabled: key.length > 0,
    staleTime: 50 * 60_000,
    // 항목이 늘어 경로 목록이 바뀌어도, 새로 받는 동안 이미 받은 URL로 계속 보여 준다(썸네일 깜빡임 방지)
    placeholderData: keepPreviousData,
    queryFn: () => signNoteShotUrls(supabase, key),
  });
  return q.data ?? EMPTY_URIS;
}
const EMPTY_URIS: Record<string, string> = {};

/** 노트 하나와 관련된 화면 목록을 모두 다시 읽는다 (내 노트 목록 카드 포함) */
export function refreshNote(qc: QueryClient, noteId: string, userId: string | undefined) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: noteKeys.note(noteId) }),
    qc.invalidateQueries({ queryKey: noteKeys.items(noteId) }),
    qc.invalidateQueries({ queryKey: noteKeys.activities(noteId) }),
    qc.invalidateQueries({ queryKey: ['note-comments'] }),
    qc.invalidateQueries({ queryKey: noteKeys.list(userId) }),
  ]);
}

export type ActionResult<T> = { ok: true; value: T } | { ok: false };

/**
 * 쓰기 실행: 연타 방지(ref), 실패 이유(NoteError), 끝나면 노트 화면 다시 읽기.
 * 결과는 { ok } — 돌려받는 값이 없는(void) 쓰기도 성공·실패를 구분한다
 */
export function useNoteAction(noteId: string | undefined, userId: string | undefined) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<NoteError | null>(null);
  const running = useRef(false);

  async function run<T>(task: () => Promise<T>): Promise<ActionResult<T>> {
    if (running.current) return { ok: false };
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      return { ok: true, value: await task() };
    } catch (e) {
      setError(e instanceof NoteActionError ? e.reason : 'failed');
      return { ok: false };
    } finally {
      if (noteId) await refreshNote(qc, noteId, userId);
      else await qc.invalidateQueries({ queryKey: noteKeys.list(userId) });
      running.current = false;
      setBusy(false);
    }
  }

  return { run, busy, error, setError };
}

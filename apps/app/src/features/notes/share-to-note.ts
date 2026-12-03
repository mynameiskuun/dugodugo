/**
 * NOTE-05 (1) 공유 시트로 저장하면서 노트를 고른 경우: 원본이 서버에 올라가기를 기다렸다가 복사본으로 담는다.
 * 의존성 주입판(addSharedToNoteWith)을 테스트하고, 앱은 실제 대기열·클라이언트로 부른다(addSharedToNote).
 */
import { useOfflineQueue } from '@/lib/offline-queue/sync';
import { supabase } from '@/lib/supabase/client';

import type { NoteError } from './note-rules';
import { addFromItem, NoteActionError } from './notes-request';
import { waitShotsUploaded, waitUploaded } from './wait-uploaded';

type Source = { id: string; title: string; url: string | null; platform: string | null; category_name: string | null };

export type ShareToNoteDeps = {
  waitUploaded: (itemId: string) => Promise<boolean>;
  add: (noteId: string, src: Source) => Promise<void>;
};

/** 담았으면 null, 아니면 이유 (업로드가 안 끝났으면 not_uploaded) */
export async function addSharedToNoteWith(deps: ShareToNoteDeps, noteId: string, src: Source): Promise<NoteError | null> {
  if (!(await deps.waitUploaded(src.id))) return 'not_uploaded';
  try {
    await deps.add(noteId, src);
    return null;
  } catch (e) {
    return e instanceof NoteActionError ? e.reason : 'failed';
  }
}

export const UPLOAD_WAIT_MS = 10_000;

export function addSharedToNote(userId: string, noteId: string, src: Source) {
  return addSharedToNoteWith(
    {
      waitUploaded: (itemId) => waitUploaded(useOfflineQueue, itemId, UPLOAD_WAIT_MS),
      add: async (id, s) => {
        await waitShotsUploaded(useOfflineQueue, s.id, UPLOAD_WAIT_MS);
        await addFromItem(supabase, userId, id, s);
      },
    },
    noteId,
    src,
  );
}

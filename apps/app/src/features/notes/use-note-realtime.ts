import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { supabase } from '@/lib/supabase/client';

import { noteKeys } from './notes-api';
import { subscribeNote } from './notes-realtime';

/** NOTE-06 노트 상세를 보는 동안 실시간 변경을 받아 해당 목록만 다시 읽는다 */
export function useNoteRealtime(noteId: string | undefined, userId: string | undefined) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!noteId || !userId) return;
    return subscribeNote(supabase, noteId, (changes) => {
      if (changes.has('activity') || changes.has('items')) {
        void qc.invalidateQueries({ queryKey: noteKeys.items(noteId) });
        void qc.invalidateQueries({ queryKey: noteKeys.activities(noteId) });
        void qc.invalidateQueries({ queryKey: noteKeys.list(userId) });
      }
      if (changes.has('items') || changes.has('activity')) void qc.invalidateQueries({ queryKey: ['note-comments'] });
      if (changes.has('note') || changes.has('activity')) void qc.invalidateQueries({ queryKey: noteKeys.note(noteId) });
    });
  }, [noteId, userId, qc]);
}

/**
 * NOTE-06 "실시간 반영 (Realtime 구독, 2초 이내)" — 노트 상세를 보는 동안 다른 멤버의 변경을 받는다.
 * Supabase Realtime(postgres_changes)은 Postgres 변경 로그를 웹소켓으로 흘려 주고, 구독자가 RLS로 볼 수 있는 행만 보낸다
 * (발행 대상은 20261205000000_m7_notes.sql 4장).
 *
 * 무엇을 듣나 (모두 이 노트로 걸러지고 RLS가 적용되는 INSERT·UPDATE만):
 * - note_activities INSERT — 항목 추가·빼기·좋아요·댓글·메모·참여·나가기는 모두 활동을 남긴다
 * - notes UPDATE — 메모·이름
 * - note_items UPDATE — 좋아요(취소 포함)·댓글(삭제 포함)이 바뀌면 DB 트리거가 그 항목을 건드린다(note_items_touch)
 * 좋아요·댓글 표를 직접 듣지 않는 이유: note_id가 없어 노트별로 거를 수 없고, DELETE 이벤트는 RLS 없이 모든 구독자에게 간다
 * 변경이 몰려 오면 한 번으로 묶어(150ms) 알린다.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '@/lib/supabase/database.types';

export type NoteChange = 'activity' | 'note' | 'items';

export function subscribeNote(
  client: SupabaseClient<Database>,
  noteId: string,
  onChange: (changes: ReadonlySet<NoteChange>) => void,
  opts: { batchMs?: number; onStatus?: (status: string) => void; onReady?: () => void } = {},
): () => void {
  const pending = new Set<NoteChange>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const push = (c: NoteChange) => {
    pending.add(c);
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      const batch = new Set(pending);
      pending.clear();
      onChange(batch);
    }, opts.batchMs ?? 150);
  };

  const channel = client
    .channel(`note:${noteId}:${Math.random().toString(36).slice(2)}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'note_activities', filter: `note_id=eq.${noteId}` }, () => push('activity'))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notes', filter: `id=eq.${noteId}` }, () => push('note'))
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'note_items', filter: `note_id=eq.${noteId}` }, () => push('items'))
    // 채널 SUBSCRIBED 뒤에 DB 변경 구독이 따로 준비된다 — 이 신호 전의 변경은 오지 않는다
    .on('system', {}, (p: { extension?: string; status?: string }) => {
      if (p.extension === 'postgres_changes' && p.status === 'ok') opts.onReady?.();
    })
    .subscribe((status) => opts.onStatus?.(status));

  return () => {
    if (timer) clearTimeout(timer);
    void client.removeChannel(channel);
  };
}

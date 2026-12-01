import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

import { supabase } from '@/lib/supabase/client';
import { removePushSubscription } from '@/lib/web-push';

type SessionState = { session: Session | null; ready: boolean };

/** 현재 로그인 세션. 앱 루트에서 startSessionListener()를 한 번 호출한다. */
export const useSession = create<SessionState>(() => ({ session: null, ready: false }));

export function startSessionListener(): () => void {
  supabase.auth.getSession().then(({ data }) => {
    useSession.setState({ session: data.session, ready: true });
  });
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    useSession.setState({ session, ready: true });
  });
  return () => data.subscription.unsubscribe();
}

export async function signOut(): Promise<void> {
  // M8: 이 브라우저의 푸시 구독을 먼저 지운다 (로그인 상태여야 RLS로 지울 수 있다). 실패해도 로그아웃은 한다
  const userId = useSession.getState().session?.user.id;
  if (userId) await removePushSubscription(supabase, userId);
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

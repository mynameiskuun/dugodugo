import type { Session } from '@supabase/supabase-js';
import { create } from 'zustand';

import { supabase } from '@/lib/supabase/client';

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
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}

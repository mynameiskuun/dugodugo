/**
 * M8 알림 화면 훅 (React Query). 요청 자체는 reminders-request.ts.
 * 알림 탭·탭 배지·홈 "다가오는 알림"·상세가 같은 목록(useReminders)을 나눠 쓴다.
 */
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { supabase } from '@/lib/supabase/client';
import { getPushState, syncPushSubscription } from '@/lib/web-push';
import type { PushState } from '@/lib/web-push-rules';

import { listDeliveries, listReminders } from './reminders-request';

export const reminderKeys = {
  list: (userId: string | undefined) => ['reminders', userId] as const,
  deliveries: (userId: string | undefined) => ['reminder-deliveries', userId] as const,
};

export function useReminders(userId: string | undefined) {
  return useQuery({ queryKey: reminderKeys.list(userId), enabled: !!userId, queryFn: () => listReminders(supabase) });
}

export function useDeliveries(userId: string | undefined) {
  return useQuery({ queryKey: reminderKeys.deliveries(userId), enabled: !!userId, queryFn: () => listDeliveries(supabase) });
}

export function useItemReminder(userId: string | undefined, itemId: string | undefined) {
  const q = useReminders(userId);
  return { reminder: q.data?.find((r) => r.item_id === itemId) ?? null, isLoading: q.isLoading };
}

export function refreshReminders(qc: QueryClient, userId: string | undefined) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: reminderKeys.list(userId) }),
    qc.invalidateQueries({ queryKey: reminderKeys.deliveries(userId) }),
  ]);
}

/** 웹 푸시 권한 상태. 앱으로 돌아올 때마다 다시 읽는다 (브라우저 설정에서 바꾸고 돌아온 경우) */
export function usePushState(): [PushState, (s: PushState) => void] {
  const [state, setState] = useState<PushState>(() => getPushState());
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setState(getPushState());
    });
    return () => sub.remove();
  }, []);
  return [state, setState];
}

/** 로그인한 동안 한 번: 이미 허용한 브라우저면 구독을 서버와 맞춘다 */
export function usePushSync(userId: string | undefined) {
  useEffect(() => {
    if (userId) void syncPushSubscription(supabase, userId);
  }, [userId]);
}

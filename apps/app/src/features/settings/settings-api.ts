/**
 * M9-1 마이페이지 설정 화면 훅 (React Query). 요청 자체는 settings-request.ts.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { supabase } from '@/lib/supabase/client';
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';

import { reminderKeys } from '../reminders/reminders-api';
import { getNotifySettings, setNotifySetting, setTimezone, SettingsActionError } from './settings-request';
import { DEFAULT_NOTIFY, deviceTimeZone, shouldAskTimezone, timezoneDismissKey, type NotifyKey, type SettingsError } from './settings-rules';

const notifyKey = (userId: string | undefined) => ['notify-settings', userId] as const;

export function useNotifySettings(userId: string | undefined) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: notifyKey(userId), enabled: !!userId, queryFn: () => getNotifySettings(supabase, userId!) });
  const [error, setError] = useState<SettingsError | null>(null);

  /** 낙관적으로 바로 바꾸고, 실패하면 되돌린다 */
  async function toggle(key: NotifyKey, on: boolean) {
    if (!userId) return;
    const prev = q.data ?? DEFAULT_NOTIFY;
    setError(null);
    qc.setQueryData(notifyKey(userId), { ...prev, [key]: on });
    try {
      await setNotifySetting(supabase, userId, key, on);
    } catch (e) {
      qc.setQueryData(notifyKey(userId), prev);
      setError(e instanceof SettingsActionError ? e.reason : 'failed');
    }
  }

  return { settings: q.data ?? DEFAULT_NOTIFY, isLoading: q.isLoading, toggle, error };
}

/** PRD 12장 시간대: 기기와 다르면 묻고, 바꾸면 프로필·예정 알림을 다시 읽는다 */
export function useTimezonePrompt(userId: string | undefined, profileTz: string | undefined) {
  const qc = useQueryClient();
  const deviceTz = deviceTimeZone();
  const [dismissedFor, setDismissedFor] = useState(() => (userId ? kvGetSync(timezoneDismissKey(userId)) : null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const ask = shouldAskTimezone({ profileTz, deviceTz, dismissedFor: userId ? (dismissedFor ?? kvGetSync(timezoneDismissKey(userId))) : null });

  async function apply(tz: string) {
    if (!userId || busy) return false;
    setBusy(true);
    setError(null);
    try {
      await setTimezone(supabase, userId, tz);
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['profile', userId] }),
        qc.invalidateQueries({ queryKey: reminderKeys.list(userId) }),
      ]);
      return true;
    } catch (e) {
      setError(e instanceof SettingsActionError ? e.reason : 'failed');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function dismiss() {
    if (!userId || !deviceTz) return;
    kvSetSync(timezoneDismissKey(userId), deviceTz);
    setDismissedFor(deviceTz);
  }

  return { ask, deviceTz, apply, dismiss, busy, error };
}

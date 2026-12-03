import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { Chip } from '@/features/items/components/chip';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase/client';
import { enablePush } from '@/lib/web-push';

import {
  draftFrom,
  EVERY_OPTIONS,
  formatFireAt,
  inputFromDraft,
  LEAD_OPTIONS,
  REMINDER_ERROR,
  reminderSummary,
  todayIn,
  type ReminderDraft,
  type ReminderError,
} from '../reminder-rules';
import { refreshReminders, useItemReminder, usePushState } from '../reminders-api';
import { deleteReminder, ReminderActionError, setReminder } from '../reminders-request';
import { saveWithPermission } from '../save-flow';
import { DateField } from './date-field';
import { PushNotice } from './push-notice';

type Props = { userId: string; itemId: string; timeZone: string | undefined; uploading: boolean };

/**
 * S-REM 알림 설정 (상세 안 인라인). REM-01 날짜 기준(날짜 + 당일·1일 전·3일 전·1주 전) / 반복(매주·2주마다·매달),
 * REM-02 지난 시각 거부, REM-07 변경·끄기, REM-09 권한 거부 안내(알림은 저장)
 */
export function ReminderSection({ userId, itemId, timeZone, uploading }: Props) {
  const theme = useTheme();
  const qc = useQueryClient();
  const { reminder, isLoading } = useItemReminder(userId, itemId);
  const [pushState, setPushState] = usePushState();
  const [draft, setDraft] = useState<ReminderDraft | null>(null);
  const [error, setError] = useState<ReminderError | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const today = todayIn(timeZone);

  async function run(task: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      setError(e instanceof ReminderActionError ? e.reason : 'failed');
    } finally {
      await refreshReminders(qc, userId);
      running.current = false;
      setBusy(false);
    }
  }

  async function save() {
    if (!draft) return;
    if (uploading) return setError('not_uploaded');
    const checked = inputFromDraft(draft, today);
    if (!checked.ok) return setError(checked.reason);
    await run(async () => {
      // SET-04: 권한은 사용자가 알림을 저장할 때 묻는다. 거부·실패해도 알림은 저장한다 (REM-09)
      await saveWithPermission({
        pushState,
        askPermission: async () => {
          const next = await enablePush(supabase, userId);
          setPushState(next);
          return next;
        },
        save: () => setReminder(supabase, itemId, checked.input),
      });
      setDraft(null);
    });
  }

  const box = [styles.box, { backgroundColor: theme.backgroundElement }];

  if (draft) {
    // 편집 중에는 칩·날짜 입력(회색 배경)이 보이게 상자를 테두리로만 그린다
    return (
      <View style={[styles.box, styles.editing, { borderColor: theme.backgroundSelected }]}>
        <ThemedText type="smallBold">알림 설정</ThemedText>
        <View style={styles.chips}>
          <Chip label="날짜 기준" selected={draft.type === 'date'} onPress={() => setDraft({ ...draft, type: 'date' })} />
          <Chip label="반복" selected={draft.type === 'repeat'} onPress={() => setDraft({ ...draft, type: 'repeat' })} />
        </View>
        {draft.type === 'date' ? (
          <>
            <DateField value={draft.date} min={today} onChange={(date) => setDraft({ ...draft, date })} accessibilityLabel="알림 날짜" />
            <View style={styles.chips} accessibilityLabel="알림 시점">
              {LEAD_OPTIONS.map((o) => (
                <Chip key={o.days} label={o.label} selected={draft.lead === o.days} onPress={() => setDraft({ ...draft, lead: o.days })} />
              ))}
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              그날 오전 9시에 알려 드려요
            </ThemedText>
          </>
        ) : (
          <>
            <View style={styles.chips} accessibilityLabel="반복 주기">
              {EVERY_OPTIONS.map((o) => (
                <Chip key={o.days} label={o.label} selected={draft.every === o.days} onPress={() => setDraft({ ...draft, every: o.days })} />
              ))}
            </View>
            <ThemedText type="small" themeColor="textSecondary">
              오늘부터 주기마다 오전 9시에 알려 드려요
            </ThemedText>
          </>
        )}
        {error ? (
          <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
            {REMINDER_ERROR[error]}
          </ThemedText>
        ) : null}
        <View style={styles.row}>
          <Pressable accessibilityRole="button" disabled={busy} onPress={save} style={styles.primary}>
            <ThemedText style={styles.primaryText}>{busy ? '저장 중…' : '저장'}</ThemedText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              setDraft(null);
              setError(null);
            }}
            style={styles.secondary}>
            <ThemedText type="link">취소</ThemedText>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={box}>
      <ThemedText type="smallBold">알림</ThemedText>
      {isLoading ? null : reminder ? (
        <>
          <ThemedText>{reminderSummary(reminder)}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {reminder.fired ? '알림을 보냈어요' : `다음 알림 ${formatFireAt(reminder.next_fire_at, timeZone)}`}
          </ThemedText>
        </>
      ) : (
        <ThemedText type="small" themeColor="textSecondary">
          날짜에 맞춰, 또는 주기적으로 다시 꺼내 볼 수 있게 알려 드려요
        </ThemedText>
      )}
      {error ? (
        <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
          {REMINDER_ERROR[error]}
        </ThemedText>
      ) : null}
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          disabled={busy || isLoading}
          onPress={() => {
            if (uploading) return setError('not_uploaded');
            setError(null);
            setDraft(draftFrom(reminder, today));
          }}
          style={styles.secondary}>
          <ThemedText type="linkPrimary">{reminder ? '변경' : '알림 설정'}</ThemedText>
        </Pressable>
        {reminder ? (
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => run(() => deleteReminder(supabase, itemId))} style={styles.secondary}>
            <ThemedText type="link">끄기</ThemedText>
          </Pressable>
        ) : null}
      </View>
      {/* REM-09: 알림이 있는데 이 기기로 받을 수 없으면 안내. 권한은 버튼을 눌러야 묻는다 (SET-04) */}
      {reminder ? (
        <PushNotice state={pushState} busy={busy} onEnable={() => run(async () => setPushState(await enablePush(supabase, userId)))} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderRadius: 12, padding: Spacing.three, gap: Spacing.two },
  editing: { borderWidth: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  primary: { minHeight: 44, paddingHorizontal: Spacing.four, borderRadius: 12, backgroundColor: '#0B68CB', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 600 },
  secondary: { minHeight: 44, paddingHorizontal: Spacing.two, justifyContent: 'center' },
  error: { color: '#E5484D' },
});

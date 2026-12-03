import { useQueryClient } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useMyProfile } from '@/features/auth/profile-api';
import { writeCachedProfile } from '@/features/auth/profile-cache';
import { signOut, signOutAfterAccountDeletion, useSession } from '@/features/auth/session';
import { useCategories, useItems } from '@/features/items/items-api';
import { PushNotice } from '@/features/reminders/components/push-notice';
import { UpcomingStrip } from '@/features/reminders/components/upcoming-strip';
import { homeUpcoming } from '@/features/reminders/reminder-rules';
import { usePushState, useReminders } from '@/features/reminders/reminders-api';
import { useNotifySettings, useTimezonePrompt } from '@/features/settings/settings-api';
import { WelcomeGuide } from '@/features/onboarding/components/welcome-guide';
import { DELETE_ACCOUNT_TEXT, notifyToggles, SETTINGS_ERROR, timezoneLabel, type SettingsError } from '@/features/settings/settings-rules';
import { deleteAccount, SettingsActionError } from '@/features/settings/settings-request';
import { useTheme } from '@/hooks/use-theme';
import { supabase } from '@/lib/supabase/client';
import { enablePush, removePushSubscription } from '@/lib/web-push';

/**
 * S-SET 마이페이지 (PRD 6.2 "설정 — 카테고리 관리, 알림, 내보내기, 계정 삭제").
 * 프로필 · 다가오는 알림(RESURF-03, 2026-12-02 홈에서 옮김) · 카테고리 관리(CAT-02) · 알림(SET-02 종류별 켜기·끄기, 이 기기 푸시 권한) · 시간대(PRD 12장) · 로그아웃 · 계정 삭제(AUTH-04).
 * 내보내기(SET-01)는 하지 않음(2026-12-02 결정).
 */
export default function MyPageScreen() {
  const theme = useTheme();
  const qc = useQueryClient();
  const userId = useSession((s) => s.session?.user.id);
  const { data: profile } = useMyProfile(userId);
  const { data: categories = [] } = useCategories(userId);
  const notify = useNotifySettings(userId);
  const timezone = useTimezonePrompt(userId, profile?.timezone);
  const [pushState, setPushState] = usePushState();
  const { items } = useItems(userId);
  const reminders = useReminders(userId);
  const [now] = useState(() => new Date());
  const upcoming = useMemo(() => homeUpcoming(reminders.data ?? [], now), [reminders.data, now]);
  const titleOf = useMemo(() => new Map(items.map((i) => [i.id, i.title])), [items]);
  const [enabling, setEnabling] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<SettingsError | null>(null);
  // Link asChild의 자식에는 스타일 배열을 줄 수 없다(expo-router 오류) → 하나로 편다
  const rowStyle = StyleSheet.flatten([styles.row, { backgroundColor: theme.backgroundElement }]);
  const toggles = notifyToggles(Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'android');

  async function enable() {
    if (!userId || enabling) return;
    setEnabling(true);
    try {
      setPushState(await enablePush(supabase, userId));
    } finally {
      setEnabling(false);
    }
  }

  async function removeAccount() {
    setConfirmDelete(false);
    if (!userId || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      // 이 브라우저의 푸시 구독부터 해지 (계정이 지워지면 구독 행은 함께 지워지지만 브라우저 구독은 남는다)
      await removePushSubscription(supabase, userId);
      await deleteAccount(supabase);
      writeCachedProfile(userId, null);
      qc.clear();
      await signOutAfterAccountDeletion(); // 로그인 상태가 바뀌면 로그인 화면으로 (auth-route)
    } catch (e) {
      const reason = e instanceof SettingsActionError ? e.reason : 'delete_failed';
      if (reason === 'unauthorized') {
        // 서버가 이 로그인을 모른다 = 이전 요청에서 이미 삭제됐거나(응답만 못 받음) 세션이 끝났다 → 이 기기에서 로그아웃
        writeCachedProfile(userId, null);
        qc.clear();
        await signOutAfterAccountDeletion();
        return;
      }
      setDeleteError(reason);
      setDeleting(false);
    }
  }

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.inner}>
        {profile && (
          <View style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
            <View style={[styles.avatar, { backgroundColor: profile.avatar_color }]}>
              <ThemedText style={styles.avatarText}>{[...profile.display_name][0]}</ThemedText>
            </View>
            <ThemedText>{profile.display_name}</ThemedText>
          </View>
        )}

        {/* RESURF-03 다가오는 알림 (14일 이내 최대 2개) — 전체는 알림 화면 */}
        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            다가오는 알림
          </ThemedText>
          {upcoming.length ? (
            <UpcomingStrip reminders={upcoming} titleOf={titleOf} timeZone={profile?.timezone} heading={false} style={styles.upcoming} />
          ) : (
            <ThemedText type="small" themeColor="textSecondary">
              2주 안에 예정된 알림이 없어요
            </ThemedText>
          )}
          <Link href="/alerts" asChild>
            <Pressable accessibilityRole="link" style={rowStyle}>
              <ThemedText style={styles.flex}>전체 알림 보기</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                ›
              </ThemedText>
            </Pressable>
          </Link>
        </View>

        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            보관함
          </ThemedText>
          <Link href="/categories" asChild>
            <Pressable accessibilityRole="link" accessibilityLabel={`카테고리 관리, ${categories.length}개`} style={rowStyle}>
              <ThemedText style={styles.flex}>카테고리 관리</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {categories.length}개 ›
              </ThemedText>
            </Pressable>
          </Link>
          {/* SET-03 사용 안내 다시 보기 */}
          <Pressable accessibilityRole="button" onPress={() => setGuideOpen(true)} style={rowStyle}>
            <ThemedText style={styles.flex}>사용 안내</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              ›
            </ThemedText>
          </Pressable>
        </View>

        {/* SET-02 알림 종류별 켜기·끄기 + 이 기기 푸시 권한(REM-09) */}
        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            알림
          </ThemedText>
          <PushNotice state={pushState} busy={enabling} onEnable={enable} />
          {toggles.map((t) => (
            <View key={t.key} style={[styles.toggleRow, { backgroundColor: theme.backgroundElement }]}>
              <View style={styles.flex}>
                <ThemedText>{t.label}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {t.hint}
                </ThemedText>
              </View>
              <Switch
                value={notify.settings[t.key]}
                disabled={notify.isLoading}
                accessibilityLabel={t.label}
                onValueChange={(on) => void notify.toggle(t.key, on)}
              />
            </View>
          ))}
          {notify.error ? (
            <ThemedText type="small" accessibilityRole="alert" style={styles.danger}>
              {SETTINGS_ERROR[notify.error]}
            </ThemedText>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary">
            꺼도 알림 화면에는 남아요. 푸시만 보내지 않아요
          </ThemedText>
        </View>

        {/* PRD 12장 시간대: 알림 시각(09:00)의 기준 */}
        {profile ? (
          <View style={styles.section}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              시간대
            </ThemedText>
            <View style={[styles.toggleRow, { backgroundColor: theme.backgroundElement }]}>
              <View style={styles.flex}>
                <ThemedText>{timezoneLabel(profile.timezone)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  알림은 이 시간대의 오전 9시에 보내요
                </ThemedText>
              </View>
            </View>
            {timezone.deviceTz && timezone.deviceTz !== profile.timezone ? (
              <Pressable
                accessibilityRole="button"
                disabled={timezone.busy}
                onPress={() => void timezone.apply(timezone.deviceTz!)}
                style={styles.linkButton}>
                <ThemedText type="linkPrimary">
                  {timezone.busy ? '바꾸는 중…' : `기기 시간대(${timezoneLabel(timezone.deviceTz)})로 바꾸기`}
                </ThemedText>
              </Pressable>
            ) : null}
            {timezone.error ? (
              <ThemedText type="small" accessibilityRole="alert" style={styles.danger}>
                {SETTINGS_ERROR[timezone.error]}
              </ThemedText>
            ) : null}
          </View>
        ) : null}

        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            계정
          </ThemedText>
          <Pressable accessibilityRole="button" onPress={() => signOut()} style={rowStyle}>
            <ThemedText>로그아웃</ThemedText>
          </Pressable>
          {/* AUTH-04 계정 삭제 */}
          <Pressable accessibilityRole="button" disabled={deleting} onPress={() => setConfirmDelete(true)} style={rowStyle}>
            <ThemedText style={styles.danger}>{deleting ? '계정 삭제 중…' : '계정 삭제'}</ThemedText>
          </Pressable>
          {deleteError ? (
            <ThemedText type="small" accessibilityRole="alert" style={styles.danger}>
              {SETTINGS_ERROR[deleteError]}
            </ThemedText>
          ) : null}
        </View>

        <View style={styles.section}>
          <ThemedText type="smallBold" themeColor="textSecondary">
            약관·정책
          </ThemedText>
          <Link href="/terms" asChild>
            <Pressable accessibilityRole="link" style={rowStyle}>
              <ThemedText style={styles.flex}>이용약관</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                ›
              </ThemedText>
            </Pressable>
          </Link>
          <Link href="/privacy" asChild>
            <Pressable accessibilityRole="link" style={rowStyle}>
              <ThemedText style={styles.flex}>개인정보처리방침</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                ›
              </ThemedText>
            </Pressable>
          </Link>
        </View>
      </ScrollView>

      <WelcomeGuide visible={guideOpen} onClose={() => setGuideOpen(false)} />
      <ConfirmDialog
        visible={confirmDelete}
        title={DELETE_ACCOUNT_TEXT.title}
        message={DELETE_ACCOUNT_TEXT.message}
        confirmLabel={DELETE_ACCOUNT_TEXT.confirm}
        destructive
        onConfirm={() => void removeAccount()}
        onCancel={() => setConfirmDelete(false)}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: { padding: Spacing.four, gap: Spacing.four, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  card: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, padding: Spacing.three, borderRadius: 12 },
  avatar: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: '#fff', fontWeight: 700 },
  section: { gap: Spacing.two },
  upcoming: { marginTop: 0, paddingHorizontal: 0 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, borderRadius: 12, paddingHorizontal: Spacing.three },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, minHeight: 56, borderRadius: 12, padding: Spacing.three },
  linkButton: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  flex: { flex: 1 },
  danger: { color: '#E5484D' },
});

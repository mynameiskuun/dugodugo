import { Link, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useMyProfile } from '@/features/auth/profile-api';
import { useSession } from '@/features/auth/session';
import { Chip } from '@/features/items/components/chip';
import { ItemCard } from '@/features/items/components/item-card';
import { PendingBanner } from '@/features/items/components/pending-banner';
import { ResurfaceStrip } from '@/features/items/components/resurface-strip';
import { useHomeFilter } from '@/features/items/filter-store';
import { inputGate, pendingIdsOf, planHomeEntry } from '@/features/items/input-gate';
import { STATUS_FILTERS, categoryChips, filterItems, pendingCount, resolveCategoryFilter } from '@/features/items/item-filters';
import { useCategories, useItems } from '@/features/items/items-api';
import { resurfaceItems, showResurface } from '@/features/items/resurface';
import { ClipBanner } from '@/features/clipboard/components/clip-banner';
import { MergeBanner } from '@/features/merge/components/merge-banner';
import { useMergeSuggestion } from '@/features/merge/use-merge-suggestion';
import { UpcomingStrip } from '@/features/reminders/components/upcoming-strip';
import { TimezoneBanner } from '@/features/settings/components/timezone-banner';
import { PushPrimer } from '@/features/onboarding/components/push-primer';
import { useWelcomeGuide, WelcomeGuide } from '@/features/onboarding/components/welcome-guide';
import { homeUpcoming } from '@/features/reminders/reminder-rules';
import { useReminders } from '@/features/reminders/reminders-api';
import { clearStashedInvite, readStashedInvite } from '@/features/notes/pending-invite';
import { readStashedShare } from '@/features/share/pending-share';
import { useShotPicker } from '@/features/shots/components/shot-picker';
import { addShotsMessage } from '@/features/shots/shot-limits';
import { createShotItem, firstShots, useShots, useShotUris } from '@/features/shots/shots-api';
import { useTheme } from '@/hooks/use-theme';
import { dismissDropped, useOfflineQueue } from '@/lib/offline-queue/sync';

/** S-HOME 보관함 — 헤더는 서비스 이름 MOA (RESURF-03 다가오는 알림, CAT-03/04 필터, ITEM-02 배지, ITEM-04 배너, SHARE-07 업로드 대기 표시) */
export default function HomeScreen() {
  const theme = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const { items, isLoading, fetched, error, refetch } = useItems(userId);
  const { data: categories = [] } = useCategories(userId);
  const timeZone = useMyProfile(userId).data?.timezone;
  const guide = useWelcomeGuide(userId); // SET-03 첫 실행 사용 안내
  const { category: savedCategory, status, setCategory, setStatus } = useHomeFilter();
  const category = resolveCategoryFilter(savedCategory, categories);

  const visible = useMemo(() => filterItems(items, { category, status }), [items, category, status]);
  const chips = useMemo(() => categoryChips(items, categories, status), [items, categories, status]);
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  const pending = pendingCount(items);
  // RESURF-01: 화면을 연 시각 기준 (21일 계산이 렌더마다 바뀌지 않게)
  const [now] = useState(() => new Date());
  const resurface = useMemo(() => (showResurface(category, status) ? resurfaceItems(items, now) : []), [items, category, status, now]);
  // RESURF-03 다가오는 알림 (14일 이내 최대 2개) — "다시 볼 때가 됐어요"와 같은 조건(필터 없음)에서만
  const reminders = useReminders(userId);
  const upcoming = useMemo(
    () => (showResurface(category, status) ? homeUpcoming(reminders.data ?? [], now) : []),
    [reminders.data, category, status, now],
  );
  const titleOf = useMemo(() => new Map(items.map((i) => [i.id, i.title])), [items]);
  const waiting = useOfflineQueue((s) => s.ops.filter((o) => o.userId === userId).length);
  const dropped = useOfflineQueue((s) => s.dropped.filter((o) => o.userId === userId).length);
  const queueReady = useOfflineQueue((s) => s.hydrated);
  // PREVIEW-05 ① 카드 썸네일 = 아이템별 첫 스크린샷
  const allShots = useShots(userId);
  const firsts = firstShots(allShots);
  const shotUris = useShotUris(firsts);
  const firstShotUri = useMemo(() => new Map(firsts.map((s) => [s.item_id, shotUris[s.id]])), [firsts, shotUris]);
  // SHOT-05 스크린샷만으로 저장 → 제목 입력(S-INPUT)
  const [shotMessage, setShotMessage] = useState<string | null>(null);
  const shotPicker = useShotPicker(async (files) => {
    if (!userId) return;
    try {
      const result = await createShotItem(userId, files);
      setShotMessage(addShotsMessage(result));
      if (result.id) router.push({ pathname: '/items/[id]/input', params: { id: result.id, via: 'card' } });
    } catch {
      setShotMessage('스크린샷을 저장하지 못했어요. 다시 시도해 주세요');
    }
  });

  // 로그인 전에 받아 둔 공유가 있으면 먼저 저장한다 (AUTH-03 웹 대응). 아니면 ITEM-03 앱 실행 게이트
  const ready = !!userId && fetched && queueReady;
  // CLIP-03 병합 제안
  const merge = useMergeSuggestion(userId, items, allShots, ready);
  useEffect(() => {
    const { go } = planHomeEntry({ hasStash: !!readStashedShare() });
    // NOTE-02: 로그인 전에 연 초대 링크가 있으면 초대 화면으로 (받은 공유가 먼저)
    // ITEM-03 웹 대체: 제목 없는 항목이 있어도 자동으로 S-INPUT으로 옮기지 않는다 — 배너 [지금 입력하기]
    const invite = ready && go?.type !== 'share' ? readStashedInvite() : null;
    if (go?.type === 'share') router.replace('/share');
    else if (invite) {
      clearStashedInvite();
      router.push({ pathname: '/invite/[token]', params: { token: invite } });
    }
    // 목록이 준비된 시점에 한 번
  }, [ready]);

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.inner}>
        {/* 목록 위 영역은 줄어들지 않는다 — 목록(listScroll)만 남은 높이 안에서 스크롤 */}
        <View style={styles.top}>
          <View style={styles.header}>
            <ThemedText type="subtitle" style={styles.brand} accessibilityRole="header" accessibilityLabel="MOA 보관함">
              MOA
            </ThemedText>
            {/* 웹에서 Link는 <a> 글자라 높이·정렬이 안 먹는다 → asChild로 Pressable(같은 상자)에 입혀 세 버튼 높이를 맞춘다 */}
            <View style={styles.headerActions}>
              <Link href="/items/new" asChild>
                <Pressable accessibilityRole="link" accessibilityLabel="링크 추가" style={styles.headerLink}>
                  <ThemedText type="linkPrimary">+ 링크 추가</ThemedText>
                </Pressable>
              </Link>
              {shotPicker.supported ? (
                <Pressable accessibilityRole="button" accessibilityLabel="스크린샷으로 저장" onPress={shotPicker.open} style={styles.headerLink}>
                  <ThemedText type="linkPrimary">+ 스크린샷</ThemedText>
                </Pressable>
              ) : null}
              {shotPicker.element}
              <Link href="/settings" asChild>
                <Pressable accessibilityRole="link" accessibilityLabel="마이페이지" style={styles.headerLink}>
                  <ThemedText type="link">마이페이지</ThemedText>
                </Pressable>
              </Link>
            </View>
          </View>

          {waiting > 0 && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.notice}>
              업로드 대기 {waiting}개 · 연결되면 자동으로 올라가요
            </ThemedText>
          )}
          {dropped > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={() => userId && dismissDropped(userId)}
              style={[styles.banner, styles.bannerError]}>
              <ThemedText type="small">저장하지 못한 변경이 {dropped}건 있어요 (닫기)</ThemedText>
            </Pressable>
          )}
          {shotMessage ? (
            <Pressable accessibilityRole="button" onPress={() => setShotMessage(null)} style={styles.banner}>
              <ThemedText type="small">{shotMessage} (닫기)</ThemedText>
            </Pressable>
          ) : null}
          {/* 클립보드·병합 배너는 자체 여백이 없다 → 화면 좌우 여백 안에 둔다 */}
          <View style={styles.section}>
            {/* PRD 12장: 기기 시간대가 설정과 다르면 알림 시각 기준을 바꿀지 묻는다 */}
            <TimezoneBanner userId={userId} profileTz={timeZone} />
            {/* CLIP-01·02 웹: 버튼을 눌러야 클립보드를 읽는다 → 저장은 공유와 같은 흐름(중복 확인 → S-INPUT) */}
            <ClipBanner onSave={(offer) => router.push({ pathname: '/share', params: { url: offer.link.url } })} />
            {merge.pair ? (
              <MergeBanner pair={merge.pair} busy={merge.busy} error={merge.error} onMerge={merge.merge} onDismiss={merge.dismiss} />
            ) : null}
          </View>
          <PendingBanner
            count={pending}
            onStart={() => {
              const first = inputGate.begin(pendingIdsOf(items));
              if (first) router.push({ pathname: '/items/[id]/input', params: { id: first, via: 'gate' } });
            }}
          />
          <ResurfaceStrip items={resurface} now={now} />
          <UpcomingStrip reminders={upcoming} titleOf={titleOf} timeZone={timeZone} />

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} style={styles.chipsScroll}>
            {chips.map((c) => (
              <Chip
                key={c.key}
                label={`${c.label} ${c.count}`}
                accessibilityLabel={`${c.label} ${c.count}개`}
                selected={category === c.key}
                onPress={() => setCategory(c.key)}
              />
            ))}
          </ScrollView>
          <View style={styles.statusRow} accessibilityRole="tablist">
            {STATUS_FILTERS.map((s) => (
              <Pressable
                key={s.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: status === s.key }}
                onPress={() => setStatus(s.key)}
                style={[styles.statusTab, status === s.key && { borderBottomColor: theme.text }]}>
                <ThemedText type={status === s.key ? 'smallBold' : 'small'} themeColor={status === s.key ? 'text' : 'textSecondary'}>
                  {s.label}
                </ThemedText>
              </Pressable>
            ))}
          </View>
        </View>

        {isLoading ? (
          <ActivityIndicator style={styles.empty} />
        ) : (
          <FlatList
            style={styles.listScroll}
            data={visible}
            keyExtractor={(i) => i.id}
            contentContainerStyle={styles.list}
            renderItem={({ item }) => (
              <ItemCard
                item={item}
                categoryName={item.category_id ? (categoryName.get(item.category_id) ?? null) : null}
                timeZone={timeZone}
                firstShotUri={firstShotUri.get(item.id)}
              />
            )}
            ListEmptyComponent={
              <View style={styles.empty}>
                {error ? (
                  <>
                    <ThemedText themeColor="textSecondary">목록을 불러오지 못했어요</ThemedText>
                    <Pressable accessibilityRole="button" onPress={() => refetch()} style={styles.headerLink}>
                      <ThemedText type="linkPrimary">다시 시도</ThemedText>
                    </Pressable>
                  </>
                ) : (
                  <ThemedText themeColor="textSecondary">
                    {items.length ? '조건에 맞는 항목이 없어요' : '저장한 게시물이 없어요. 링크를 붙여넣어 추가해 보세요'}
                  </ThemedText>
                )}
              </View>
            }
          />
        )}
      </SafeAreaView>
      <WelcomeGuide visible={guide.open} onClose={guide.close} />
      {/* SET-04 첫 저장 뒤 알림 설명 (사용 안내와 겹치지 않게) */}
      <PushPrimer userId={userId} ready={items.length > 0 && !guide.open} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  top: { flexShrink: 0 },
  section: { paddingHorizontal: Spacing.four, marginTop: Spacing.two, gap: Spacing.two },
  inner: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.four, paddingTop: Spacing.three },
  brand: { fontWeight: 800, letterSpacing: 2, color: '#208AEF' },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  headerLink: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: Spacing.two },
  notice: { paddingHorizontal: Spacing.four },
  banner: { marginHorizontal: Spacing.four, marginTop: Spacing.two, padding: Spacing.three, borderRadius: 12 },
  bannerError: { backgroundColor: 'rgba(229,72,77,0.15)' },
  chipsScroll: { flexGrow: 0, marginTop: Spacing.three },
  chips: { paddingHorizontal: Spacing.four, gap: Spacing.two },
  statusRow: { flexDirection: 'row', paddingHorizontal: Spacing.four, marginTop: Spacing.two, gap: Spacing.three },
  statusTab: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  // 목록만 남은 높이 안에서 스크롤한다 (없으면 내용 높이만큼 커져 위의 칩·상태 줄을 눌러 버린다)
  listScroll: { flex: 1 },
  list: { padding: Spacing.four, gap: Spacing.two, paddingBottom: BottomTabInset + Spacing.four },
  empty: { alignItems: 'center', paddingTop: Spacing.six, gap: Spacing.two },
});

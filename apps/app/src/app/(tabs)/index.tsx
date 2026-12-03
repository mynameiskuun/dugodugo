import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useAddSheet } from '@/features/add/add-sheet-store';
import { useMyProfile } from '@/features/auth/profile-api';
import { useSession } from '@/features/auth/session';
import { Chip } from '@/features/items/components/chip';
import { ItemCard } from '@/features/items/components/item-card';
import { ResurfaceStrip } from '@/features/items/components/resurface-strip';
import { useHomeFilter } from '@/features/items/filter-store';
import { planHomeEntry } from '@/features/items/input-gate';
import { categoryChips, filterItems, resolveCategoryFilter } from '@/features/items/item-filters';
import { useCategories, useItems } from '@/features/items/items-api';
import { resurfaceItems, showResurface } from '@/features/items/resurface';
import { ClipBanner } from '@/features/clipboard/components/clip-banner';
import { MergeBanner } from '@/features/merge/components/merge-banner';
import { useMergeSuggestion } from '@/features/merge/use-merge-suggestion';
import { TimezoneBanner } from '@/features/settings/components/timezone-banner';
import { PushPrimer } from '@/features/onboarding/components/push-primer';
import { useWelcomeGuide, WelcomeGuide } from '@/features/onboarding/components/welcome-guide';
import { clearStashedInvite, readStashedInvite } from '@/features/notes/pending-invite';
import { readStashedShare } from '@/features/share/pending-share';
import { firstShots, useShots, useShotUris } from '@/features/shots/shots-api';
import { useTheme } from '@/hooks/use-theme';
import { dismissDropped, useOfflineQueue } from '@/lib/offline-queue/sync';

/** 목록 상자에 한 번에 보이는 카드 수 — 더 있으면 상자 안에서 스크롤 */
const VISIBLE_CARDS = 5;
const CARD_GAP = Spacing.two;

/**
 * S-HOME 보관함 (2026-12-02 개편, `docs/web-mvp.md` 2-14): 화면 전체가 스크롤되고, 고른 카테고리 목록은 카드 5개 높이 상자 안에서 다시 스크롤.
 * 상단 바(추가·알림·마이페이지)는 탭 공통. 할 일/가봤어요 상태 탭, 입력 안내 배너(→ 알림 화면), 다가오는 알림(→ 마이페이지)은 옮기거나 뺐다.
 * CAT-03 카테고리 칩, RESURF-01 다시 볼 때, SHARE-07 업로드 대기 표시
 */
export default function HomeScreen() {
  const theme = useTheme();
  const userId = useSession((s) => s.session?.user.id);
  const openAdd = useAddSheet((s) => s.open);
  const { items, isLoading, fetched, error, refetch } = useItems(userId);
  const { data: categories = [] } = useCategories(userId);
  const timeZone = useMyProfile(userId).data?.timezone;
  const guide = useWelcomeGuide(userId); // SET-03 첫 실행 사용 안내
  const { category: savedCategory, setCategory } = useHomeFilter();
  const category = resolveCategoryFilter(savedCategory, categories);

  // 상태 필터(할 일·완료)는 없앴다 — 예전에 저장된 선택이 남아 있어도 항상 전체
  const visible = useMemo(() => filterItems(items, { category, status: 'all' }), [items, category]);
  const chips = useMemo(() => categoryChips(items, categories, 'all'), [items, categories]);
  const categoryName = useMemo(() => new Map(categories.map((c) => [c.id, c.name])), [categories]);
  // RESURF-01: 화면을 연 시각 기준 (21일 계산이 렌더마다 바뀌지 않게)
  const [now] = useState(() => new Date());
  const resurface = useMemo(() => (showResurface(category, 'all') ? resurfaceItems(items, now) : []), [items, category, now]);
  const waiting = useOfflineQueue((s) => s.ops.filter((o) => o.userId === userId).length);
  const dropped = useOfflineQueue((s) => s.dropped.filter((o) => o.userId === userId).length);
  const queueReady = useOfflineQueue((s) => s.hydrated);
  // PREVIEW-05 ① 카드 썸네일 = 아이템별 첫 스크린샷
  const allShots = useShots(userId);
  const firsts = firstShots(allShots);
  const shotUris = useShotUris(firsts);
  const firstShotUri = useMemo(() => new Map(firsts.map((s) => [s.item_id, shotUris[s.id]])), [firsts, shotUris]);
  // 카드 하나의 실제 높이로 상자 높이(5개)를 정한다 — 글자 크기·기기마다 다르므로 재서 쓴다
  const [cardHeight, setCardHeight] = useState(88);
  const boxMaxHeight = VISIBLE_CARDS * cardHeight + (VISIBLE_CARDS - 1) * CARD_GAP + Spacing.three * 2;

  // 로그인 전에 받아 둔 공유가 있으면 먼저 저장한다 (AUTH-03 웹 대응). 아니면 ITEM-03 앱 실행 게이트
  const ready = !!userId && fetched && queueReady;
  // CLIP-03 병합 제안
  const merge = useMergeSuggestion(userId, items, allShots, ready);
  useEffect(() => {
    const { go } = planHomeEntry({ hasStash: !!readStashedShare() });
    // NOTE-02: 로그인 전에 연 초대 링크가 있으면 초대 화면으로 (받은 공유가 먼저)
    // ITEM-03 웹 대체: 제목 없는 항목이 있어도 자동으로 S-INPUT으로 옮기지 않는다 — 알림 화면의 안내 [지금 입력하기]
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
      <ScrollView style={styles.page} contentContainerStyle={styles.pageContent}>
        <View style={styles.inner}>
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
          <ResurfaceStrip items={resurface} now={now} />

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

          {isLoading ? (
            <ActivityIndicator style={styles.empty} />
          ) : visible.length ? (
            <View style={[styles.box, { borderColor: theme.backgroundSelected }]}>
              <ScrollView nestedScrollEnabled style={{ maxHeight: boxMaxHeight }} contentContainerStyle={styles.list}>
                {visible.map((item, i) => (
                  <View key={item.id} onLayout={i === 0 ? (e) => setCardHeight(Math.round(e.nativeEvent.layout.height)) : undefined}>
                    <ItemCard
                      item={item}
                      categoryName={item.category_id ? (categoryName.get(item.category_id) ?? null) : null}
                      timeZone={timeZone}
                      firstShotUri={firstShotUri.get(item.id)}
                    />
                  </View>
                ))}
              </ScrollView>
            </View>
          ) : (
            <View style={styles.empty}>
              {error ? (
                <>
                  <ThemedText themeColor="textSecondary">목록을 불러오지 못했어요</ThemedText>
                  <Pressable accessibilityRole="button" onPress={() => refetch()} style={styles.textButton}>
                    <ThemedText type="linkPrimary">다시 시도</ThemedText>
                  </Pressable>
                </>
              ) : items.length ? (
                <ThemedText themeColor="textSecondary">이 카테고리에 저장한 게시물이 없어요</ThemedText>
              ) : (
                <>
                  <ThemedText themeColor="textSecondary">아직 저장한 게시물이 없어요</ThemedText>
                  <Pressable accessibilityRole="button" onPress={() => openAdd('mine')} style={styles.cta}>
                    <Icon name="plus" size={20} color="#fff" />
                    <ThemedText style={styles.ctaText}>첫 게시물 저장하기</ThemedText>
                  </Pressable>
                </>
              )}
            </View>
          )}
        </View>
      </ScrollView>
      <WelcomeGuide visible={guide.open} onClose={guide.close} />
      {/* SET-04 첫 저장 뒤 알림 설명 (사용 안내와 겹치지 않게) */}
      <PushPrimer userId={userId} ready={items.length > 0 && !guide.open} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  page: { flex: 1 },
  pageContent: { paddingBottom: BottomTabInset + Spacing.four },
  inner: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  section: { paddingHorizontal: Spacing.four, marginTop: Spacing.two, gap: Spacing.two },
  notice: { paddingHorizontal: Spacing.four, marginTop: Spacing.two },
  banner: { marginHorizontal: Spacing.four, marginTop: Spacing.two, padding: Spacing.three, borderRadius: 12 },
  bannerError: { backgroundColor: 'rgba(229,72,77,0.15)' },
  chipsScroll: { flexGrow: 0, marginTop: Spacing.two },
  chips: { paddingHorizontal: Spacing.four, gap: Spacing.two },
  box: { marginHorizontal: Spacing.four, marginTop: Spacing.two, borderWidth: StyleSheet.hairlineWidth, borderRadius: 16, overflow: 'hidden' },
  list: { padding: Spacing.three, gap: CARD_GAP },
  empty: { alignItems: 'center', paddingTop: Spacing.six, gap: Spacing.three, paddingHorizontal: Spacing.four },
  textButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.two },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    minHeight: 48,
    paddingHorizontal: Spacing.four,
    borderRadius: 12,
    backgroundColor: '#0B68CB',
  },
  ctaText: { color: '#fff', fontWeight: 700 },
});

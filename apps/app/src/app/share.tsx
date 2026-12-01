import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useAuthRoute } from '@/features/auth/use-auth-route';
import { inputGate } from '@/features/items/input-gate';
import { createItem, findExistingItem, useItems } from '@/features/items/items-api';
import { DuplicateDialog } from '@/features/share/components/duplicate-dialog';
import { clearStashedShare, readStashedShare, stashShare } from '@/features/share/pending-share';
import {
  planShare,
  shareOutcome,
  shareStart,
  type SavableIntake,
  type ShareOutcome,
} from '@/features/share/share-flow';
import { applyShare, type ApplyResult } from '@/features/share/share-apply';
import { shareInbox } from '@/features/share/share-inbox';
import { shareParamsToStash } from '@/features/share/share-intake';
import { addShots, createShotItem, currentShotsOf, shotsOf, useShots } from '@/features/shots/shots-api';
import { useOfflineQueue } from '@/lib/offline-queue/sync';

type Duplicate = { existingId: string; intake: SavableIntake; fromStash: boolean };

/**
 * PWA 공유 대상(Web Share Target, SHARE-02 웹 대체) — Android Chrome에 설치된 PWA의 공유 시트에서 들어온다.
 * manifest share_target이 POST로 보내면 서비스 워커가 이미지를 보관하고 GET /share?title&text&url&files 로 넘긴다.
 * 링크·텍스트·이미지가 함께 오면 하나의 아이템(SHARE-02), 이미지만 오면 스크린샷 아이템(SHOT-05).
 * 받으면 바로 제목 없는 아이템을 만들고 S-INPUT으로 (SHARE-06). 같은 링크가 있으면 먼저 묻는다 (SHARE-09).
 */
export default function ShareScreen() {
  const params = useLocalSearchParams<{ title?: string; text?: string; url?: string; files?: string }>();
  const { route, userId } = useAuthRoute();
  const queueReady = useOfflineQueue((s) => s.hydrated);
  const { items } = useItems(route === 'app' ? userId : undefined);
  const allShots = useShots(route === 'app' ? userId : undefined);
  const [failed, setFailed] = useState<string | null>(null);
  // 같은 공유를 두 번 처리하지 않도록 결정은 로그인 상태·대기열 준비가 바뀔 때만 다시 한다 (보관본을 지워도 그대로)
  const paramsKey = JSON.stringify(shareParamsToStash(params));
  const action = useMemo(
    () => planShare({ route, params: JSON.parse(paramsKey), stashed: readStashedShare(), queueReady }),
    [route, queueReady, paramsKey],
  );
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  // 새로고침·이펙트 재실행으로 같은 공유가 두 번 저장되지 않게 한 번만 처리한다
  const handled = useRef(false);

  /** SHARE-09 결과·선택대로 생성하거나 기존 항목을 연다. 시트가 필요하면 띄운다 (저장 규칙은 share-apply.ts) */
  async function apply(outcome: ShareOutcome, intake: SavableIntake, existingId: string | null, fromStash: boolean) {
    if (outcome.type === 'ask') return setDuplicate({ existingId: existingId!, intake, fromStash });
    setDuplicate(null);
    if (!userId) return;
    let result: ApplyResult;
    try {
      result = await applyShare(
        {
          createItem: (data) => createItem(userId, data),
          createShotItem: (files) => createShotItem(userId, files),
          addShots: (itemId, files, current) => addShots(userId, itemId, files, current),
          currentShotsOf: (itemId) => currentShotsOf(userId, itemId),
          cachedShotsOf: (itemId) => shotsOf(allShots, itemId),
          inbox: shareInbox,
          clearStash: clearStashedShare,
        },
        outcome,
        intake,
      );
    } catch {
      return setFailed('공유한 내용을 저장하지 못했어요. 다시 시도해 주세요');
    }
    if (result.go === 'failed') return setFailed(result.message);
    const note = result.note ? { note: result.note } : {};
    // 기록을 남기지 않아(replace) 입력을 마치고 뒤로가면 원래 앱으로 돌아간다
    if (result.go === 'detail') router.replace({ pathname: '/items/[id]', params: { id: result.id, ...note } });
    else router.replace({ pathname: '/items/[id]/input', params: { id: result.id, via: 'share', ...note } });
  }

  useEffect(() => {
    const start = shareStart(action);
    if (handled.current || !start) return;
    handled.current = true;
    if (start.stash) stashShare(shareParamsToStash(start.stash));
    if (start.clearStash) clearStashedShare();
    // 공유를 저장하는 세션은 앱 실행 게이트(ITEM-03)를 끼워 넣지 않는다
    if (start.skipGate) inputGate.skip();
    if (action.type !== 'save' || start.next === 'none') return;

    const { intake, fromStash } = action;
    const decide = (existingId: string | null) =>
      void apply(shareOutcome({ existingId, fromStash }), intake, existingId, fromStash);
    if (start.next === 'save' || intake.kind !== 'link' || !userId) return decide(null);
    void findExistingItem(userId, intake.link.url, items).then(decide);
    // apply·items는 처리 시점의 값을 쓴다 (한 번만 처리)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action]);

  if (action.type === 'signin' && action.hasShare) {
    const to = route === 'onboarding' ? '/onboarding/profile' : '/login';
    return (
      <ThemedView style={styles.center}>
        <ThemedText type="subtitle" accessibilityRole="header">
          앱에서 로그인해 주세요
        </ThemedText>
        <ThemedText themeColor="textSecondary" style={styles.body}>
          공유한 링크는 이 기기에 보관해 두었어요. 로그인하면 바로 저장돼요.
        </ThemedText>
        <Pressable accessibilityRole="button" onPress={() => router.replace(to)} style={styles.primary}>
          <ThemedText style={styles.primaryText}>{to === '/login' ? '로그인하기' : '계속하기'}</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  if (failed) {
    return (
      <ThemedView style={styles.center}>
        <ThemedText themeColor="textSecondary" accessibilityRole="alert">
          {failed}
        </ThemedText>
        <Pressable accessibilityRole="button" onPress={() => router.replace('/')} style={styles.link}>
          <ThemedText type="linkPrimary">보관함으로</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  if (action.type === 'empty' || action.type === 'signin') {
    return (
      <ThemedView style={styles.center}>
        <ThemedText themeColor="textSecondary">공유 받은 내용이 없어요</ThemedText>
        <Pressable accessibilityRole="button" onPress={() => router.replace(route === 'app' ? '/' : '/login')} style={styles.link}>
          <ThemedText type="linkPrimary">{route === 'app' ? '보관함으로' : '로그인하기'}</ThemedText>
        </Pressable>
      </ThemedView>
    );
  }

  return (
    <ThemedView style={styles.center}>
      <ActivityIndicator />
      {duplicate ? (
        <DuplicateDialog
          visible
          onSaveAnyway={() => {
            const { existingId, intake, fromStash } = duplicate;
            void apply(shareOutcome({ existingId, choice: 'save', fromStash }), intake, existingId, fromStash);
          }}
          onOpenExisting={() => {
            const { existingId, intake, fromStash } = duplicate;
            void apply(shareOutcome({ existingId, choice: 'open', fromStash }), intake, existingId, fromStash);
          }}
        />
      ) : null}
    </ThemedView>
  );
}
const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.three, padding: Spacing.four },
  body: { textAlign: 'center' },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: Spacing.three },
  primary: {
    minHeight: 52,
    minWidth: 200,
    borderRadius: 12,
    backgroundColor: '#208AEF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
  },
  primaryText: { color: '#fff', fontWeight: 700 },
});

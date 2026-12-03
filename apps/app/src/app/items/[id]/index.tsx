import { Link, router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { DeleteItemButton } from '@/features/items/components/delete-item-button';
import { useMyProfile } from '@/features/auth/profile-api';
import { formatDate } from '@/features/items/format-date';
import { doneLabel } from '@/features/items/item-rules';
import { deleteItem, toggleItemDone, updateItem, useCategories, useItem } from '@/features/items/items-api';
import { platformLabel } from '@/features/items/platform-label';
import { markItemViewed, useMarkViewedOnOpen } from '@/features/items/resurface';
import { Thumbnail } from '@/features/preview/components/thumbnail';
import { LinkConnect } from '@/features/clipboard/components/link-connect';
import { parseShareNote, SHARE_NOTE_TEXT } from '@/features/share/share-images';
import { AddToNote } from '@/features/notes/components/add-to-note';
import { PushPrimer } from '@/features/onboarding/components/push-primer';
import { refreshNote, useMyNotes } from '@/features/notes/notes-api';
import { ReminderSection } from '@/features/reminders/components/reminder-section';
import { addFromItem, NoteActionError } from '@/features/notes/notes-request';
import { ItemShots } from '@/features/shots/components/item-shots';
import { useShotViewer } from '@/features/shots/components/shot-viewer';
import { shotsOf, useShots, useShotUris } from '@/features/shots/shots-api';
import { useTheme } from '@/hooks/use-theme';
import { useOfflineQueue } from '@/lib/offline-queue/sync';
import { supabase } from '@/lib/supabase/client';

/** S-DETAIL: 상세(알림 탭 → 여기, REM-05), S-REM 알림 설정, RESURF-02 본 시각 기록, RECORD-01 완료 토글, ITEM-07 삭제(확인 시트), ITEM-08 원본 열기(웹: 새 탭) */
export default function ItemDetailScreen() {
  const theme = useTheme();
  const { id, note: noteParam } = useLocalSearchParams<{ id: string; note?: string }>();
  const note = parseShareNote(noteParam);
  const userId = useSession((s) => s.session?.user.id);
  const { item, isLoading } = useItem(userId, id);
  // 대표 이미지(첫 스크린샷)를 누르면 이 항목의 스크린샷을 크게 본다
  const allShots = useShots(userId);
  const itemShots = useMemo(() => shotsOf(allShots, id), [allShots, id]);
  const shotUris = useShotUris(itemShots);
  const firstShotUri = itemShots[0] ? shotUris[itemShots[0].id] : undefined;
  const viewer = useShotViewer(itemShots.map((s) => ({ id: s.id, uri: shotUris[s.id] })));
  const { data: categories = [] } = useCategories(userId);
  const timeZone = useMyProfile(userId).data?.timezone;
  // RESURF-02: 상세를 열면 본 시각 기록 → "다시 볼 때가 됐어요"에서 빠진다 (항목마다 화면을 열 때 한 번)
  const qc = useQueryClient();
  useMarkViewedOnOpen(userId, id, !!item, (uid, itemId) => markItemViewed(supabase, qc, uid, itemId, new Date()));
  // NOTE-05 (2) 공유 노트에 담기 — 서버에 올라간 아이템만 원본으로 담을 수 있다(RLS가 원본 소유를 확인)
  const notes = useMyNotes(userId);
  const uploading = useOfflineQueue((s) => s.ops.some((o) => o.id === id && o.kind === 'create'));

  if (!item || !userId) {
    return (
      <ThemedView style={styles.center}>
        {isLoading ? <ActivityIndicator /> : <ThemedText themeColor="textSecondary">항목을 찾을 수 없어요</ThemedText>}
      </ThemedView>
    );
  }

  const categoryName = categories.find((c) => c.id === item.category_id)?.name ?? null;
  const label = doneLabel(categoryName);
  const source = item.url ?? item.url_raw;

  async function remove() {
    await deleteItem(userId!, item!.id);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {firstShotUri ? (
          <Pressable accessibilityRole="imagebutton" accessibilityLabel="스크린샷 크게 보기" onPress={() => viewer.open(0)}>
            <Thumbnail item={item} variant="detail" firstShotUri={firstShotUri} />
          </Pressable>
        ) : (
          <Thumbnail item={item} variant="detail" firstShotUri={firstShotUri} />
        )}
        {viewer.element}
        {/* 공유로 기존 항목에 이미지를 붙인 결과 (PRD 12장 "10장까지 저장돼요") */}
        {note ? (
          <ThemedText type="small" accessibilityRole="alert">
            {SHARE_NOTE_TEXT[note]}
          </ThemedText>
        ) : null}
        {item.status === 'pending' ? (
          <View style={styles.pendingBox}>
            <ThemedText type="smallBold" style={styles.badgeText}>
              정보 입력 필요
            </ThemedText>
            <ThemedText type="small" style={styles.badgeText}>
              제목을 입력해야 검색할 수 있어요
            </ThemedText>
          </View>
        ) : (
          <ThemedText style={styles.title}>{item.title}</ThemedText>
        )}

        <ThemedText type="small" themeColor="textSecondary">
          {[platformLabel(item.platform), categoryName ?? '미분류', `${formatDate(item.created_at, timeZone)} 저장`].filter(Boolean).join(' · ')}
        </ThemedText>

        {source ? (
          <Pressable
            accessibilityRole="link"
            accessibilityLabel="원본 열기"
            onPress={() => Linking.openURL(source)}
            style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="smallBold">원본 열기</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {source}
            </ThemedText>
          </Pressable>
        ) : null}

        {/* CLIP-04 링크 없는(스크린샷) 아이템에 원본 링크 연결 */}
        {!source ? <LinkConnect onConnect={(patch) => updateItem(userId, item.id, patch)} /> : null}

        {/* SHOT-01 상세에서도 추가·삭제 */}
        <ItemShots userId={userId} itemId={item.id} />

        <AddToNote
          hasTitle={!!item.title}
          notes={notes.data}
          loading={notes.isLoading}
          onPick={async (noteId) => {
            if (uploading) return 'not_uploaded';
            try {
              await addFromItem(supabase, userId, noteId, { id: item.id, title: item.title!, url: item.url, platform: item.platform, category_name: categoryName });
              void refreshNote(qc, noteId, userId);
              return null;
            } catch (e) {
              return e instanceof NoteActionError ? e.reason : 'failed';
            }
          }}
        />

        {/* S-REM 알림 설정 (REM-01·02·07·09) */}
        <ReminderSection userId={userId} itemId={item.id} timeZone={timeZone} uploading={uploading} />

        {item.memo ? (
          <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
            <ThemedText type="smallBold">메모</ThemedText>
            <ThemedText>{item.memo}</ThemedText>
          </View>
        ) : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ checked: item.is_done }}
          accessibilityLabel={item.is_done ? `${label} 취소` : label}
          onPress={() => toggleItemDone(userId, item)}
          style={[styles.done, item.is_done ? styles.doneOn : { backgroundColor: theme.backgroundElement }]}>
          <ThemedText style={item.is_done ? styles.doneOnText : undefined}>
            {item.is_done && item.done_at ? `✓ ${label} · ${formatDate(item.done_at, timeZone)}` : label}
          </ThemedText>
          {item.is_done ? (
            <ThemedText type="small" style={styles.doneOnText}>
              다시 누르면 취소
            </ThemedText>
          ) : null}
        </Pressable>

        <View style={styles.actions}>
          <Link href={{ pathname: '/items/[id]/edit', params: { id: item.id } }} asChild>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={item.status === 'pending' ? '제목 입력' : '수정'}
              style={StyleSheet.flatten([styles.action, { backgroundColor: theme.backgroundElement }])}>
              <ThemedText>{item.status === 'pending' ? '제목 입력' : '수정'}</ThemedText>
            </Pressable>
          </Link>
          <DeleteItemButton onDelete={remove} style={[styles.action, { backgroundColor: theme.backgroundElement }]} />
        </View>
      </ScrollView>
      {/* SET-04 첫 저장 직후 알림 설명 (한 번만) */}
      <PushPrimer userId={userId} />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: Spacing.four, gap: Spacing.three, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  title: { fontSize: 22, lineHeight: 30, fontWeight: 700 },
  pendingBox: { backgroundColor: '#F76B15', borderRadius: 12, padding: Spacing.three, gap: Spacing.one },
  badgeText: { color: '#fff' },
  row: { borderRadius: 12, padding: Spacing.three, gap: Spacing.one, minHeight: 48 },
  done: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center', padding: Spacing.two },
  doneOn: { backgroundColor: '#30A46C' },
  doneOnText: { color: '#fff' },
  actions: { flexDirection: 'row', gap: Spacing.two },
  action: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});

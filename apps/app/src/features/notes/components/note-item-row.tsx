import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { platformLabel } from '@/features/items/platform-label';
import { Thumbnail } from '@/features/preview/components/thumbnail';
import { useTheme } from '@/hooks/use-theme';
import { isClosedPlatform, type Platform } from '@/lib/normalize/platform';

import type { NoteItem } from '../notes-request';

type Props = {
  item: NoteItem;
  myId: string;
  busy: boolean;
  /** 첫 스크린샷 서명 URL (없으면 플랫폼 블록) */
  thumbUri?: string | null;
  onOpen: () => void;
  onToggleLike: (liked: boolean) => void;
  onRemove: () => void;
};

/** 썸네일용: 노트 항목에는 og 이미지가 없고, 폐쇄형이거나 모르는 플랫폼은 기기 미리보기도 하지 않는다(RULE-01) */
export function thumbnailSource(item: Pick<NoteItem, 'url' | 'platform'>) {
  const isClosed = item.platform ? isClosedPlatform(item.platform as Platform) : true;
  return { url: item.url, platform: item.platform, is_closed: isClosed, og_image_url: null };
}

/**
 * 노트 항목 카드: 썸네일(첫 스크린샷 → 플랫폼 블록) + 제목·카테고리·플랫폼·스크린샷 수, NOTE-06 좋아요·댓글 수, NOTE-07 빼기.
 * 2026-12-03: 링크와 스크린샷을 한 카드로 (사용자 요청)
 */
export function NoteItemRow({ item, myId, busy, thumbUri, onOpen, onToggleLike, onRemove }: Props) {
  const theme = useTheme();
  const liked = item.like_user_ids.includes(myId);
  const meta = [item.category_name, platformLabel(item.platform)].filter(Boolean).join(' · ');
  const counts = [item.shots.length ? `스크린샷 ${item.shots.length}` : null, `댓글 ${item.comment_count}`].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${item.title} 댓글 보기`} onPress={onOpen} style={styles.main}>
        <Thumbnail item={thumbnailSource(item)} variant="card" firstShotUri={thumbUri} />
        <View style={styles.body}>
          <ThemedText numberOfLines={2}>{item.title}</ThemedText>
          {meta ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {meta}
            </ThemedText>
          ) : null}
          <ThemedText type="small" themeColor="textSecondary">
            {counts}
          </ThemedText>
        </View>
      </Pressable>
      <View style={styles.side}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={liked ? `${item.title} 좋아요 취소, ${item.like_user_ids.length}명` : `${item.title} 좋아요, ${item.like_user_ids.length}명`}
          accessibilityState={{ selected: liked, disabled: busy }}
          disabled={busy}
          onPress={() => onToggleLike(!liked)}
          style={styles.action}>
          <ThemedText style={liked ? styles.liked : undefined}>
            {liked ? '♥' : '♡'} {item.like_user_ids.length}
          </ThemedText>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.title} 빼기`} disabled={busy} onPress={onRemove} style={styles.action}>
          <ThemedText type="small" themeColor="textSecondary">
            빼기
          </ThemedText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingLeft: Spacing.three, paddingRight: Spacing.one },
  main: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.three, paddingVertical: Spacing.three },
  body: { flex: 1, gap: 2 },
  side: { alignItems: 'center' },
  action: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  liked: { color: '#E5484D' },
});

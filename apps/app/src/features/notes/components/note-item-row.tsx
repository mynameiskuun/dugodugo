import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { platformLabel } from '@/features/items/platform-label';
import { useTheme } from '@/hooks/use-theme';

import type { NoteItem } from '../notes-request';

type Props = {
  item: NoteItem;
  myId: string;
  busy: boolean;
  onOpen: () => void;
  onToggleLike: (liked: boolean) => void;
  onRemove: () => void;
};

/** 노트 항목 한 줄: 제목·카테고리·플랫폼, NOTE-06 좋아요(내가 눌렀는지·수)·댓글 수, NOTE-07 빼기 */
export function NoteItemRow({ item, myId, busy, onOpen, onToggleLike, onRemove }: Props) {
  const theme = useTheme();
  const liked = item.like_user_ids.includes(myId);
  const meta = [item.category_name, platformLabel(item.platform)].filter(Boolean).join(' · ');
  return (
    <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${item.title} 댓글 보기`} onPress={onOpen} style={styles.main}>
        <ThemedText numberOfLines={1}>{item.title}</ThemedText>
        {meta ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {meta}
          </ThemedText>
        ) : null}
        <ThemedText type="small" themeColor="textSecondary">
          댓글 {item.comment_count}
        </ThemedText>
      </Pressable>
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
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 12, paddingLeft: Spacing.three, paddingRight: Spacing.one },
  main: { flex: 1, paddingVertical: Spacing.three, gap: 2 },
  action: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  liked: { color: '#E5484D' },
});

import { Image } from 'expo-image';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { DisplayShot } from '@/lib/offline-queue/queue';

import { SHOT_MAX } from '../shot-limits';

type Props = {
  shots: readonly DisplayShot[];
  uris: Readonly<Record<string, string>>;
  /** 사진 선택기를 쓸 수 없는 환경이면 + 칸을 숨긴다 */
  canAdd: boolean;
  onAdd: () => void;
  onDelete: (id: string) => void;
  /** 장을 누르면 전체 화면 보기 (없으면 누를 수 없음) */
  onOpen?: (index: number) => void;
};

/** SHOT-01 스크린샷 줄: 장마다 × 삭제, 끝에 + 추가(10장이면 숨김), "3/10" 개수. 장을 누르면 크게 보기 */
export function ShotStrip({ shots, uris, canAdd, onAdd, onDelete, onOpen }: Props) {
  const theme = useTheme();
  const full = shots.length >= SHOT_MAX;
  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <ThemedText type="smallBold">스크린샷</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" accessibilityLabel={`스크린샷 ${shots.length}장, 최대 ${SHOT_MAX}장`}>
          {shots.length}/{SHOT_MAX}
        </ThemedText>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {shots.map((s, i) => (
          <View key={s.id} style={[styles.tile, { backgroundColor: theme.backgroundElement }]}>
            {uris[s.id] ? (
              <Image source={{ uri: uris[s.id] }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
            ) : null}
            {onOpen && uris[s.id] ? (
              <Pressable
                accessibilityRole="imagebutton"
                accessibilityLabel={`스크린샷 ${i + 1} 크게 보기`}
                onPress={() => onOpen(i)}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
            {s.local ? (
              <View style={styles.badge}>
                <ThemedText type="small" style={styles.badgeText}>
                  대기
                </ThemedText>
              </View>
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`스크린샷 ${i + 1} 삭제`}
              onPress={() => onDelete(s.id)}
              hitSlop={8}
              style={styles.remove}>
              <ThemedText style={styles.removeText}>×</ThemedText>
            </Pressable>
          </View>
        ))}
        {canAdd && !full ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="스크린샷 추가"
            onPress={onAdd}
            style={[styles.tile, styles.add, { borderColor: theme.textSecondary }]}>
            <ThemedText type="linkPrimary">+ 추가</ThemedText>
          </Pressable>
        ) : null}
      </ScrollView>
      {full ? (
        <ThemedText type="small" themeColor="textSecondary">
          스크린샷은 {SHOT_MAX}장까지 붙일 수 있어요
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { gap: Spacing.two },
  tile: { width: 80, height: 80, borderRadius: 10, overflow: 'hidden', position: 'relative' },
  add: { borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  remove: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { color: '#fff', fontSize: 18, lineHeight: 20 },
  badge: { position: 'absolute', left: 4, bottom: 4, backgroundColor: 'rgba(0,0,0,0.6)', borderRadius: 4, paddingHorizontal: 4 },
  badgeText: { color: '#fff', fontSize: 11, lineHeight: 14 },
});

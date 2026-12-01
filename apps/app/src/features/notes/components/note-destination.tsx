import { ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { Chip } from '@/features/items/components/chip';

import type { NoteSummary } from '../notes-request';

/**
 * NOTE-05 (1) 공유로 저장할 때 "저장 위치"로 공유 노트를 고른다 (S-INPUT). 보관함에는 항상 저장되고, 고른 노트에 복사본이 담긴다.
 * 노트가 없으면 그리지 않는다.
 */
export function NoteDestination({ notes, selected, onSelect }: { notes: readonly NoteSummary[]; selected: string | null; onSelect: (id: string | null) => void }) {
  if (!notes.length) return null;
  return (
    <View style={styles.wrap}>
      <ThemedText type="smallBold">공유 노트에도 담기 (선택)</ThemedText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        <Chip label="보관함만" selected={selected === null} onPress={() => onSelect(null)} />
        {notes.map((n) => (
          <Chip key={n.id} label={n.title} accessibilityLabel={`${n.title}에도 담기`} selected={selected === n.id} onPress={() => onSelect(selected === n.id ? null : n.id)} />
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { gap: Spacing.two },
});

import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, WebFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useShotPicker } from '@/features/shots/components/shot-picker';
import { SHOT_MAX } from '@/features/shots/shot-limits';
import { analyzeUrl } from '@/lib/normalize';

import { checkNoteItemTitle, NOTE_ERROR, NOTE_ITEM_TITLE_MAX, type NoteError } from '../note-rules';

type Draft = { id: string; file: Blob; uri: string };
export type NewNoteItem = { title: string; url: string | null; platform: string | null; files?: Blob[] };

/**
 * NOTE-05 (3) 노트 안 "직접 추가": 제목 필수, 링크 선택(붙이면 정규화·플랫폼 판별),
 * 스크린샷 선택(최대 10장, 2026-12-03 결정) — 고른 이미지는 담을 때 줄여서 노트 버킷에 올린다
 */
export function AddItemForm({ busy, onAdd }: { busy: boolean; onAdd: (item: NewNoteItem) => Promise<boolean> }) {
  const theme = useTheme();
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState<NoteError | 'bad_link' | null>(null);
  const inputStyle = [styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }];
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const picker = useShotPicker((files) =>
    setDrafts((d) => [...d, ...files.slice(0, Math.max(SHOT_MAX - d.length, 0)).map((file) => ({ id: `${Date.now()}-${Math.random()}`, file, uri: URL.createObjectURL(file) }))]),
  );
  // 미리보기용 기기 주소(blob:)는 화면을 떠날 때 돌려준다
  const [live] = useState(() => ({ drafts: [] as Draft[] }));
  useEffect(() => {
    Object.assign(live, { drafts });
  });
  useEffect(() => () => live.drafts.forEach((d) => URL.revokeObjectURL(d.uri)), [live]);
  function dropDraft(id: string) {
    setDrafts((d) => {
      d.filter((x) => x.id === id).forEach((x) => URL.revokeObjectURL(x.uri));
      return d.filter((x) => x.id !== id);
    });
  }

  async function add() {
    const t = checkNoteItemTitle(title);
    if (!t.ok) return setError(t.reason);
    const analyzed = link.trim() ? analyzeUrl(link) : null;
    if (link.trim() && !analyzed?.url) return setError('bad_link');
    setError(null);
    const item: NewNoteItem = { title: t.value, url: analyzed?.url ?? null, platform: analyzed?.platform ?? null };
    if (drafts.length) item.files = drafts.map((d) => d.file);
    if (await onAdd(item)) {
      setTitle('');
      setLink('');
      drafts.forEach((d) => URL.revokeObjectURL(d.uri));
      setDrafts([]);
    }
  }

  return (
    <View style={styles.wrap}>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder={`직접 추가 — 제목 (${NOTE_ITEM_TITLE_MAX}자까지)`}
        placeholderTextColor={theme.textSecondary}
        accessibilityLabel="추가할 항목 제목"
        style={inputStyle}
      />
      <View style={styles.row}>
        <TextInput
          value={link}
          onChangeText={setLink}
          placeholder="링크 (선택)"
          placeholderTextColor={theme.textSecondary}
          autoCapitalize="none"
          inputMode="url"
          accessibilityLabel="추가할 항목 링크"
          style={[inputStyle, styles.flex]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="항목 추가"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={add}
          style={[styles.primary, busy && styles.disabled]}>
          <ThemedText style={styles.primaryText}>추가</ThemedText>
        </Pressable>
      </View>
      {picker.supported ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shots}>
          {drafts.map((d, i) => (
            <View key={d.id} style={[styles.tile, { backgroundColor: theme.backgroundElement }]}>
              <Image source={{ uri: d.uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} />
              <Pressable accessibilityRole="button" accessibilityLabel={`고른 스크린샷 ${i + 1} 빼기`} onPress={() => dropDraft(d.id)} hitSlop={6} style={styles.remove}>
                <ThemedText style={styles.removeText}>×</ThemedText>
              </Pressable>
            </View>
          ))}
          {drafts.length < SHOT_MAX ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`스크린샷 고르기, ${drafts.length}장 골랐어요, 최대 ${SHOT_MAX}장`}
              onPress={picker.open}
              style={[styles.tile, styles.addTile, { borderColor: theme.backgroundSelected }]}>
              <ThemedText type="small" themeColor="textSecondary">
                + 스크린샷
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {drafts.length}/{SHOT_MAX}
              </ThemedText>
            </Pressable>
          ) : null}
          {picker.element}
        </ScrollView>
      ) : null}
      {error ? (
        <ThemedText type="small" accessibilityRole="alert" style={styles.error}>
          {error === 'bad_link' ? '링크를 찾지 못했어요. 주소를 확인해 주세요' : NOTE_ERROR[error]}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  flex: { flex: 1 },
  input: { minHeight: 44, borderRadius: 10, paddingHorizontal: Spacing.three, fontSize: 15 },
  primary: { minHeight: 44, paddingHorizontal: Spacing.three, borderRadius: 10, backgroundColor: '#0B68CB', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 700 },
  disabled: { opacity: 0.4 },
  error: { color: '#E5484D' },
  shots: { gap: Spacing.two },
  tile: { width: 64, height: 64, borderRadius: 8, overflow: 'hidden' },
  addTile: { borderWidth: 1, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
  remove: { position: 'absolute', top: 2, right: 2, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
  removeText: { color: '#fff', fontSize: 14, lineHeight: 16 },
});

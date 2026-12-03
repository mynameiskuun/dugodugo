import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, WebFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { analyzeUrl } from '@/lib/normalize';

import { checkNoteItemTitle, NOTE_ERROR, NOTE_ITEM_TITLE_MAX, type NoteError } from '../note-rules';

/** NOTE-05 (3) 노트 안 "직접 추가": 제목 필수, 링크 선택(붙이면 정규화·플랫폼 판별) */
export function AddItemForm({ busy, onAdd }: { busy: boolean; onAdd: (item: { title: string; url: string | null; platform: string | null }) => Promise<boolean> }) {
  const theme = useTheme();
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [error, setError] = useState<NoteError | 'bad_link' | null>(null);
  const inputStyle = [styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }];

  async function add() {
    const t = checkNoteItemTitle(title);
    if (!t.ok) return setError(t.reason);
    const analyzed = link.trim() ? analyzeUrl(link) : null;
    if (link.trim() && !analyzed?.url) return setError('bad_link');
    setError(null);
    if (await onAdd({ title: t.value, url: analyzed?.url ?? null, platform: analyzed?.platform ?? null })) {
      setTitle('');
      setLink('');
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
});

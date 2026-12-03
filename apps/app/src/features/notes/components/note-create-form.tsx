import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, WebFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

import { checkNoteTitle, NOTE_ERROR, NOTE_TITLE_MAX, type NoteError } from '../note-rules';

/** NOTE-01 새 공유 노트 이름 입력 + [만들기]. 좁은 화면에서도 버튼이 잘리지 않게 입력칸이 줄어든다(minWidth 0) */
export function NoteCreateForm({
  busy,
  error,
  onCreate,
  autoFocus,
}: {
  busy: boolean;
  error: NoteError | null;
  onCreate: (title: string) => Promise<boolean>;
  autoFocus?: boolean;
}) {
  const theme = useTheme();
  const [title, setTitle] = useState('');
  const [localError, setLocalError] = useState<NoteError | null>(null);
  const shown = localError ?? error;

  async function create() {
    const r = checkNoteTitle(title);
    if (!r.ok) return setLocalError(r.reason);
    setLocalError(null);
    if (await onCreate(r.value)) setTitle('');
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <TextInput
          value={title}
          onChangeText={setTitle}
          onSubmitEditing={create}
          autoFocus={autoFocus}
          placeholder={`노트 이름 (${NOTE_TITLE_MAX}자까지)`}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="새 노트 이름"
          style={[styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="노트 만들기"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={create}
          style={[styles.primary, busy && styles.disabled]}>
          <ThemedText style={styles.primaryText}>만들기</ThemedText>
        </Pressable>
      </View>
      {shown ? (
        <ThemedText accessibilityRole="alert" style={styles.error}>
          {NOTE_ERROR[shown]}
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.two },
  // minWidth 0: iPhone Safari에서 입력칸이 기본 폭을 고집해 옆 버튼을 화면 밖으로 밀어내지 않게
  input: { flex: 1, minWidth: 0, minHeight: 48, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 16 },
  primary: { flexShrink: 0, minHeight: 48, paddingHorizontal: Spacing.four, borderRadius: 12, backgroundColor: '#0B68CB', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 700 },
  disabled: { opacity: 0.5 },
  error: { color: '#E5484D' },
});

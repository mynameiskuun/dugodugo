import { router } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useSession } from '@/features/auth/session';
import { NoteListView } from '@/features/notes/components/note-list-view';
import { useMyNotes, useNoteAction } from '@/features/notes/notes-api';
import { createNote } from '@/features/notes/notes-request';
import { supabase } from '@/lib/supabase/client';

/** S-NOTES 공유 노트 목록 (NOTE-01·09). 온라인 전용 */
export default function NotesScreen() {
  const userId = useSession((s) => s.session?.user.id);
  const notes = useMyNotes(userId);
  const action = useNoteAction(undefined, userId);

  async function create(title: string) {
    if (!userId) return false;
    const r = await action.run(() => createNote(supabase, userId, title));
    if (!r.ok) return false;
    router.push({ pathname: '/notes/[id]', params: { id: r.value } }); // NOTE-01 "바로 상세로 이동"
    return true;
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.inner}>
        <ThemedText type="subtitle" style={styles.title}>
          공유 노트
        </ThemedText>
        <NoteListView
          notes={notes.data ?? []}
          loading={notes.isLoading}
          loadError={notes.isError}
          busy={action.busy}
          error={action.error}
          onCreate={create}
          onOpen={(id) => router.push({ pathname: '/notes/[id]', params: { id } })}
          onRetry={() => void notes.refetch()}
        />
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  inner: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  title: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.two },
});

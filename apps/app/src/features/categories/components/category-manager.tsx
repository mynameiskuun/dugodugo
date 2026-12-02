import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { ThemedText } from '@/components/themed-text';
import { Spacing, WebFont } from '@/constants/theme';
import type { Category } from '@/features/items/types';
import { useTheme } from '@/hooks/use-theme';

import { CATEGORY_ERROR, CATEGORY_MAX, CATEGORY_NAME_MAX, checkCategoryName, type CategoryError } from '../category-rules';

export type CategoryManagerProps = {
  categories: readonly Category[];
  /** 카테고리별 아이템 수 (삭제 확인 문구) */
  itemCounts: ReadonlyMap<string, number>;
  busy: boolean;
  /** 서버가 거부한 이유 */
  error: CategoryError | null;
  onAdd: (name: string) => Promise<boolean>;
  onRename: (id: string, name: string) => Promise<boolean>;
  onDelete: (id: string) => void;
  onMove: (id: string, dir: -1 | 1) => void;
};

/** CAT-02 카테고리 관리: 추가 · 이름 변경 · 순서 변경(↑↓) · 삭제(확인, 아이템은 미분류로) */
export function CategoryManager({ categories, itemCounts, busy, error, onAdd, onRename, onDelete, onMove }: CategoryManagerProps) {
  const theme = useTheme();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  const [localError, setLocalError] = useState<CategoryError | null>(null);
  const shown = localError ?? error;
  const full = categories.length >= CATEGORY_MAX;
  const inputStyle = [styles.input, WebFont, { color: theme.text, backgroundColor: theme.backgroundElement }];

  async function add() {
    const r = checkCategoryName(draft, categories);
    if (!r.ok) return setLocalError(r.reason);
    setLocalError(null);
    if (await onAdd(r.value)) setDraft('');
  }

  async function rename() {
    if (!editing) return;
    const r = checkCategoryName(editing.name, categories, editing.id);
    if (!r.ok) return setLocalError(r.reason);
    setLocalError(null);
    if (r.value === categories.find((c) => c.id === editing.id)?.name || (await onRename(editing.id, r.value))) setEditing(null);
  }

  const deletingCount = deleting ? (itemCounts.get(deleting.id) ?? 0) : 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.labelRow}>
        <ThemedText type="smallBold">카테고리</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" accessibilityLabel={`카테고리 ${categories.length}개, 최대 ${CATEGORY_MAX}개`}>
          {categories.length}/{CATEGORY_MAX}
        </ThemedText>
      </View>

      <View style={styles.addRow}>
        <TextInput
          value={draft}
          onChangeText={setDraft}
          onSubmitEditing={add}
          editable={!full}
          placeholder={full ? `${CATEGORY_MAX}개까지 만들 수 있어요` : `새 카테고리 (${CATEGORY_NAME_MAX}자까지)`}
          placeholderTextColor={theme.textSecondary}
          accessibilityLabel="새 카테고리 이름"
          style={[inputStyle, styles.flex]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="카테고리 추가"
          accessibilityState={{ disabled: busy || full }}
          disabled={busy || full}
          onPress={add}
          style={[styles.primary, (busy || full) && styles.disabled]}>
          <ThemedText style={styles.primaryText}>추가</ThemedText>
        </Pressable>
      </View>

      {shown ? (
        <ThemedText accessibilityRole="alert" style={styles.error}>
          {CATEGORY_ERROR[shown]}
        </ThemedText>
      ) : null}

      <View style={styles.list}>
        {categories.map((c, i) => (
          <View key={c.id} style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
            {editing?.id === c.id ? (
              <>
                <TextInput
                  value={editing.name}
                  onChangeText={(name) => setEditing({ id: c.id, name })}
                  onSubmitEditing={rename}
                  autoFocus
                  accessibilityLabel={`${c.name} 새 이름`}
                  style={[inputStyle, styles.flex, styles.inlineInput]}
                />
                <RowButton label="저장" a11y={`${c.name} 이름 저장`} onPress={rename} disabled={busy} primary />
                <RowButton label="취소" a11y="이름 변경 취소" onPress={() => (setEditing(null), setLocalError(null))} />
              </>
            ) : (
              <>
                <ThemedText style={styles.flex} numberOfLines={1}>
                  {c.name}
                </ThemedText>
                <RowButton label="↑" a11y={`${c.name} 위로`} onPress={() => onMove(c.id, -1)} disabled={busy || i === 0} />
                <RowButton label="↓" a11y={`${c.name} 아래로`} onPress={() => onMove(c.id, 1)} disabled={busy || i === categories.length - 1} />
                <RowButton label="이름" a11y={`${c.name} 이름 변경`} onPress={() => (setEditing({ id: c.id, name: c.name }), setLocalError(null))} disabled={busy} />
                <RowButton label="삭제" a11y={`${c.name} 삭제`} onPress={() => setDeleting(c)} disabled={busy} danger />
              </>
            )}
          </View>
        ))}
      </View>

      <ConfirmDialog
        visible={!!deleting}
        title={`'${deleting?.name ?? ''}' 카테고리를 삭제할까요?`}
        message={deletingCount ? `이 카테고리의 항목 ${deletingCount}개는 미분류로 남아요` : '이 카테고리에 담긴 항목은 없어요'}
        confirmLabel="삭제"
        destructive
        onConfirm={() => {
          const id = deleting?.id;
          setDeleting(null);
          if (id) onDelete(id);
        }}
        onCancel={() => setDeleting(null)}
      />
    </View>
  );
}

function RowButton({ label, a11y, onPress, disabled, primary, danger }: { label: string; a11y: string; onPress: () => void; disabled?: boolean; primary?: boolean; danger?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={[styles.rowButton, disabled && styles.disabled]}>
      <ThemedText type="small" style={danger ? styles.error : primary ? styles.link : undefined}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.three },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addRow: { flexDirection: 'row', gap: Spacing.two, alignItems: 'center' },
  flex: { flex: 1 },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 16 },
  inlineInput: { minHeight: 40 },
  primary: { minHeight: 48, paddingHorizontal: Spacing.four, borderRadius: 12, backgroundColor: '#208AEF', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 700 },
  disabled: { opacity: 0.4 },
  list: { gap: Spacing.two },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 52, borderRadius: 12, paddingLeft: Spacing.three, paddingRight: Spacing.one },
  rowButton: { minWidth: 40, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.one },
  error: { color: '#E5484D' },
  link: { color: '#3c87f7' },
});

import { useEffect, useMemo, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, StyleSheet, TextInput, View, type PanResponderInstance } from 'react-native';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing, WebFont } from '@/constants/theme';
import type { Category } from '@/features/items/types';
import { useTheme } from '@/hooks/use-theme';

import {
  CATEGORY_ERROR,
  CATEGORY_MAX,
  CATEGORY_NAME_MAX,
  checkCategoryName,
  dragTargetIndex,
  moveCategoryTo,
  type CategoryError,
} from '../category-rules';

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
  /** 화면 낭독기의 "위로/아래로 이동" (한 칸) */
  onMove: (id: string, dir: -1 | 1) => void;
  /** 드래그로 놓은 순서 전체. 저장이 끝나면(성공·실패) resolve */
  onReorder: (ids: readonly string[]) => Promise<unknown>;
};

const ROW_GAP = Spacing.two;

/** CAT-02 카테고리 관리: 추가 · 이름 변경 · 순서 변경(손잡이를 끌어 놓기) · 삭제(확인, 아이템은 미분류로) */
export function CategoryManager({ categories, itemCounts, busy, error, onAdd, onRename, onDelete, onMove, onReorder }: CategoryManagerProps) {
  const theme = useTheme();
  // 놓은 순서를 저장하는 동안 화면은 그 순서를 유지한다(원래 자리로 튀었다 돌아오지 않게). 저장이 끝나면 서버 목록으로
  const [pendingIds, setPendingIds] = useState<readonly string[] | null>(null);
  const list = useMemo(() => {
    if (!pendingIds) return categories;
    const byId = new Map(categories.map((c) => [c.id, c]));
    const ordered = pendingIds.map((id) => byId.get(id)).filter((c): c is Category => !!c);
    return ordered.length === categories.length ? ordered : categories;
  }, [categories, pendingIds]);
  const [rowHeight, setRowHeight] = useState(0);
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
  const drag = useDragReorder({
    count: list.length,
    step: rowHeight ? rowHeight + ROW_GAP : 0,
    enabled: !busy && !editing && !pendingIds,
    onDrop: (from, to) => {
      const ids = moveCategoryTo(list, list[from].id, to);
      if (!ids) return;
      setPendingIds(ids);
      void onReorder(ids).finally(() => setPendingIds(null));
    },
  });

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

      <View style={[styles.list, WEB_NO_SELECT]}>
        {list.map((c, i) => (
          <Animated.View
            key={c.id}
            onLayout={i === 0 ? (e) => setRowHeight(e.nativeEvent.layout.height) : undefined}
            style={[
              styles.row,
              { backgroundColor: theme.backgroundElement, transform: [{ translateY: drag.offsetOf(i) }] },
              drag.from === i && [styles.dragging, { backgroundColor: theme.backgroundSelected }],
              editing?.id === c.id && styles.rowEditing,
            ]}>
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
                <View
                  {...drag.handlers(i).panHandlers}
                  accessible
                  accessibilityLabel={`${c.name} 순서 바꾸기, ${i + 1}번째`}
                  accessibilityHint="끌어서 옮기거나, 위로·아래로 이동 동작을 쓰세요"
                  accessibilityActions={[
                    ...(i > 0 ? [{ name: 'moveUp', label: '위로 이동' }] : []),
                    ...(i < list.length - 1 ? [{ name: 'moveDown', label: '아래로 이동' }] : []),
                  ]}
                  onAccessibilityAction={(e) => {
                    if (busy) return;
                    if (e.nativeEvent.actionName === 'moveUp') onMove(c.id, -1);
                    if (e.nativeEvent.actionName === 'moveDown') onMove(c.id, 1);
                  }}
                  style={[styles.handle, WEB_GRAB, (busy || !!pendingIds) && styles.disabled]}>
                  <Icon name="grip" size={20} color={theme.textSecondary} />
                </View>
                <ThemedText style={styles.flex} numberOfLines={1}>
                  {c.name}
                </ThemedText>
                <RowButton label="이름" a11y={`${c.name} 이름 변경`} onPress={() => (setEditing({ id: c.id, name: c.name }), setLocalError(null))} disabled={busy} />
                <RowButton label="삭제" a11y={`${c.name} 삭제`} onPress={() => setDeleting(c)} disabled={busy} danger />
              </>
            )}
          </Animated.View>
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

/** 웹: 마우스는 잡는 손 모양, 터치로 끌 때 화면이 같이 스크롤되지 않게 */
const WEB_GRAB = Platform.OS === 'web' ? ({ cursor: 'grab', touchAction: 'none' } as object) : null;
/** 웹: 마우스로 끌 때 칸 글자가 파랗게 선택되지 않게 */
const WEB_NO_SELECT = Platform.OS === 'web' ? ({ userSelect: 'none' } as object) : null;

/**
 * 손잡이를 끌어 순서 바꾸기. React Native 기본 PanResponder(웹은 마우스·터치 모두) + Animated.
 * 끄는 칸은 손가락을 따라가고, 지나간 자리의 칸들은 한 칸(step)씩 비켜 준다. 놓을 때 onDrop(from, to) 한 번
 */
function useDragReorder({ count, step, enabled, onDrop }: { count: number; step: number; enabled: boolean; onDrop: (from: number, to: number) => void }) {
  const [dy] = useState(() => new Animated.Value(0));
  const [state, setState] = useState<{ from: number; to: number } | null>(null);
  // PanResponder는 칸마다 한 번 만들어 두므로, 이벤트 때 읽을 최신 값은 한 객체에 담아 둔다(그리는 중에는 읽지 않음)
  const [live] = useState(() => ({ count, step, enabled, onDrop, from: -1, to: -1 }));
  useEffect(() => {
    Object.assign(live, { count, step, enabled, onDrop });
  });

  const responders = useMemo(
    () =>
      Array.from({ length: count }, (_, index): PanResponderInstance => {
        const end = () => {
          live.from = -1;
          dy.setValue(0);
          setState(null);
        };
        return PanResponder.create({
          onStartShouldSetPanResponder: () => live.enabled,
          onMoveShouldSetPanResponder: () => live.enabled,
          onPanResponderTerminationRequest: () => false,
          onPanResponderGrant: () => {
            live.from = index;
            live.to = index;
            dy.setValue(0);
            setState({ from: index, to: index });
          },
          onPanResponderMove: (_e, g) => {
            if (live.from !== index) return;
            dy.setValue(g.dy);
            const to = dragTargetIndex(index, g.dy, live.step, live.count);
            if (to !== live.to) {
              live.to = to;
              setState({ from: index, to });
            }
          },
          onPanResponderRelease: () => {
            const { from, to } = live;
            end();
            if (from === index && to !== from) live.onDrop(from, to);
          },
          onPanResponderTerminate: end,
        });
      }),
    [count, dy, live],
  );
  const handlers = (index: number) => responders[index];

  /** i번째 칸이 지금 있어야 할 세로 위치(끄는 칸은 손가락, 나머지는 비켜 준 자리) */
  function offsetOf(i: number): Animated.Value | number {
    if (!state) return 0;
    const { from, to } = state;
    if (i === from) return dy;
    if (from < i && i <= to) return -step;
    if (to <= i && i < from) return step;
    return 0;
  }

  return { handlers, offsetOf, from: state?.from ?? -1 };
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
  // 입력칸이 기본 폭을 고집하면 iPhone Safari에서 옆 버튼이 밀려 잘린다 → minWidth 0, 버튼은 줄지 않게
  flex: { flex: 1, minWidth: 0 },
  input: { minHeight: 48, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 16 },
  inlineInput: { minHeight: 40 },
  primary: { flexShrink: 0, minHeight: 48, paddingHorizontal: Spacing.four, borderRadius: 12, backgroundColor: '#0B68CB', alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontWeight: 700 },
  disabled: { opacity: 0.4 },
  list: { gap: ROW_GAP },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one, minHeight: 52, borderRadius: 12, paddingRight: Spacing.one },
  dragging: { zIndex: 1, opacity: 0.9 },
  rowEditing: { paddingLeft: Spacing.two },
  handle: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  rowButton: { flexShrink: 0, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.one },
  error: { color: '#E5484D' },
  link: { color: '#3c87f7' },
});

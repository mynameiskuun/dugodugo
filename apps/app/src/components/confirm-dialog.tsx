import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  /** 왼쪽 버튼 문구 (기본 "취소") */
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** 바깥 영역·뒤로가기로 닫을 때 (기본: onCancel과 같음) */
  onDismiss?: () => void;
};

/** 확인 시트. RN Alert는 웹에서 동작하지 않으므로 Modal로 만든다 (웹·네이티브 공용) */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = '취소',
  destructive,
  onConfirm,
  onCancel,
  onDismiss = onCancel,
}: Props) {
  const theme = useTheme();
  return (
    <Modal transparent visible={visible} animationType="fade" onRequestClose={onDismiss}>
      <Pressable style={styles.backdrop} onPress={onDismiss} accessibilityLabel="닫기">
        <Pressable
          style={[styles.sheet, { backgroundColor: theme.background }]}
          accessibilityRole="alert"
          onPress={(e) => e.stopPropagation()}>
          <ThemedText type="smallBold" style={styles.title}>
            {title}
          </ThemedText>
          {message ? (
            <ThemedText type="small" themeColor="textSecondary">
              {message}
            </ThemedText>
          ) : null}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              onPress={onCancel}
              style={[styles.button, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText>{cancelLabel}</ThemedText>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              onPress={onConfirm}
              style={[styles.button, { backgroundColor: destructive ? '#E5484D' : '#208AEF' }]}>
              <ThemedText style={styles.confirmText}>{confirmLabel}</ThemedText>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 480, padding: Spacing.four, gap: Spacing.two, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { fontSize: 17 },
  actions: { flexDirection: 'row', gap: Spacing.two, marginTop: Spacing.three },
  button: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  confirmText: { color: '#fff', fontWeight: 700 },
});

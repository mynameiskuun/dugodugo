import { useState } from 'react';
import { Pressable, type StyleProp, type ViewStyle } from 'react-native';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { ThemedText } from '@/components/themed-text';

type Props = { onDelete: () => void; style?: StyleProp<ViewStyle> };

/** ITEM-07: 확인 시트를 거친 뒤에만 삭제 */
export function DeleteItemButton({ onDelete, style }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="삭제" onPress={() => setOpen(true)} style={style}>
        <ThemedText style={{ color: '#E5484D' }}>삭제</ThemedText>
      </Pressable>
      <ConfirmDialog
        visible={open}
        title="이 항목을 삭제할까요?"
        message="삭제하면 되돌릴 수 없어요. 공유 노트에 담긴 복사본은 남아요."
        confirmLabel="삭제하기"
        destructive
        onConfirm={() => {
          setOpen(false);
          onDelete();
        }}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

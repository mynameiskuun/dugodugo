import { ConfirmDialog } from '@/components/confirm-dialog';

type Props = {
  visible: boolean;
  onSaveAnyway: () => void;
  onOpenExisting: () => void;
  /** 바깥을 눌러 닫을 때. 공유 수신처럼 반드시 골라야 하면 생략(아무 일 없음) */
  onDismiss?: () => void;
};

/** SHARE-09 문구 */
export const DUPLICATE_COPY = {
  title: '이미 저장한 게시물이에요',
  saveAnyway: '그래도 저장',
  openExisting: '기존 항목 열기',
};

/** SHARE-09: "이미 저장한 게시물이에요" + [그래도 저장] [기존 항목 열기] */
export function DuplicateDialog({ visible, onSaveAnyway, onOpenExisting, onDismiss = () => {} }: Props) {
  return (
    <ConfirmDialog
      visible={visible}
      title={DUPLICATE_COPY.title}
      confirmLabel={DUPLICATE_COPY.saveAnyway}
      cancelLabel={DUPLICATE_COPY.openExisting}
      onConfirm={onSaveAnyway}
      onCancel={onOpenExisting}
      onDismiss={onDismiss}
    />
  );
}

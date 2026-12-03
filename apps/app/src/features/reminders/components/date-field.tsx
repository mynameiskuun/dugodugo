import { StyleSheet, TextInput } from 'react-native';

import { Spacing, WebFont } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type DateFieldProps = {
  /** 'YYYY-MM-DD' */
  value: string;
  /** 고를 수 있는 가장 이른 날 'YYYY-MM-DD' */
  min: string;
  onChange: (value: string) => void;
  accessibilityLabel?: string;
};

/** 네이티브(보류): 날짜 선택기 대신 YYYY-MM-DD 입력. 웹은 date-field.web.tsx(브라우저 날짜 선택기) */
export function DateField({ value, onChange, accessibilityLabel }: DateFieldProps) {
  const theme = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder="YYYY-MM-DD"
      placeholderTextColor={theme.textSecondary}
      accessibilityLabel={accessibilityLabel}
      inputMode="numeric"
      maxLength={10}
      style={[styles.input, WebFont, { backgroundColor: theme.backgroundElement, color: theme.text }]}
    />
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 44, borderRadius: 12, paddingHorizontal: Spacing.three, fontSize: 16 },
});

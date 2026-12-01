import { useTheme } from '@/hooks/use-theme';

import type { DateFieldProps } from './date-field';

/** 웹: 브라우저 날짜 선택기(`<input type="date">`). 값은 'YYYY-MM-DD' */
export function DateField({ value, min, onChange, accessibilityLabel }: DateFieldProps) {
  const theme = useTheme();
  return (
    <input
      type="date"
      value={value}
      min={min}
      aria-label={accessibilityLabel}
      onChange={(e) => onChange(e.currentTarget.value)}
      style={{
        minHeight: 44,
        borderRadius: 12,
        border: 'none',
        padding: '0 16px',
        fontSize: 16, // iOS Safari는 16px보다 작으면 입력할 때 화면을 확대한다
        background: theme.backgroundElement,
        color: theme.text,
        fontFamily: 'inherit',
      }}
    />
  );
}

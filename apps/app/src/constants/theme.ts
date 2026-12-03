/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
    /** 링크 글자 — 흰 배경 대비 5.4 (WCAG AA) */
    link: '#0B68CB',
  },
  dark: {
    text: '#ffffff',
    background: '#000000',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
    link: '#3C87F7',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    /** Pretendard(OFL, public/fonts — +html.tsx에서 불러옴). 받기 전·실패 시 기기 글꼴 */
    sans: "'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, system-ui, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif",
    serif: 'ui-serif, serif',
    rounded: "ui-rounded, system-ui, 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif",
    mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
});

/**
 * 서비스 글꼴. 웹은 react-native-web이 Text·TextInput마다 기본 글꼴(System)을 직접 지정해서
 * body 글꼴을 물려받지 못한다 — 글자를 그리는 컴포넌트에 이 스타일을 넣는다. 네이티브는 출시 때 expo-font로
 */
export const WebFont = Platform.OS === 'web' ? { fontFamily: Fonts.sans } : {};

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

/** 네이티브 탭은 화면 위에 겹치므로 여백 필요, 웹 탭 바는 레이아웃 안에 있어 0 */
export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

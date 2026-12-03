import { View } from 'react-native';
import Svg, { Circle, Path, Polyline, Rect } from 'react-native-svg';

/**
 * 선 아이콘 (Lucide, ISC 라이선스 — https://lucide.dev). 필요한 것만 경로를 옮겨 왔다.
 * 장식용이라 화면 낭독기에서는 숨긴다 — 이름은 감싸는 버튼의 accessibilityLabel로.
 */
const ICONS = {
  plus: [<Path key="a" d="M5 12h14" />, <Path key="b" d="M12 5v14" />],
  grip: [
    <Circle key="a" cx="9" cy="5" r="1" />,
    <Circle key="b" cx="9" cy="12" r="1" />,
    <Circle key="c" cx="9" cy="19" r="1" />,
    <Circle key="d" cx="15" cy="5" r="1" />,
    <Circle key="e" cx="15" cy="12" r="1" />,
    <Circle key="f" cx="15" cy="19" r="1" />,
  ],
  bell: [
    <Path key="a" d="M10.268 21a2 2 0 0 0 3.464 0" />,
    <Path key="b" d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" />,
  ],
  user: [<Path key="a" d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />, <Circle key="b" cx="12" cy="7" r="4" />],
  moon: [<Path key="a" d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />],
  sun: [
    <Circle key="a" cx="12" cy="12" r="4" />,
    <Path key="b" d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />,
  ],
  chevronLeft: [<Path key="a" d="m15 18-6-6 6-6" />],
  chevronRight: [<Path key="a" d="m9 18 6-6-6-6" />],
  chevronDown: [<Path key="a" d="m6 9 6 6 6-6" />],
  link: [
    <Path key="a" d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />,
    <Path key="b" d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />,
  ],
  image: [
    <Rect key="a" width="18" height="18" x="3" y="3" rx="2" ry="2" />,
    <Circle key="b" cx="9" cy="9" r="2" />,
    <Path key="c" d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />,
  ],
  users: [
    <Path key="a" d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />,
    <Circle key="b" cx="9" cy="7" r="4" />,
    <Path key="c" d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />,
  ],
  lock: [<Rect key="a" width="18" height="11" x="3" y="11" rx="2" ry="2" />, <Path key="b" d="M7 11V7a5 5 0 0 1 10 0v4" />],
  inbox: [
    <Polyline key="a" points="22 12 16 12 14 15 10 15 8 12 2 12" />,
    <Path key="b" d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />,
  ],
  search: [<Circle key="a" cx="11" cy="11" r="8" />, <Path key="b" d="m21 21-4.3-4.3" />],
  x: [<Path key="a" d="M18 6 6 18M6 6l12 12" />],
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 24, color, strokeWidth = 2 }: { name: IconName; size?: number; color: string; strokeWidth?: number }) {
  // 숨김 표시는 View에 — Svg에 주면 웹에서 DOM 속성 경고가 난다
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden pointerEvents="none">
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
        {ICONS[name]}
      </Svg>
    </View>
  );
}

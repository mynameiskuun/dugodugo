import { router } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { Icon } from '@/components/icon';
import { useTheme } from '@/hooks/use-theme';

/** 하위 화면 헤더의 뒤로 가기. 뒤로 갈 기록이 없으면(주소로 바로 들어옴) 보관함으로 */
export function HeaderBack() {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="뒤로"
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
      style={styles.button}>
      <Icon name="chevronLeft" color={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginLeft: -8 },
});

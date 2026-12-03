import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Modal, PanResponder, Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';

import { clampIndex, clampPan, isDoubleTap, swipeTarget, VIEWER_ZOOM, zoomPanFor } from '../shot-viewer-rules';

export type ViewerImage = { id: string; uri: string | undefined };

type Point = { x: number; y: number };

/**
 * 스크린샷 전체 화면 보기 — 썸네일을 누르면 열린다. 저장된 원본(긴 변 1600px, SHOT-03)을 화면에 맞춰 보여 준다.
 * 두 번 탭: 누른 지점을 2.5배 확대 ↔ 맞춤. 확대 중에는 끌어서 이동, 맞춤 상태에서는 좌우로 밀어 넘기기.
 * 화살표 버튼·키보드 ←→로 넘기기, Esc·닫기로 닫기. 손가락 두 개로 벌리는 확대는 브라우저 기본 확대에 맡긴다.
 */
export function useShotViewer(images: readonly ViewerImage[]) {
  const [index, setIndex] = useState<number | null>(null);
  const open = (i: number) => setIndex(clampIndex(i, images.length));
  const element =
    index === null || images.length === 0 ? null : (
      <ShotViewer images={images} index={clampIndex(index, images.length)} onIndex={setIndex} onClose={() => setIndex(null)} />
    );
  return { open, element };
}

function ShotViewer({
  images,
  index,
  onIndex,
  onClose,
}: {
  images: readonly ViewerImage[];
  index: number;
  onIndex: (i: number) => void;
  onClose: () => void;
}) {
  // 확대 상태: null이면 맞춤, 아니면 확대 중 이동량
  const [pan, setPan] = useState<Point | null>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const lastTap = useRef<number | null>(null);
  const stage = useRef<ComponentRef<typeof View>>(null);
  // 보기 영역의 화면 좌표 — 웹 탭 이벤트에는 영역 안 좌표(locationX)가 없어 화면 좌표(pageX)에서 뺀다
  const origin = useRef<Point>({ x: 0, y: 0 });
  const count = images.length;
  const current = images[index];
  const zoomed = pan !== null;

  function go(i: number) {
    setPan(null);
    onIndex(clampIndex(i, count));
  }

  function onTap(e: GestureResponderEvent) {
    const now = Date.now();
    if (!isDoubleTap(lastTap.current, now)) {
      lastTap.current = now;
      return;
    }
    lastTap.current = null;
    if (zoomed) return setPan(null);
    const tap = { x: e.nativeEvent.pageX - origin.current.x, y: e.nativeEvent.pageY - origin.current.y };
    const valid = Number.isFinite(tap.x) && Number.isFinite(tap.y);
    setPan(zoomPanFor(valid ? tap : { x: box.width / 2, y: box.height / 2 }, box));
  }

  // 확대 중: 끌어서 이동 / 맞춤: 좌우로 밀어 넘기기.
  // PanResponder는 한 번만 만들고, 이벤트 때 읽을 최신 값은 한 객체에 담아 둔다(그리는 중에는 읽지 않음 — React Compiler 규칙)
  const [live] = useState(() => ({ pan, box, index, count, onIndex, start: { x: 0, y: 0 } as Point }));
  useEffect(() => {
    Object.assign(live, { pan, box, index, count, onIndex });
  });
  const gestures = useMemo(
    () =>
      PanResponder.create({
        // 안쪽 Pressable(두 번 탭)이 먼저 응답자가 되므로, 움직임이 시작되면 바깥이 가져온다(Capture)
        onMoveShouldSetPanResponderCapture: (_e, g) =>
          live.pan ? Math.abs(g.dx) + Math.abs(g.dy) > 6 : Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          if (live.pan) Object.assign(live.start, live.pan);
        },
        onPanResponderMove: (_e, g) => {
          if (live.pan) setPan(clampPan({ x: live.start.x + g.dx, y: live.start.y + g.dy }, live.box));
        },
        onPanResponderRelease: (_e, g) => {
          if (live.pan) return;
          const next = swipeTarget(live.index, live.count, g.dx);
          if (next !== live.index) live.onIndex(next);
        },
      }),
    [live],
  );

  // 웹: ←→ 넘기기, Esc 닫기
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        setPan(null);
        onIndex(clampIndex(index + (e.key === 'ArrowRight' ? 1 : -1), count));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, count, onIndex, onClose]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== box.width || height !== box.height) setBox({ width, height });
    stage.current?.measureInWindow((x, y) => (origin.current = { x, y }));
  };

  const label = `스크린샷 ${index + 1}/${count}`;
  const transform = pan ? [{ translateX: pan.x }, { translateY: pan.y }, { scale: VIEWER_ZOOM }] : [];

  return (
    <Modal visible transparent={false} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop} accessibilityViewIsModal>
        <SafeAreaView style={styles.safe}>
          <View style={styles.top}>
            <ThemedText style={styles.counter} accessibilityLiveRegion="polite">
              {index + 1} / {count}
            </ThemedText>
            <Pressable accessibilityRole="button" accessibilityLabel="닫기" onPress={onClose} hitSlop={8} style={styles.iconButton}>
              <Icon name="x" color="#fff" />
            </Pressable>
          </View>

          <View ref={stage} style={styles.stage} onLayout={onLayout} {...gestures.panHandlers}>
            <Pressable
              accessibilityRole="imagebutton"
              accessibilityLabel={`${label}. 두 번 탭하면 ${zoomed ? '맞춤' : '확대'}`}
              onPress={onTap}
              style={StyleSheet.absoluteFill}>
              {current?.uri ? (
                <Image
                  source={{ uri: current.uri }}
                  style={[StyleSheet.absoluteFill, { transform }]}
                  contentFit="contain"
                  accessible={false}
                />
              ) : null}
            </Pressable>
          </View>

          <View style={styles.bottom}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="이전 스크린샷"
              disabled={index === 0}
              onPress={() => go(index - 1)}
              style={[styles.iconButton, index === 0 && styles.hidden]}>
              <Icon name="chevronLeft" color="#fff" />
            </Pressable>
            <ThemedText type="small" style={styles.hint}>
              두 번 탭하면 {zoomed ? '맞춤' : '확대'}
            </ThemedText>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="다음 스크린샷"
              disabled={index >= count - 1}
              onPress={() => go(index + 1)}
              style={[styles.iconButton, index >= count - 1 && styles.hidden]}>
              <Icon name="chevronRight" color="#fff" />
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

// 웹: 끄는 동안 글자 선택·브라우저 스크롤이 끼어들지 않게. 두 손가락 확대(pinch-zoom)는 브라우저에 남긴다
const WEB_STAGE = Platform.OS === 'web' ? ({ userSelect: 'none', touchAction: 'pinch-zoom', cursor: 'zoom-in' } as object) : {};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000' },
  safe: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.three, minHeight: 52 },
  counter: { color: '#fff' },
  stage: { flex: 1, overflow: 'hidden', ...WEB_STAGE },
  bottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.three, minHeight: 56 },
  hint: { color: 'rgba(255,255,255,0.7)' },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hidden: { opacity: 0 },
});

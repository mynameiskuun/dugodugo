import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import type { Item } from '@/features/items/types';

import { useDevicePreview } from '../device-preview';
import { pickThumbnail, platformBlock, THUMBNAIL_TIMEOUT_MS } from '../thumbnail';
import { ThumbnailImage } from './thumbnail-image';

type Props = {
  item: Pick<Item, 'url' | 'platform' | 'is_closed' | 'og_image_url'>;
  variant: 'card' | 'detail';
  /** PREVIEW-05 ① 첫 번째 스크린샷 (서명 URL 또는 업로드 전 기기 이미지) */
  firstShotUri?: string | null;
};

type LoadState = { uri: string; status: 'loaded' | 'failed' } | null;

/**
 * PREVIEW-05 우선순위로 고른 썸네일. 이미지가 없거나, 로드에 실패하거나, 10초 안에 뜨지 않으면
 * PREVIEW-03 플랫폼 블록(플랫폼 색 + 플랫폼명). 장식용이라 스크린리더에서는 숨긴다(카드 글자에 플랫폼명이 있음).
 */
export function Thumbnail({ item, variant, firstShotUri }: Props) {
  const devicePreviewUri = useDevicePreview(item.url, item.is_closed);
  const choice = pickThumbnail({ firstShotUri, devicePreviewUri, ogImageUrl: item.og_image_url, isClosed: item.is_closed });
  const uri = choice.kind === 'image' ? choice.uri : null;
  const [load, setLoad] = useState<LoadState>(null);

  useEffect(() => {
    if (!uri) return;
    const timer = setTimeout(
      () => setLoad((s) => (s?.uri === uri && s.status === 'loaded' ? s : { uri, status: 'failed' })),
      THUMBNAIL_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [uri]);

  const failed = !!uri && load?.uri === uri && load.status === 'failed';
  const block = platformBlock(item.platform);

  return (
    <View
      testID="thumbnail"
      aria-hidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.base, variant === 'card' ? styles.card : styles.detail, { backgroundColor: block.color }]}>
      {uri && !failed ? (
        <ThumbnailImage
          testID="thumbnail-image"
          uri={uri}
          onLoad={() => setLoad({ uri, status: 'loaded' })}
          onError={() => setLoad({ uri, status: 'failed' })}
        />
      ) : (
        <ThemedText
          testID="thumbnail-block"
          type="smallBold"
          numberOfLines={2}
          style={[styles.label, variant === 'card' && styles.cardLabel]}>
          {block.label}
        </ThemedText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center', position: 'relative' },
  card: { width: 64, height: 64, borderRadius: 10 },
  detail: { width: '100%', aspectRatio: 16 / 9, borderRadius: 12 },
  label: { color: '#fff', textAlign: 'center', paddingHorizontal: 4 },
  // 64px 칸에 "Instagram"·"네이버 블로그"가 단어 중간에서 끊기지 않게
  cardLabel: { fontSize: 11, lineHeight: 14 },
});

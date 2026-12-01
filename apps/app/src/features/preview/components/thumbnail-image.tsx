import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';

export type ThumbnailImageProps = { uri: string; onLoad: () => void; onError: () => void; testID?: string };

/** 네이티브: expo-image (디스크 캐시). 웹 구현은 thumbnail-image.web.tsx */
export function ThumbnailImage({ uri, onLoad, onError, testID }: ThumbnailImageProps) {
  return (
    <Image
      testID={testID}
      source={{ uri }}
      recyclingKey={uri}
      contentFit="cover"
      transition={120}
      accessible={false}
      onLoad={onLoad}
      onError={onError}
      style={StyleSheet.absoluteFill}
    />
  );
}

import type { ThumbnailImageProps } from './thumbnail-image';

/**
 * 웹: 브라우저 <img>로 그린다. `referrerPolicy="no-referrer"` — 두고두고 주소를 다른 사이트에 알리지 않고,
 * 리퍼러로 외부 표시를 막는 이미지 서버(블로그 등)에서도 뜨게 한다. 이미지는 사용자 브라우저가 직접 받는다(서버 경유 없음).
 */
export function ThumbnailImage({ uri, onLoad, onError, testID }: ThumbnailImageProps) {
  return (
    <img
      data-testid={testID}
      src={uri}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      decoding="async"
      onLoad={onLoad}
      onError={onError}
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
    />
  );
}

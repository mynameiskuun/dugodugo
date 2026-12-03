/**
 * PREVIEW-03 실패 대체 화면: "미리보기 실패·로그인 페이지 응답·10초 초과 시 블록 표시. 앱 크래시 없음".
 * PREVIEW-05 ③ 서버 og 이미지(개방형) / RULE-01 폐쇄형은 블록.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { Thumbnail } from '../components/thumbnail';

// 썸네일은 장식용이라 스크린리더에서 숨긴다(aria-hidden) → 숨김 요소까지 찾는다
const hidden = { includeHiddenElements: true };

const youtube = {
  url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  platform: 'youtube',
  is_closed: false,
  og_image_url: 'https://i.ytimg.com/vi/dQw4w9WgXcQ/maxresdefault.jpg',
};

describe('PREVIEW-03·05 썸네일 표시', () => {
  afterEach(() => jest.useRealTimers());

  it('개방형 og 이미지가 있으면 이미지를 그린다', async () => {
    await render(<Thumbnail item={youtube} variant="card" />);
    expect(screen.getByTestId('thumbnail-image', hidden)).toBeOnTheScreen();
    expect(screen.queryByTestId('thumbnail-block', hidden)).toBeNull();
  });

  it('이미지 로드에 실패하면 플랫폼 블록(플랫폼명)으로 바뀐다', async () => {
    await render(<Thumbnail item={youtube} variant="card" />);
    await fireEvent(screen.getByTestId('thumbnail-image', hidden), 'error', { nativeEvent: { error: 'HTTP 403' } });
    expect(screen.getByTestId('thumbnail-block', hidden)).toHaveTextContent('YouTube');
    expect(screen.queryByTestId('thumbnail-image', hidden)).toBeNull();
  });

  it('10초 안에 뜨지 않으면 블록, 9.999초에는 아직 이미지', async () => {
    jest.useFakeTimers();
    await render(<Thumbnail item={youtube} variant="detail" />);
    await act(async () => jest.advanceTimersByTime(9_999));
    expect(screen.getByTestId('thumbnail-image', hidden)).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(1));
    expect(screen.getByTestId('thumbnail-block', hidden)).toHaveTextContent('YouTube');
  });

  it('10초 안에 뜨면 시간이 지나도 이미지를 유지한다', async () => {
    jest.useFakeTimers();
    await render(<Thumbnail item={youtube} variant="card" />);
    await fireEvent(screen.getByTestId('thumbnail-image', hidden), 'load', { nativeEvent: { cacheType: 'none', source: { url: youtube.og_image_url, width: 1280, height: 720, mediaType: 'image/jpeg' } } });
    await act(async () => jest.advanceTimersByTime(20_000));
    expect(screen.getByTestId('thumbnail-image', hidden)).toBeOnTheScreen();
  });

  it('스크린리더에는 보이지 않는다 (카드 글자에 플랫폼명이 이미 있음)', async () => {
    await render(<Thumbnail item={youtube} variant="card" />);
    expect(screen.queryByTestId('thumbnail-image')).toBeNull();
  });

  it('og 이미지가 없으면 처음부터 블록', async () => {
    await render(<Thumbnail item={{ ...youtube, og_image_url: null }} variant="card" />);
    expect(screen.getByTestId('thumbnail-block', hidden)).toHaveTextContent('YouTube');
  });

  it('RULE-01: 폐쇄형(Instagram)은 og 값이 섞여 들어와도 블록', async () => {
    await render(
      <Thumbnail
        item={{ url: 'https://www.instagram.com/reel/C9xR2mKp7Ab/', platform: 'instagram', is_closed: true, og_image_url: 'https://x.example/a.jpg' }}
        variant="card"
      />,
    );
    expect(screen.getByTestId('thumbnail-block', hidden)).toHaveTextContent('Instagram');
  });

  it('이미지 주소가 바뀌면(새 og 값) 다시 이미지를 시도한다', async () => {
    const { rerender } = await render(<Thumbnail item={youtube} variant="card" />);
    await fireEvent(screen.getByTestId('thumbnail-image', hidden), 'error', { nativeEvent: { error: 'HTTP 403' } });
    expect(screen.getByTestId('thumbnail-block', hidden)).toBeOnTheScreen();
    await rerender(<Thumbnail item={{ ...youtube, og_image_url: 'https://i.ytimg.com/vi/other/hq.jpg' }} variant="card" />);
    expect(screen.getByTestId('thumbnail-image', hidden)).toBeOnTheScreen();
  });
});

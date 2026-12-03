import { ScrollViewStyleReset, useServerDocumentContext } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/**
 * 웹 정적 렌더링용 HTML 셸 (웹 전용, 네이티브에서는 쓰이지 않음).
 * SDK 58 스트리밍 렌더러는 앱 번들 <script>·CSS를 headNodes/bodyNodes로 넘긴다 — 빠뜨리면 JS가 로드되지 않는다.
 */
export default function Root({ children }: PropsWithChildren) {
  const { htmlAttributes, bodyAttributes, headNodes, bodyNodes } = useServerDocumentContext();
  return (
    <html lang="ko" {...htmlAttributes}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no, viewport-fit=cover"
        />
        <meta name="description" content="SNS에 저장한 게시물을 모아 두고, 언제든 다시 꺼내 보는 두고두고(Dugodugo)" />
        <meta property="og:title" content="두고두고" />
        <meta property="og:description" content="흩어진 SNS 저장을 한곳에, 함께 갈 사람과 같이 골라요" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <link rel="apple-touch-icon" href="/icons/icon-192.png" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        {/* 서비스 글꼴 Pretendard(OFL): 화면에 쓰인 글자 범위의 조각 파일만 받는다(unicode-range) */}
        <link rel="stylesheet" href="/fonts/pretendard-1.3.9/pretendardvariable-dynamic-subset.css" />
        <style dangerouslySetInnerHTML={{ __html: `body { font-family: 'Pretendard Variable', Pretendard, -apple-system, BlinkMacSystemFont, system-ui, 'Apple SD Gothic Neo', 'Noto Sans KR', 'Malgun Gothic', sans-serif; }` }} />
        <ScrollViewStyleReset />
        <script dangerouslySetInnerHTML={{ __html: registerServiceWorker }} />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}

const registerServiceWorker = `
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js'); });
}`;

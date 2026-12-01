/**
 * PREVIEW-02 기기 미리보기 (폐쇄형 + 개방형 실패 시). 결과 이미지는 기기 캐시(최대 200MB, LRU)에만 두고 서버로 보내지 않는다 (RULE-03).
 *
 * - 웹: 브라우저는 CORS 때문에 다른 사이트 HTML을 읽을 수 없어 **불가** (web-mvp.md PREVIEW-02). 서버 프록시로 우회하지 않는다(RULE-01·03).
 *   → 썸네일은 og 이미지(개방형) 또는 플랫폼 블록.
 * - 네이티브: `modules/link-preview`(iOS LPMetadataProvider / Android OkHttp + og 파싱) 착수 시 이 함수를 채운다.
 *
 * 반환: 기기에 캐시된 미리보기 이미지 URI. 아직 없거나 지원하지 않으면 null.
 */
export function useDevicePreview(_url: string | null, _isClosed: boolean): string | null {
  return null;
}

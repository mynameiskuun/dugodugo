/**
 * PREVIEW-05 카드 썸네일 우선순위, PREVIEW-03 실패 대체 화면(플랫폼 색 블록 + 플랫폼명). 순수 함수.
 */
import { platformLabel } from '@/features/items/platform-label';
import type { Platform } from '@/lib/normalize';

export type ThumbnailSource = 'shot' | 'device' | 'og';
export type ThumbnailChoice = { kind: 'image'; uri: string; source: ThumbnailSource } | { kind: 'block' };

/**
 * ① 첫 번째 스크린샷 ② 기기 미리보기 이미지 ③ 서버 og 이미지(개방형만) ④ 플랫폼 블록.
 * 스크린샷(M5: 서명 URL, 업로드 전이면 blob: 기기 이미지) → 기기 미리보기(네이티브만, 웹은 CORS로 불가) → og → 블록.
 */
export function pickThumbnail({
  firstShotUri,
  devicePreviewUri,
  ogImageUrl,
  isClosed,
}: {
  firstShotUri?: string | null;
  devicePreviewUri?: string | null;
  ogImageUrl?: string | null;
  isClosed: boolean;
}): ThumbnailChoice {
  if (firstShotUri && /^(https?:|blob:|file:|data:image\/)/i.test(firstShotUri)) return { kind: 'image', uri: firstShotUri, source: 'shot' };
  if (devicePreviewUri) return { kind: 'image', uri: devicePreviewUri, source: 'device' };
  // 폐쇄형에는 og 값이 있을 수 없다(DB 제약). 값이 섞여 들어와도 쓰지 않는다 (RULE-01)
  if (ogImageUrl && !isClosed && /^https?:\/\//i.test(ogImageUrl)) return { kind: 'image', uri: ogImageUrl, source: 'og' };
  return { kind: 'block' };
}

/** 플랫폼 대표 색 (글자는 흰색) */
const COLORS: Record<Platform, string> = {
  instagram: '#C13584',
  threads: '#101010',
  facebook: '#1877F2',
  tiktok: '#111111',
  x: '#0F1419',
  linkedin: '#0A66C2',
  youtube: '#E00000',
  naver_blog: '#03A94D',
  tistory: '#E0531F',
  brunch: '#2B2B2B',
  coupang: '#D7261E',
  musinsa: '#000000',
  web: '#5B6472',
};
const NO_LINK = { label: '메모', color: '#5B6472' };

/** PREVIEW-03: 플랫폼 블록. 링크 없는 아이템(공유받은 텍스트만)은 "메모" */
export function platformBlock(platform: string | null): { label: string; color: string } {
  if (!platform) return NO_LINK;
  return { label: platformLabel(platform) ?? platform, color: COLORS[platform as Platform] ?? COLORS.web };
}

/** PREVIEW-03: 이미지가 이 시간 안에 뜨지 않으면 블록으로 바꾼다 */
export const THUMBNAIL_TIMEOUT_MS = 10_000;

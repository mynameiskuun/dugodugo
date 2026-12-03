/**
 * CLIP-01·02·04 클립보드 링크 (순수 함수). 웹은 자동 감지 불가(읽을 때마다 권한 팝업) → 사용자가 버튼을 누를 때만 읽는다 (web-mvp 1장).
 */
import { platformLabel } from '@/features/items/platform-label';
import { analyzeUrl, type AnalyzedShare } from '@/lib/normalize';

export type ClipOffer = { link: AnalyzedShare & { url: string }; label: string };

/** 클립보드 글자 → 저장할 링크. 링크가 없으면 null */
export function clipOffer(text: string | null | undefined): ClipOffer | null {
  if (!text?.trim()) return null;
  const link = analyzeUrl(text);
  if (!link.url) return null;
  return { link: link as ClipOffer['link'], label: platformLabel(link.platform) ?? '웹' };
}

/** 부록 B "복사한 {플랫폼} 링크를 저장할까요?" */
export const clipBannerText = (label: string) => `복사한 ${label} 링크를 저장할까요?`;
export const CLIP_NO_LINK = '복사한 내용에 링크가 없어요';
export const CLIP_READ_FAILED = '클립보드를 읽지 못했어요. 링크 추가 화면에서 붙여넣어 주세요';

/** CLIP-04 링크 연결: 링크 없는 아이템에 넣을 값 (정규화·플랫폼 판별 NORM-01~04) */
export function linkPatchFrom(offer: ClipOffer) {
  return {
    url: offer.link.url,
    url_raw: offer.link.urlRaw,
    platform: offer.link.platform,
    is_closed: offer.link.isClosed,
  };
}

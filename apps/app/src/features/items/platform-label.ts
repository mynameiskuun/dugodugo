import type { Platform } from '@/lib/normalize';

const LABELS: Record<Platform, string> = {
  instagram: 'Instagram',
  threads: 'Threads',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  x: 'X',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  naver_blog: '네이버 블로그',
  tistory: '티스토리',
  brunch: '브런치',
  coupang: '쿠팡',
  musinsa: '무신사',
  web: '웹',
};

export function platformLabel(platform: string | null): string | null {
  if (!platform) return null;
  return LABELS[platform as Platform] ?? platform;
}

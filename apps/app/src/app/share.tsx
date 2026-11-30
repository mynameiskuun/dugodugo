import { useLocalSearchParams } from 'expo-router';

import { PlaceholderScreen } from '@/components/placeholder-screen';
import { extractUrl } from '@/lib/normalize';

/**
 * PWA 공유 대상(Web Share Target) 진입점 — Android Chrome에 설치된 PWA의 공유 시트에서 들어온다.
 * manifest의 share_target이 GET /share?title&text&url 로 보낸다. S-INPUT은 M3에서 구현.
 */
export default function ShareScreen() {
  const { title, text, url } = useLocalSearchParams<{ title?: string; text?: string; url?: string }>();
  const shared = extractUrl([url, text, title].filter(Boolean).join(' '));
  return (
    <PlaceholderScreen
      screenId="S-INPUT (share target)"
      title={shared.url ?? '공유 받은 링크 없음'}
      milestone="M3"
    />
  );
}

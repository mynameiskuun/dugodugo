/**
 * M9-2 온보딩 규칙 (플랫폼 무관).
 * - SET-03: 첫 실행 사용 안내 — 3장 이내, 건너뛰기 가능. Android는 공유 목록에서 두고두고를 길게 눌러 고정하는 방법
 * - SET-04: 알림 권한은 앱을 열자마자 묻지 않고, 첫 저장 직후 설명 화면을 거쳐 묻는다
 */
import type { PushState } from '@/lib/web-push-rules';

export type GuideEnv = { os: 'android' | 'ios' | 'other'; standalone: boolean };
export type GuidePage = { key: 'install' | 'share' | 'add'; title: string; body: string };

export const guideSeenKey = (userId: string) => `moa.guide-seen.${userId}`;
export const pushPrimerSeenKey = (userId: string) => `moa.push-primer-seen.${userId}`;

/** SET-03 사용 안내 페이지 (최대 3장). 이미 홈 화면 앱으로 실행 중이면 설치 안내는 뺀다 */
export function guidePages(env: GuideEnv): GuidePage[] {
  const pages: GuidePage[] = [];
  if (!env.standalone) {
    pages.push({
      key: 'install',
      title: '홈 화면에 두고두고를 추가하세요',
      body:
        env.os === 'ios'
          ? 'Safari 아래쪽 공유 버튼 → "홈 화면에 추가"를 누르면 앱처럼 열리고 알림도 받을 수 있어요.'
          : env.os === 'android'
            ? 'Chrome 메뉴(⋮) → "앱 설치" 또는 "홈 화면에 추가"를 누르면 공유 목록에 두고두고가 나타나요.'
            : '모바일 브라우저에서 홈 화면에 추가하면 앱처럼 쓸 수 있어요.',
    });
  }
  pages.push(
    env.os === 'android'
      ? {
          key: 'share',
          title: 'SNS에서 공유 → 두고두고',
          body: '인스타그램·스레드 등에서 공유를 누르고 목록에서 두고두고를 고르세요. 두고두고 아이콘을 길게 눌러 고정하면 다음부터 맨 앞에 보여요.',
        }
      : {
          key: 'share',
          title: '링크를 복사해 붙여넣기',
          body: 'SNS에서 "링크 복사"를 누른 뒤 두고두고 보관함의 [복사한 링크 저장]이나 [+ 링크 추가]로 저장하세요.',
        },
    {
      key: 'add',
      title: '스크린샷도 저장할 수 있어요',
      body: '보관함 위쪽 [+ 스크린샷]으로 올리세요. 이미지 속 글자는 기기에서 읽어 검색에 쓰여요.',
    },
  );
  return pages.slice(0, 3);
}

/** SET-04: 설명 화면을 띄울지 — 아직 묻지 않은 상태(default)이고 이 사용자가 설명을 본 적이 없을 때만 */
export function shouldShowPushPrimer(pushState: PushState, seen: boolean): boolean {
  return pushState === 'default' && !seen;
}

export const PUSH_PRIMER_TEXT = {
  title: '저장한 게시물, 잊지 않게 알려 드릴까요?',
  message: '정해 둔 날 오전 9시와 공유 노트에 새 활동이 있을 때 알림을 보내요. 다음 화면에서 브라우저가 알림 허용을 물어요.',
  confirm: '알림 켜기',
  cancel: '나중에',
} as const;

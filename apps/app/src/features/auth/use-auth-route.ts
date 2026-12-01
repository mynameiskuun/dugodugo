import { useMyProfile } from './profile-api';
import { profileStateFrom, resolveAuthRoute, type AuthRoute } from './auth-route';
import { useSession } from './session';

/** 현재 로그인·프로필 상태로 정한 화면 그룹 (루트 레이아웃과 공유 수신 화면이 같이 쓴다) */
export function useAuthRoute(): { route: AuthRoute; userId: string | undefined; retryProfile: () => void } {
  const { session, ready } = useSession();
  const profile = useMyProfile(session?.user.id);
  const route = resolveAuthRoute({
    sessionReady: ready,
    signedIn: !!session,
    profile: profileStateFrom({ data: profile.data, isError: profile.isError }),
  });
  return { route, userId: session?.user.id, retryProfile: () => void profile.refetch() };
}

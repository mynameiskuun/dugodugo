/**
 * S-REM 저장 순서 (SET-04·REM-09): 아직 묻지 않았으면 이때 알림 권한을 묻고, **결과와 상관없이** 알림은 저장한다.
 * 권한 요청이 실패(예외)해도 저장은 막지 않는다. 화면(reminder-section.tsx)은 실제 권한 요청·저장 함수를 넣어 부른다.
 */
import type { PushState } from '@/lib/web-push-rules';

export async function saveWithPermission<T>(deps: {
  pushState: PushState;
  askPermission: () => Promise<PushState>;
  save: () => Promise<T>;
}): Promise<{ saved: T; pushState: PushState }> {
  let pushState = deps.pushState;
  if (pushState === 'default') {
    try {
      pushState = await deps.askPermission();
    } catch {
      pushState = 'default';
    }
  }
  return { saved: await deps.save(), pushState };
}

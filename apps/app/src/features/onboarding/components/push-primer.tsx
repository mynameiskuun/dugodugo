import { useState } from 'react';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { usePushState } from '@/features/reminders/reminders-api';
import { kvGetSync, kvSetSync } from '@/lib/kv-storage';
import { supabase } from '@/lib/supabase/client';
import { enablePush } from '@/lib/web-push';

import { PUSH_PRIMER_TEXT, pushPrimerSeenKey, shouldShowPushPrimer } from '../onboarding-rules';

/**
 * SET-04: 첫 저장 직후(저장 뒤 오는 보관함·상세 화면) 설명 화면 → [알림 켜기]를 눌러야 브라우저가 권한을 묻는다.
 * 한 사용자에게 한 번만. [나중에]를 골라도 알림 저장·마이페이지의 [알림 켜기]로 언제든 켤 수 있다.
 */
export function PushPrimer({ userId, ready = true }: { userId: string | undefined; /** 저장한 항목이 있고 다른 안내가 떠 있지 않을 때 */ ready?: boolean }) {
  const [pushState, setPushState] = usePushState();
  const [seen, setSeen] = useState(() => (userId ? kvGetSync(pushPrimerSeenKey(userId)) !== null : true));
  const visible = !!userId && ready && shouldShowPushPrimer(pushState, seen);

  function done() {
    if (userId) kvSetSync(pushPrimerSeenKey(userId), '1');
    setSeen(true);
  }

  return (
    <ConfirmDialog
      visible={visible}
      title={PUSH_PRIMER_TEXT.title}
      message={PUSH_PRIMER_TEXT.message}
      confirmLabel={PUSH_PRIMER_TEXT.confirm}
      cancelLabel={PUSH_PRIMER_TEXT.cancel}
      onConfirm={() => {
        done();
        if (userId) void enablePush(supabase, userId).then(setPushState);
      }}
      onCancel={done}
    />
  );
}

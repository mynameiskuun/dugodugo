/**
 * REM-09 "알림 권한 거부 시 … 알림 레코드는 저장하고 알림 탭에는 표시", SET-04 "권한 요청은 … 설명을 거쳐(사용자 동작에서) 요청".
 * 저장소는 가짜 대신 배열(결과 상태)로 확인한다.
 */
import type { PushState } from '@/lib/web-push-rules';

import { saveWithPermission } from '../save-flow';

function store() {
  const rows: string[] = [];
  return { rows, save: async () => (rows.push('reminder'), rows.length) };
}

describe('REM-09 알림 저장과 권한', () => {
  it.each<[PushState, PushState]>([
    ['default', 'denied'],
    ['default', 'granted'],
    ['default', 'default'], // 창을 닫음
  ])('처음(%s) 저장 → 권한 응답 %s여도 알림은 저장된다', async (before, answer) => {
    const s = store();
    const asked: PushState[] = [];
    const r = await saveWithPermission({ pushState: before, askPermission: async () => (asked.push(answer), answer), save: s.save });
    expect(s.rows).toEqual(['reminder']);
    expect(asked).toEqual([answer]);
    expect(r.pushState).toBe(answer);
  });

  it('권한 요청이 예외로 실패해도 알림은 저장되고 상태는 default로 남는다', async () => {
    const s = store();
    const r = await saveWithPermission({
      pushState: 'default',
      askPermission: async () => {
        throw new Error('NotAllowedError');
      },
      save: s.save,
    });
    expect(s.rows).toEqual(['reminder']);
    expect(r.pushState).toBe('default');
  });

  it.each<PushState>(['denied', 'granted', 'needs_install', 'unsupported', 'unconfigured'])(
    '이미 %s이면 다시 묻지 않고 저장만',
    async (state) => {
      const s = store();
      const asked: PushState[] = [];
      const r = await saveWithPermission({ pushState: state, askPermission: async () => (asked.push('granted'), 'granted'), save: s.save });
      expect(asked).toEqual([]);
      expect(s.rows).toEqual(['reminder']);
      expect(r.pushState).toBe(state);
    },
  );

  it('저장이 실패하면 그 오류를 그대로 낸다 (화면이 문구로 보여 준다)', async () => {
    await expect(
      saveWithPermission({
        pushState: 'granted',
        askPermission: async () => 'granted',
        save: async () => {
          throw new Error('REMINDER_IN_PAST');
        },
      }),
    ).rejects.toThrow('REMINDER_IN_PAST');
  });
});

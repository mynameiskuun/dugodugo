// REM-03·04 게시물 알림 + NOTE-10 노트 활동 푸시 발송 (PRD 9장 dispatch_reminders·dispatch_note_activity_push를 하나로).
// pg_cron(1분) → public.run_dispatch() → pg_net POST → 이 함수. 사용자 JWT가 없는 서버 간 호출이라 verify_jwt=false,
// 대신 Vault에 둔 비밀값(x-dispatch-secret 헤더)이 DISPATCH_SECRET과 같아야 한다.
//
// 순서: (설정 확인) → claim_due_reminders / claim_note_pushes (발송 기록을 먼저 남겨 1회만, REM-04)
//       → 받는 사람의 웹 푸시 구독(push_tokens) → 암호화·VAPID 서명해 푸시 서비스로 POST
//       → 404·410이면 구독 삭제, 한 곳이라도 받았으면 reminder_deliveries.sent_at 기록.
// 구독이 없거나 모두 실패해도 발송 기록은 남는다 → 알림 탭 "받은 알림"에는 보인다 (REM-09).
// SET-02로 그 종류를 끈 사용자에게는 푸시만 보내지 않는다.
// RULE-01: 푸시 서비스(FCM·Mozilla·Apple) 주소로만 보낸다 — SNS에는 요청하지 않는다.
import { noteActivityMessage, reminderMessage, type DueReminder, type NoteBundle, type PushMessage } from '../_shared/notification-text.ts';
import { isPushServiceEndpoint, sendWebPush, type SendResult, type VapidKeys, type WebCryptoLike } from '../_shared/web-push.ts';

type Token = { user_id: string; token: string; p256dh: string; auth: string };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** 길이가 같을 때 끝까지 비교 (비밀값 비교 시간으로 앞자리를 맞혀 가지 못하게) */
function sameSecret(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  if (x.length !== y.length) return false;
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}


Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'POST만 지원합니다' } }, 405);

  const env = (k: string) => Deno.env.get(k) ?? '';
  const secret = env('DISPATCH_SECRET');
  const supabaseUrl = env('SUPABASE_URL');
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const vapid: VapidKeys = {
    publicKey: env('VAPID_PUBLIC_KEY'),
    privateKey: env('VAPID_PRIVATE_KEY'),
    subject: env('VAPID_SUBJECT'),
  };
  // 설정이 빠졌으면 클레임 전에 멈춘다 (먼저 가져가면 그 알림은 다시 안 나간다)
  if (!secret || !supabaseUrl || !serviceKey || !vapid.publicKey || !vapid.privateKey || !vapid.subject) {
    console.error(JSON.stringify({ fn: 'dispatch_notifications', error: '환경변수 없음 (DISPATCH_SECRET·VAPID_*·SUPABASE_*)' }));
    return json({ error: { code: 'SERVER_MISCONFIGURED', message: '서버 설정 오류' } }, 500);
  }
  if (!sameSecret(req.headers.get('x-dispatch-secret') ?? '', secret)) {
    return json({ error: { code: 'UNAUTHORIZED', message: '허용되지 않은 호출' } }, 401);
  }
  // 로컬 통합 테스트의 가짜 푸시 서버(http://host.docker.internal)만 예외 — 운영·스테이징에는 넣지 않는다
  const allowHttpHosts = env('PUSH_ALLOW_HTTP_ENDPOINTS') === 'true' ? ['host.docker.internal'] : [];

  const rest = async (path: string, init: { method?: string; body?: unknown; prefer?: string } = {}) => {
    const res = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
      method: init.method ?? 'GET',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        ...(init.prefer ? { Prefer: init.prefer } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path.split('?')[0]} → ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res.status === 204 ? null : res.json();
  };

  try {
    const reminders = (await rest('rpc/claim_due_reminders', { method: 'POST', body: { max_count: 200 } })) as (DueReminder & {
      user_id: string;
    })[];
    const notes = (await rest('rpc/claim_note_pushes', { method: 'POST', body: {} })) as (NoteBundle & { user_id: string })[];

    const userIds = [...new Set([...reminders.map((r) => r.user_id), ...notes.map((n) => n.user_id)])];
    const tokens: Token[] = userIds.length
      ? ((await rest(
          `push_tokens?select=user_id,token,p256dh,auth&platform=eq.web&p256dh=not.is.null&auth=not.is.null&user_id=in.(${userIds.join(',')})`,
        )) as Token[])
      : [];
    // SET-02 알림 종류별 끄기: 꺼진 종류는 푸시만 건너뛴다 (클레임은 이미 끝 — 알림 탭 기록은 남고, 다시 켜도 밀린 것을 몰아 보내지 않음)
    const prefs = new Map<string, { notify_reminders: boolean; notify_note_activity: boolean }>();
    if (userIds.length) {
      const rows = (await rest(`profiles?select=id,notify_reminders,notify_note_activity&id=in.(${userIds.join(',')})`)) as {
        id: string;
        notify_reminders: boolean;
        notify_note_activity: boolean;
      }[];
      for (const p of rows) prefs.set(p.id, p);
    }
    const wants = (userId: string, kind: 'notify_reminders' | 'notify_note_activity') => prefs.get(userId)?.[kind] !== false;
    const byUser = new Map<string, Token[]>();
    for (const t of tokens) {
      // RULE-01: 푸시 서비스가 아닌 주소(SNS·내부 주소 등)로는 요청하지 않는다
      if (!isPushServiceEndpoint(t.token, { allowHttpHosts })) continue;
      byUser.set(t.user_id, [...(byUser.get(t.user_id) ?? []), t]);
    }

    const counts = { sent: 0, gone: 0, failed: 0 };
    const goneTokens = new Map<string, Token>();
    const deps = { crypto: crypto as unknown as WebCryptoLike, fetch: fetch as never };

    /** 한 사람의 모든 구독으로 보낸다. 한 곳이라도 받았으면 true */
    const deliver = async (userId: string, msg: PushMessage, ttlSeconds: number) => {
      const results: SendResult[] = await Promise.all(
        (byUser.get(userId) ?? []).map(async (t) => {
          const r = await sendWebPush(deps, { endpoint: t.token, p256dh: t.p256dh, auth: t.auth }, msg, vapid, { ttlSeconds });
          counts[r.outcome] += 1;
          if (r.outcome === 'gone') goneTokens.set(`${t.user_id} ${t.token}`, t);
          if (r.outcome === 'failed') {
            // 주소(구독 토큰)는 남기지 않는다 — 푸시 서비스 호스트만
            console.error(JSON.stringify({ fn: 'dispatch_notifications', push_failed: r.status, host: new URL(t.token).host, detail: r.detail }));
          }
          return r;
        }),
      );
      return results.some((r) => r.outcome === 'sent');
    };

    const sentDeliveries: string[] = [];
    // 너무 많은 동시 연결을 피하려고 10건씩
    for (let i = 0; i < reminders.length; i += 10) {
      await Promise.all(
        reminders.slice(i, i + 10).map(async (r) => {
          if (!wants(r.user_id, 'notify_reminders')) return;
          if (await deliver(r.user_id, reminderMessage(r), 24 * 60 * 60)) sentDeliveries.push(r.delivery_id);
        }),
      );
    }
    for (let i = 0; i < notes.length; i += 10) {
      await Promise.all(
        notes
          .slice(i, i + 10)
          .filter((n) => wants(n.user_id, 'notify_note_activity'))
          .map((n) => deliver(n.user_id, noteActivityMessage(n), 6 * 60 * 60)),
      );
    }

    if (sentDeliveries.length) {
      await rest(`reminder_deliveries?id=in.(${sentDeliveries.join(',')})`, {
        method: 'PATCH',
        body: { sent_at: new Date().toISOString() },
        prefer: 'return=minimal',
      });
    }
    for (const t of goneTokens.values()) {
      await rest(`push_tokens?user_id=eq.${t.user_id}&token=eq.${encodeURIComponent(t.token)}`, {
        method: 'DELETE',
        prefer: 'return=minimal',
      });
    }

    const summary = { reminders: reminders.length, notes: notes.length, ...counts };
    if (reminders.length || notes.length) console.log(JSON.stringify({ fn: 'dispatch_notifications', ...summary }));
    return json(summary);
  } catch (e) {
    console.error(JSON.stringify({ fn: 'dispatch_notifications', error: e instanceof Error ? e.message : String(e) }));
    return json({ error: { code: 'DISPATCH_FAILED', message: '발송 중 오류' } }, 500);
  }
});

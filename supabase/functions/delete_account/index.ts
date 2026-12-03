// AUTH-04 계정 삭제 (PRD 9장 delete_account). 로그인한 사용자가 **자기 계정만** 지운다 — 요청 본문의 id는 쓰지 않는다.
// 순서: (1) DB 정리 RPC prepare_account_deletion — 소유 공유 노트는 가장 먼저 참여한 멤버에게 넘기고(없으면 삭제),
//       남의 노트에 담은 항목 삭제(2026-12-02 결정) (2) Storage의 스크린샷 파일(<사용자 id>/…)과
//       지워진 노트 항목의 노트 스크린샷(note-shots, 경로는 1이 돌려줌) 삭제
//       (3) auth 사용자 삭제 → profiles부터 아이템·알림·구독·댓글·좋아요·멤버십까지 연쇄 삭제.
// 어느 단계에서 실패해도 다시 부르면 이어서 끝난다(각 단계가 여러 번 실행돼도 안전). 30일 안 영구 삭제(AC)는 즉시 삭제로 충족.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SHOTS_BUCKET = 'shots';
const NOTE_SHOTS_BUCKET = 'note-shots';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** 요청한 사용자를 Auth 서버에 확인한다 (publishable key만 든 요청·만료 토큰은 거부) */
async function signedInUserId(req: Request, supabaseUrl: string, apikey: string): Promise<string | null> {
  const authorization = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/i.test(authorization)) return null;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey, Authorization: authorization } });
    if (!res.ok) return null;
    const user = (await res.json()) as { id?: unknown; role?: unknown };
    return typeof user.id === 'string' && user.role === 'authenticated' ? user.id : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'POST만 지원합니다' } }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!supabaseUrl || !anonKey || !serviceKey) {
    console.error(JSON.stringify({ fn: 'delete_account', error: 'SUPABASE_URL / ANON / SERVICE_ROLE 키 없음' }));
    return json({ error: { code: 'SERVER_MISCONFIGURED', message: '서버 설정 오류' } }, 500);
  }
  const userId = await signedInUserId(req, supabaseUrl, anonKey);
  if (!userId) return json({ error: { code: 'UNAUTHORIZED', message: '로그인이 필요합니다' } }, 401);

  const admin = (path: string, init: { method: string; body?: unknown }) =>
    fetch(`${supabaseUrl}${path}`, {
      method: init.method,
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  const ok = async (res: Response, step: string) => {
    if (!res.ok) throw new Error(`${step} → ${res.status} ${(await res.text()).slice(0, 200)}`);
    return res;
  };

  /** 이 사용자 폴더 아래 모든 파일 경로 (폴더는 id가 null) */
  async function listFiles(prefix: string): Promise<string[]> {
    const out: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const res = await ok(
        await admin(`/storage/v1/object/list/${SHOTS_BUCKET}`, { method: 'POST', body: { prefix, limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } } }),
        'storage list',
      );
      const entries = (await res.json()) as { name: string; id: string | null }[];
      for (const e of entries) {
        const path = `${prefix}/${e.name}`;
        if (e.id === null) out.push(...(await listFiles(path)));
        else out.push(path);
      }
      if (entries.length < 1000) return out;
    }
  }

  try {
    // (1) DB 정리
    const { note_shot_paths: notePaths = [], ...summary } = (await (
      await ok(await admin('/rest/v1/rpc/prepare_account_deletion', { method: 'POST', body: { p_user: userId } }), 'prepare_account_deletion')
    ).json()) as Record<string, number> & { note_shot_paths?: string[] };

    // (2) 스크린샷 파일 (DB 행은 3에서 연쇄 삭제되지만 Storage 파일은 SQL로 지울 수 없다)
    const files = await listFiles(userId);
    for (let i = 0; i < files.length; i += 1000) {
      await ok(await admin(`/storage/v1/object/${SHOTS_BUCKET}`, { method: 'DELETE', body: { prefixes: files.slice(i, i + 1000) } }), 'storage remove');
    }

    // (2-2) 노트 스크린샷 파일 — 행은 1에서 이미 지워졌다. 다시 부르면 경로가 비어 있으므로, 여기서 실패하면 파일만 남는다(로그로 확인)
    for (let i = 0; i < notePaths.length; i += 1000) {
      await ok(await admin(`/storage/v1/object/${NOTE_SHOTS_BUCKET}`, { method: 'DELETE', body: { prefixes: notePaths.slice(i, i + 1000) } }), 'note storage remove');
    }

    // (3) auth 사용자 삭제 → profiles 연쇄 삭제
    await ok(await admin(`/auth/v1/admin/users/${userId}`, { method: 'DELETE' }), 'auth delete');

    console.log(JSON.stringify({ fn: 'delete_account', outcome: 'deleted', ...summary, removed_files: files.length, removed_note_files: notePaths.length }));
    return json({ ok: true, ...summary, removed_files: files.length, removed_note_files: notePaths.length });
  } catch (e) {
    console.error(JSON.stringify({ fn: 'delete_account', error: e instanceof Error ? e.message : String(e) }));
    return json({ error: { code: 'DELETE_FAILED', message: '계정을 삭제하지 못했어요. 다시 시도해 주세요' } }, 500);
  }
});

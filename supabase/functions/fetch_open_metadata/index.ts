// PREVIEW-01 Edge Function: 개방형 링크의 og:title·og:image·og:site_name 조회 (PRD 9장 `fetch_open_metadata`).
// 로그인한 사용자만 호출(verify_jwt + 함수 안에서 Auth 서버로 사용자 확인). 폐쇄형 도메인이면 요청 없이 {skipped:true} (RULE-01).
// 핵심 로직은 ../_shared/open-metadata.ts (앱 Jest로 단위 테스트).
import { fetchOpenMetadata, guardedFetch } from '../_shared/open-metadata.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** 오류 메시지 안의 주소를 호스트만 남기고 지운다 (Deno fetch 오류는 전체 주소를 포함한다). 길이도 제한 */
const redactUrls = (message: string) =>
  message.replace(/https?:\/\/[^\s)"']+/gi, (u) => `<${hostOf(u) ?? 'url'}>`).slice(0, 300);

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
};

/**
 * 로그인한 사용자인지 Auth 서버에 확인한다.
 * verify_jwt만으로는 부족하다: 새 API 키 체계에서는 publishable key(anon)로 부른 요청도 게이트웨이를 통과한다.
 */
async function isSignedInUser(req: Request, supabaseUrl: string, apikey: string): Promise<boolean> {
  const authorization = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+/i.test(authorization)) return false;
  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey, Authorization: authorization } });
    if (!res.ok) return false;
    const user = (await res.json()) as { id?: unknown; role?: unknown };
    return typeof user.id === 'string' && user.role === 'authenticated';
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: { code: 'METHOD_NOT_ALLOWED', message: 'POST만 지원합니다' } }, 405);
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const apikey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !apikey) {
    // 서버 설정 오류는 401과 구분한다 (앱은 5xx를 재시도하고, 운영 로그에 남는다)
    console.error(JSON.stringify({ fn: 'fetch_open_metadata', error: 'SUPABASE_URL / SUPABASE_ANON_KEY 없음' }));
    return json({ error: { code: 'SERVER_MISCONFIGURED', message: '서버 설정 오류' } }, 500);
  }
  if (!(await isSignedInUser(req, supabaseUrl, apikey))) {
    return json({ error: { code: 'UNAUTHORIZED', message: '로그인이 필요합니다' } }, 401);
  }

  let url: unknown;
  try {
    ({ url } = await req.json());
  } catch {
    url = undefined;
  }
  if (typeof url !== 'string' || !url.trim() || url.length > 2048) {
    return json({ error: { code: 'INVALID_URL', message: 'url이 필요합니다' } }, 400);
  }

  const host = hostOf(url);
  const result = await fetchOpenMetadata(url, {
    // 실제로 나간 요청의 호스트를 모두 남긴다 → 폐쇄형 요청 0건을 로그로 확인 (blocked:true가 보이면 버그)
    fetch: guardedFetch(fetch, ({ host: requested, blocked }) =>
      console.log(JSON.stringify({ fn: 'fetch_open_metadata', request: requested, blocked })),
    ),
    onError: (stage, e) =>
      console.error(JSON.stringify({ fn: 'fetch_open_metadata', host, stage, error: redactUrls(e instanceof Error ? `${e.name}: ${e.message}` : String(e)) })),
  });
  // 로그에는 호스트와 결과 종류만 남긴다 (사용자가 저장한 전체 주소는 남기지 않음). M4 완료 기준 "폐쇄형 요청 0건" 확인용
  const outcome = 'skipped' in result ? `skipped:${result.reason}` : (result.failed ?? 'ok');
  console.log(JSON.stringify({ fn: 'fetch_open_metadata', host, outcome }));
  return json(result);
});

/**
 * 개발 전용 테스트 로그인 노출 규칙. 운영(클라우드) Supabase에 비밀번호 로그인 버튼이 생기면 안 된다.
 * 계정은 supabase/seed.sql (로컬에만 적용), 비밀번호는 pnpm env:local 이 .env.local 에 넣는다.
 */

/** 로컬·사설망 주소의 Supabase인지 (localhost, 127.x, ::1, 10.x, 172.16~31.x, 192.168.x, *.local) */
export function isLocalSupabaseUrl(url: string | undefined): boolean {
  if (!url) return false;
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  if (host === 'localhost' || host === '::1' || host.endsWith('.local')) return true;
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

/** 개발 빌드 + 로컬 Supabase + 비밀번호 설정이 모두 있을 때만 */
export function devLoginAvailable({ isDev, url, password }: { isDev: boolean; url?: string; password?: string }): boolean {
  return isDev && !!password && isLocalSupabaseUrl(url);
}

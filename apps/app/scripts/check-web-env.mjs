#!/usr/bin/env node
// 웹 빌드(build:web) 전에 실행: 번들에 그대로 공개되는 EXPO_PUBLIC_* 값을 검사한다. 값 자체는 출력하지 않는다.
//
// Vercel 빌드(VERCEL=1)에서는 .env 파일이 없으므로(gitignore) 프로세스 환경변수가 곧 배포 값이다:
//   - EXPO_PUBLIC_SUPABASE_URL / _ANON_KEY 필수, URL은 https 이고 로컬·사설망이 아니어야 한다
//   - 개발용 테스트 로그인 비밀번호(EXPO_PUBLIC_DEV_LOGIN_PASSWORD)가 없어야 한다
// 어디서든: 키 자리에 secret / service_role 키가 들어가면 실패.
// M8 웹 푸시: EXPO_PUBLIC_VAPID_PUBLIC_KEY 는 공개키(65바이트)여야 한다 — 비밀키(32바이트)를 넣으면 실패.
//   Vercel에서 없으면 경고만(빌드는 됨, 앱은 "알림 서버가 준비되지 않았어요"로 안내).
// 로컬 빌드는 Expo가 .env.local 을 직접 읽으므로 프로세스 환경변수에 없는 값은 검사하지 않는다.

const env = process.env;
const onVercel = !!env.VERCEL;
const url = env.EXPO_PUBLIC_SUPABASE_URL;
const key = env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const errors = [];
const warnings = [];
const vapid = env.EXPO_PUBLIC_VAPID_PUBLIC_KEY;

if (vapid) {
  const bytes = /^[A-Za-z0-9_-]+$/.test(vapid) ? Buffer.from(vapid, 'base64url') : null;
  if (!bytes || bytes.length !== 65 || bytes[0] !== 4) {
    errors.push(
      'EXPO_PUBLIC_VAPID_PUBLIC_KEY 가 VAPID 공개키(base64url 65바이트) 형식이 아닙니다.' +
        (bytes && bytes.length === 32 ? ' 비밀키를 넣은 것 같습니다 — 비밀키는 Supabase 시크릿에만 둡니다.' : ''),
    );
  }
} else if (onVercel) {
  warnings.push('EXPO_PUBLIC_VAPID_PUBLIC_KEY 가 없습니다 — 웹 푸시 알림을 켤 수 없습니다 (docs/deploy-staging.md).');
}

if (key && isSecretKey(key)) {
  errors.push('EXPO_PUBLIC_SUPABASE_ANON_KEY 에 secret / service_role 키가 들어 있습니다. Publishable key(sb_publishable_...)를 넣으세요.');
}

if (onVercel) {
  if (!url) errors.push('EXPO_PUBLIC_SUPABASE_URL 이 없습니다 (Vercel 환경변수).');
  if (!key) errors.push('EXPO_PUBLIC_SUPABASE_ANON_KEY 가 없습니다 (Vercel 환경변수).');
  if (url) {
    let parsed = null;
    try {
      parsed = new URL(url);
    } catch {
      errors.push('EXPO_PUBLIC_SUPABASE_URL 형식이 올바르지 않습니다.');
    }
    if (parsed && parsed.protocol !== 'https:') errors.push('EXPO_PUBLIC_SUPABASE_URL 은 https 여야 합니다.');
    if (parsed && isLocalHost(parsed.hostname)) {
      errors.push('EXPO_PUBLIC_SUPABASE_URL 이 로컬·사설망 주소입니다. 스테이징/운영 Supabase 주소를 넣으세요.');
    }
  }
  if (env.EXPO_PUBLIC_DEV_LOGIN_PASSWORD) {
    errors.push('EXPO_PUBLIC_DEV_LOGIN_PASSWORD 는 로컬 개발 전용입니다. Vercel 환경변수에서 지우세요.');
  }
}

for (const w of warnings) console.warn(`경고: ${w}`);
if (errors.length) {
  console.error('웹 빌드 환경변수 검사 실패:\n- ' + errors.join('\n- '));
  process.exit(1);
}
console.log(`웹 빌드 환경변수 확인: OK${onVercel ? ' (Vercel)' : ''}`);

function isLocalHost(host) {
  const h = host.replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h === '::1' || h.endsWith('.local')) return true;
  const m = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

function isSecretKey(k) {
  if (k.startsWith('sb_secret_')) return true;
  const payload = k.split('.')[1];
  if (!payload) return false;
  try {
    return JSON.parse(Buffer.from(payload, 'base64url').toString()).role === 'service_role';
  } catch {
    return false;
  }
}

#!/usr/bin/env node
// 로컬 Supabase 스택(`pnpm db:start`)의 접속 정보로 apps/app/.env.local 을 생성한다.
// Expo는 .env.local 을 .env 보다 우선해 읽으므로, 로컬 개발은 항상 이 프로필을 따른다.
// 공개용 키(publishable, 없으면 anon)만 쓴다. secret / service_role 키는 절대 기록하지 않는다.
//
// --lan: URL을 이 PC의 사설망 IP로 바꾼다 (같은 Wi-Fi의 휴대폰에서 http://<IP>:8081 로 테스트할 때).
//        휴대폰에서 127.0.0.1은 휴대폰 자신이므로 PC IP가 필요하다.
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'apps', 'app', '.env.local');

// shell: true 일 때 인자 배열을 넘기면 DEP0190 경고 → 고정 문자열 명령으로 실행
const res = spawnSync('pnpm exec supabase status -o json', {
  cwd: root,
  encoding: 'utf8',
  shell: true, // Windows에서 pnpm.cmd 실행
});

const out = res.stdout ?? '';
const start = out.indexOf('{');
const end = out.lastIndexOf('}');
if (res.status !== 0 || start < 0 || end < start) {
  console.error(res.stderr || out);
  console.error('\n로컬 Supabase가 실행 중이 아닙니다. Docker Desktop을 켠 뒤 `pnpm db:start`를 먼저 실행하세요.');
  process.exit(1);
}

const status = JSON.parse(out.slice(start, end + 1));
const lan = process.argv.includes('--lan');
let url = status.API_URL;
if (lan && url) {
  const ip = lanIp();
  if (!ip) {
    console.error('사설망(192.168.x / 10.x / 172.16~31.x) IPv4 주소를 찾지 못했습니다. Wi-Fi 연결을 확인하세요.');
    process.exit(1);
  }
  const u = new URL(url);
  u.hostname = ip;
  url = u.toString().replace(/\/$/, '');
}
const key = status.PUBLISHABLE_KEY || status.ANON_KEY;

if (!url || !key) {
  console.error('supabase status 출력에 API_URL / PUBLISHABLE_KEY(ANON_KEY)가 없습니다.');
  process.exit(1);
}
if (isSecretKey(key)) {
  console.error('공개용이 아닌 키(secret / service_role)가 감지되어 중단합니다.');
  process.exit(1);
}

const push = ensureLocalPushEnv();

writeFileSync(
  target,
  [
    '# pnpm env:local 로 자동 생성 — 로컬 Supabase 전용 (커밋 금지, 직접 수정하지 말 것)',
    '# 다시 만들기: pnpm db:start (또는 스택이 떠 있으면 pnpm env:local)',
    `EXPO_PUBLIC_SUPABASE_URL=${url}`,
    `EXPO_PUBLIC_SUPABASE_ANON_KEY=${key}`,
    '# 개발 모드 로그인 화면의 "테스트 계정으로 로그인"용 (supabase/seed.sql 계정의 로컬 테스트 비밀번호)',
    'EXPO_PUBLIC_DEV_LOGIN_PASSWORD=moa-dev-password',
    '# M8 웹 푸시 구독용 VAPID 공개키 (비밀키는 supabase/functions/.env 에만)',
    `EXPO_PUBLIC_VAPID_PUBLIC_KEY=${push.publicKey}`,
    '',
  ].join('\n'),
);
console.log(`apps/app/.env.local 생성: ${url} (${key.startsWith('sb_publishable_') ? 'publishable' : 'anon'} key)`);
if (push.created) {
  console.log(
    'supabase/functions/.env 에 로컬 VAPID 키를 새로 만들었습니다 (값은 출력하지 않음).\n' +
      'Edge Function이 이 값을 읽으려면 한 번 다시 띄우세요: pnpm db:stop && pnpm db:start',
  );
}

/**
 * M8 웹 푸시(로컬): supabase/functions/.env 에 VAPID 키쌍·발송 비밀값이 없으면 만든다. 있으면 그대로 둔다(구독이 깨지지 않게).
 * - 로컬 Supabase는 이 파일을 Edge Function 환경변수로 넣는다 (스택을 띄울 때 읽음).
 * - DISPATCH_SECRET은 로컬 테스트 값 — supabase/seed.sql 의 Vault 값(moa_dispatch_secret)과 같아야 한다.
 * - 운영·스테이징 키는 따로 만든다 (docs/deploy-staging.md). 이 파일은 커밋하지 않는다(.gitignore의 .env).
 */
function ensureLocalPushEnv() {
  const file = join(root, 'supabase', 'functions', '.env');
  const lines = existsSync(file) ? readFileSync(file, 'utf8').split(/\r?\n/) : [];
  const env = new Map();
  for (const line of lines) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m) env.set(m[1], m[2]);
  }
  let created = false;
  if (!env.get('VAPID_PUBLIC_KEY') || !env.get('VAPID_PRIVATE_KEY')) {
    // P-256 키쌍: 공개키 = 0x04‖x‖y (65바이트), 비밀키 = d (32바이트), 둘 다 base64url — 브라우저 applicationServerKey 형식
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pub = publicKey.export({ format: 'jwk' });
    const priv = privateKey.export({ format: 'jwk' });
    const raw = Buffer.concat([Buffer.from([4]), Buffer.from(pub.x, 'base64url'), Buffer.from(pub.y, 'base64url')]);
    env.set('VAPID_PUBLIC_KEY', raw.toString('base64url'));
    env.set('VAPID_PRIVATE_KEY', priv.d);
    created = true;
  }
  if (!env.get('VAPID_SUBJECT')) env.set('VAPID_SUBJECT', 'mailto:dev@moa.test');
  if (!env.get('DISPATCH_SECRET')) env.set('DISPATCH_SECRET', 'local-dispatch-secret');
  // 통합 테스트의 가짜 푸시 서버(http://host.docker.internal:…)로 보내도록 허용 — 로컬 전용, 운영·스테이징에는 넣지 않는다
  if (!env.get('PUSH_ALLOW_HTTP_ENDPOINTS')) env.set('PUSH_ALLOW_HTTP_ENDPOINTS', 'true');
  const kept = lines.filter((l) => l.trim() && !/^([A-Z0-9_]+)=/.test(l));
  writeFileSync(
    file,
    [
      ...(kept.length ? kept : ['# 로컬 Edge Function 환경변수 — pnpm env:local 이 만든다 (커밋 금지)']),
      ...[...env].map(([k, v]) => `${k}=${v}`),
      '',
    ].join('\n'),
  );
  return { publicKey: env.get('VAPID_PUBLIC_KEY'), created };
}

function lanIp() {
  const isPrivate = (a) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a);
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    if (/vEthernet|WSL|docker|Loopback/i.test(name)) continue;
    const hit = (addrs ?? []).find((a) => a.family === 'IPv4' && !a.internal && isPrivate(a.address));
    if (hit) return hit.address;
  }
  return null;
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

#!/usr/bin/env node
// 로컬 Supabase 스택(`pnpm db:start`)의 접속 정보로 apps/app/.env.local 을 생성한다.
// Expo는 .env.local 을 .env 보다 우선해 읽으므로, 로컬 개발은 항상 이 프로필을 따른다.
// 공개용 키(publishable, 없으면 anon)만 쓴다. secret / service_role 키는 절대 기록하지 않는다.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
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
const url = status.API_URL;
const key = status.PUBLISHABLE_KEY || status.ANON_KEY;

if (!url || !key) {
  console.error('supabase status 출력에 API_URL / PUBLISHABLE_KEY(ANON_KEY)가 없습니다.');
  process.exit(1);
}
if (isSecretKey(key)) {
  console.error('공개용이 아닌 키(secret / service_role)가 감지되어 중단합니다.');
  process.exit(1);
}

writeFileSync(
  target,
  [
    '# pnpm env:local 로 자동 생성 — 로컬 Supabase 전용 (커밋 금지, 직접 수정하지 말 것)',
    '# 다시 만들기: pnpm db:start (또는 스택이 떠 있으면 pnpm env:local)',
    `EXPO_PUBLIC_SUPABASE_URL=${url}`,
    `EXPO_PUBLIC_SUPABASE_ANON_KEY=${key}`,
    '',
  ].join('\n'),
);
console.log(`apps/app/.env.local 생성: ${url} (${key.startsWith('sb_publishable_') ? 'publishable' : 'anon'} key)`);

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

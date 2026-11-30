#!/usr/bin/env node
// Stop 훅: 코드가 바뀌었을 때만 lint → typecheck → test 실행. 실패하면 종료를 막고(exit 2) 결과를 Claude에게 전달.
// 마지막 통과 시점의 변경 지문을 .claude/hooks/.last-pass 에 저장해, 변경이 없으면 건너뛴다.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const stampFile = join(root, '.claude', 'hooks', '.last-pass');
const WATCH = ['apps', 'supabase', 'package.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml'];

let input = {};
try {
  input = JSON.parse(readFileSync(0, 'utf8') || '{}');
} catch {}
// 훅이 이미 한 번 종료를 막아 이어진 턴이면 무한 반복 방지
if (input.stop_hook_active) process.exit(0);

function git(args) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return r.status === 0 ? r.stdout : '';
}

// 수정·추가(미추적 포함)·삭제된 파일 + 각 파일의 크기·수정시각으로 지문 생성
function fingerprint() {
  const list = git(['ls-files', '-m', '-o', '-d', '--exclude-standard', '--', ...WATCH])
    .split('\n')
    .filter(Boolean)
    .sort();
  const h = createHash('sha256');
  for (const f of list) {
    const p = join(root, f);
    h.update(f);
    if (existsSync(p)) {
      const s = statSync(p);
      h.update(`:${s.size}:${s.mtimeMs}`);
    } else {
      h.update(':deleted');
    }
  }
  return { count: list.length, hash: h.digest('hex') };
}

const fp = fingerprint();
if (fp.count === 0) process.exit(0);
if (existsSync(stampFile) && readFileSync(stampFile, 'utf8').trim() === fp.hash) process.exit(0);

for (const step of ['lint', 'typecheck', 'test']) {
  const r = spawnSync('pnpm', [step], { cwd: root, encoding: 'utf8', shell: true });
  if (r.status !== 0) {
    const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}`.trim().split('\n').slice(-60).join('\n');
    process.stderr.write(
      `[stop-checks] pnpm ${step} 실패 — 완료 전에 고쳐야 합니다. (테스트를 skip/삭제해서 통과시키지 말 것)\n\n${out}\n`,
    );
    process.exit(2);
  }
}

writeFileSync(stampFile, fp.hash);
process.exit(0);

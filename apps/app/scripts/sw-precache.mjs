#!/usr/bin/env node
// 웹 빌드(expo export) 후 실행: 서비스 워커가 설치 때 미리 받을 앱 셸 목록(dist/sw-precache.json)을 만들고,
// dist/sw.js 의 VERSION을 빌드 내용 해시로 바꿔 배포마다 서비스 워커가 갱신되게 한다 (SHARE-07 오프라인 실행).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const SKIP = new Set(['sw.js', 'sw-precache.json']);
const files = walk(dist)
  .map((p) => relative(dist, p).split(sep).join('/'))
  // ocr/: OCR 엔진·모델(약 16MB)은 설치 때 미리 받지 않는다 — 첫 OCR 때 받고 Tesseract가 IndexedDB에 캐시 (W-3)
  // fonts/: 글꼴 조각 92개(3MB)는 화면에 필요한 것만 받고 sw.js가 그때 캐시
  .filter((f) => !SKIP.has(f) && !f.endsWith('.map') && !f.startsWith('ocr/') && !f.startsWith('fonts/'))
  .sort();

/** 파일 경로 → 브라우저가 요청할 URL과 캐시 키 */
function entryOf(file) {
  const url = '/' + file.split('/').map(encodeURIComponent).join('/');
  if (!file.endsWith('.html')) return { url, key: url };
  // index.html → /, items/new.html → /items/new, items/[id].html → /items/[id] (sw.js가 동적 경로를 이 키로 찾음)
  const route = '/' + file.replace(/\.html$/, '').replace(/(^|\/)index$/, '');
  return { url, key: route === '/' ? '/' : route.replace(/\/$/, '') };
}

// _sitemap·+not-found 같은 개발용 페이지는 제외
const entries = files.filter((f) => !/(^|\/)(_sitemap|\+not-found)\.html$/.test(f)).map(entryOf);

const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(dist, f)));
const version = hash.digest('hex').slice(0, 12);

writeFileSync(join(dist, 'sw-precache.json'), JSON.stringify({ version, entries }));
const swPath = join(dist, 'sw.js');
const sw = readFileSync(swPath, 'utf8');
if (!sw.includes("const VERSION = 'dev';")) throw new Error('dist/sw.js에서 VERSION 자리를 찾지 못했습니다');
writeFileSync(swPath, sw.replace("const VERSION = 'dev';", `const VERSION = '${version}';`));
console.log(`sw-precache: ${entries.length}개 파일, version ${version}`);

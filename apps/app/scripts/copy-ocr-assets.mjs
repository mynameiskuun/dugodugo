#!/usr/bin/env node
// SHOT-04 웹 OCR: Tesseract.js 워커·엔진·한국어/영어 모델을 public/ocr/로 복사한다 (우리 도메인에서 제공 — 외부 CDN 요청 없음).
// 개발 서버(web)·웹 빌드(build:web) 전에 실행. public/ocr/는 git에 넣지 않는다(.gitignore) — 패키지 버전이 원본.
// 엔진은 LSTM 전용 변형만(OEM.LSTM_ONLY), 모델은 4.0.0_best_int(kor 1.5MB + eng 2.9MB, gzip).
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(app, 'public', 'ocr');
const require = createRequire(join(app, 'package.json'));
const pkgDir = (name, from = require) => dirname(from.resolve(`${name}/package.json`));

const tesseract = pkgDir('tesseract.js');
const core = pkgDir('tesseract.js-core', createRequire(join(tesseract, 'package.json')));
const kor = pkgDir('@tesseract.js-data/kor');
const eng = pkgDir('@tesseract.js-data/eng');

const files = [
  [join(tesseract, 'dist', 'worker.min.js'), 'worker.min.js'],
  ...['tesseract-core-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js', 'tesseract-core-relaxedsimd-lstm.wasm.js'].map((f) => [join(core, f), f]),
  [join(kor, '4.0.0_best_int', 'kor.traineddata.gz'), 'kor.traineddata.gz'],
  [join(eng, '4.0.0_best_int', 'eng.traineddata.gz'), 'eng.traineddata.gz'],
];

mkdirSync(out, { recursive: true });
let copied = 0;
for (const [src, name] of files) {
  if (!existsSync(src)) throw new Error(`OCR 파일이 없습니다: ${src} (pnpm install 확인)`);
  const dest = join(out, name);
  if (existsSync(dest) && statSync(dest).size === statSync(src).size) continue;
  copyFileSync(src, dest);
  copied += 1;
}
const version = JSON.parse(readFileSync(join(tesseract, 'package.json'), 'utf8')).version;
writeFileSync(join(out, 'VERSION'), `tesseract.js ${version}\n`);
console.log(`ocr-assets: ${files.length}개 중 ${copied}개 복사 → public/ocr (tesseract.js ${version})`);

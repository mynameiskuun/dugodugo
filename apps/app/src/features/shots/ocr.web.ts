/**
 * SHOT-04 웹 OCR: Tesseract.js(한국어+영어)를 브라우저 웹 워커에서 실행한다. 이미지는 기기 밖으로 나가지 않는다 (RULE-05).
 * - 엔진·모델은 우리 도메인 `/ocr/`에서 받는다(외부 CDN 요청 없음). 빌드 때 scripts/copy-ocr-assets.mjs가 복사.
 * - 첫 사용 때만 불러온다(W-3, 약 4.5MB 모델 + 4MB 엔진). 모델은 Tesseract가 IndexedDB에 캐시해 다음부터는 바로 쓴다.
 * - 엔진을 못 불러오면 OcrUnavailableError(실패 횟수에 넣지 않음), 이미지 인식 실패는 일반 오류.
 */
import type { Worker } from 'tesseract.js';

import { OcrUnavailableError } from './ocr-errors';

export const ocrSupported = true;
export const OCR_LANGS = ['kor', 'eng'] as const;

type TesseractModule = Pick<typeof import('tesseract.js'), 'createWorker' | 'OEM'>;

/** OCR 엔진. loader·origin을 바꿔 테스트한다 */
export function createOcr(load: () => Promise<TesseractModule>, origin: () => string) {
  let worker: Promise<Worker> | null = null;

  function getWorker(): Promise<Worker> {
    worker ??= (async () => {
      try {
        const { createWorker, OEM } = await load();
        const base = `${origin()}/ocr`;
        return await createWorker([...OCR_LANGS], OEM.LSTM_ONLY, {
          workerPath: `${base}/worker.min.js`,
          corePath: base, // 브라우저 SIMD 지원에 맞는 tesseract-core-*-lstm.wasm.js를 고른다
          langPath: base, // kor.traineddata.gz, eng.traineddata.gz (4.0.0_best_int)
        });
      } catch (e) {
        worker = null; // 다음에 다시 시도 (연결되면)
        throw new OcrUnavailableError(e);
      }
    })();
    return worker;
  }

  return async function recognizeText(image: Blob): Promise<string> {
    const w = await getWorker();
    const { data } = await w.recognize(image);
    return data.text;
  };
}

// 코드 분할: 첫 OCR 때만 tesseract.js를 받는다
export const recognizeText = createOcr(
  () => import('tesseract.js'),
  () => window.location.origin,
);

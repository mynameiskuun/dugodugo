/**
 * OCR 엔진·모델을 불러오지 못함 (대개 오프라인·첫 사용). 이미지 문제가 아니므로 OCR 실패 횟수에 넣지 않고,
 * 연결되면 다시 시도한다 (SHOT-04: 오프라인에서 붙인 장도 결국 글자로 찾을 수 있어야 한다).
 */
export class OcrUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('OCR 엔진을 불러오지 못했어요');
    this.name = 'OcrUnavailableError';
    (this as { cause?: unknown }).cause = cause;
  }
}

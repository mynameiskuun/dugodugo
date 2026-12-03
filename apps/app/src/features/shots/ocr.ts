/**
 * SHOT-04 기기 OCR — 네이티브(보류 단계). 착수 시 iOS Vision / Android ML Kit(modules/ocr)으로 채운다 (RULE-05: 서버 OCR 금지).
 * 웹 구현은 ocr.web.ts (Tesseract.js, 브라우저 안에서).
 */
import { OcrUnavailableError } from './ocr-errors';

export const ocrSupported = false;

export async function recognizeText(_image: Blob): Promise<string> {
  throw new OcrUnavailableError();
}

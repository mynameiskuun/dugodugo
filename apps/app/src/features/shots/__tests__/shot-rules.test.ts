/**
 * SHOT-03 리사이즈 규칙 "긴 변 1600px, JPEG 80%", SHOT-04 OCR 결과 정리, SHOT-01 "0~10장" 안내 문구, SHOT-06 문구, Storage 경로(PRD 8장).
 */
import { normalizeOcrText, OCR_TEXT_MAX } from '../ocr-text';
import { fitWithin, JPEG_QUALITY, MAX_EDGE } from '../resize';
import { addShotsMessage, SHOT_KEEP_NOTICE, SHOT_MAX } from '../shot-limits';
import { itemFolder, shotPath } from '../shot-path';

describe('SHOT-03 리사이즈 (긴 변 1600px, JPEG 80%)', () => {
  it('상수: 1600px, 품질 0.8', () => {
    expect(MAX_EDGE).toBe(1600);
    expect(JPEG_QUALITY).toBe(0.8);
  });
  it.each([
    [[1080, 2400], [720, 1600]], // 세로 스크린샷
    [[2400, 1080], [1600, 720]], // 가로
    [[1601, 1601], [1600, 1600]], // 경계 +1
    [[1600, 900], [1600, 900]], // 경계: 그대로
    [[800, 600], [800, 600]], // 작으면 키우지 않음
    [[3000, 2], [1600, 1]], // 극단 비율도 최소 1px
  ])('%j → %j', ([w, h], expected) => {
    expect(fitWithin(w, h)).toEqual({ width: expected[0], height: expected[1] });
  });
  it('크기를 모르면 오류', () => {
    expect(() => fitWithin(0, 100)).toThrow();
    expect(() => fitWithin(NaN, 100)).toThrow();
  });
});

describe('SHOT-04 OCR 결과 정리', () => {
  it('줄마다 공백을 정리하고 빈 줄을 뺀다', () => {
    expect(normalizeOcrText('  성수   카페 \n\n\n 소금빵\t4,500원 \r\n')).toBe('성수 카페\n소금빵 4,500원');
  });
  it('글자가 없으면 null (합본에 빈 줄을 만들지 않음)', () => {
    expect(normalizeOcrText('  \n \n')).toBeNull();
    expect(normalizeOcrText('')).toBeNull();
    expect(normalizeOcrText(null)).toBeNull();
  });
  it(`${OCR_TEXT_MAX}자에서 자른다`, () => {
    expect(Array.from(normalizeOcrText('가'.repeat(OCR_TEXT_MAX + 10))!)).toHaveLength(OCR_TEXT_MAX);
  });
});

describe('SHOT-01 추가 결과 안내', () => {
  it('최대 10장', () => expect(SHOT_MAX).toBe(10));
  it('모두 붙였으면 안내 없음', () => {
    expect(addShotsMessage({ added: 3, failed: 0, skipped: 0 })).toBeNull();
  });
  it('10장을 넘은 몫과 열지 못한 사진을 알려 준다', () => {
    expect(addShotsMessage({ added: 2, failed: 0, skipped: 3 })).toBe('스크린샷은 10장까지라 3장은 붙이지 않았어요');
    expect(addShotsMessage({ added: 1, failed: 2, skipped: 1 })).toBe(
      '스크린샷은 10장까지라 1장은 붙이지 않았어요 · 2장은 열지 못했어요. 다른 사진을 골라 주세요',
    );
  });
  it('SHOT-06 문구', () => {
    expect(SHOT_KEEP_NOTICE).toBe('원본이 삭제돼도 볼 수 있도록 보관용으로 붙여 두세요');
  });
});

describe('PRD 8장 Storage 경로', () => {
  it('{user_id}/{item_id}/{shot_id}.jpg', () => {
    expect(shotPath('u', 'i', 's')).toBe('u/i/s.jpg');
    expect(itemFolder('u', 'i')).toBe('u/i');
  });
});

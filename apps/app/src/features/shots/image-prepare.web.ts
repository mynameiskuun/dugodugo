/**
 * SHOT-03 웹: 고른 이미지를 브라우저 안에서 긴 변 1600px·JPEG 80%로 줄인다. 원본은 서버로 보내지 않는다.
 * EXIF 회전은 createImageBitmap(imageOrientation: 'from-image')이 반영한다.
 * 브라우저 API(디코드·canvas)는 주입받아 테스트한다 (prepareShotWith).
 */
import { fitWithin, JPEG_QUALITY, MAX_EDGE } from './resize';

type Bitmap = { width: number; height: number; close: () => void };
type Ctx = { fillStyle: string | CanvasGradient | CanvasPattern; fillRect: (x: number, y: number, w: number, h: number) => void; drawImage: (img: never, x: number, y: number, w: number, h: number) => void };
type Canvas = { width: number; height: number; getContext: (kind: '2d') => Ctx | null; toBlob: (cb: (b: Blob | null) => void, type: string, quality: number) => void };

export type PrepareEnv = {
  decode: (file: Blob) => Promise<Bitmap>;
  createCanvas: () => Canvas;
};

export async function prepareShotWith(file: Blob, env: PrepareEnv): Promise<Blob> {
  let bitmap: Bitmap;
  try {
    bitmap = await env.decode(file);
  } catch {
    throw new Error('이미지를 열지 못했어요. 다른 사진을 골라 주세요');
  }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, MAX_EDGE);
    const canvas = env.createCanvas();
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('이미지를 변환하지 못했어요');
    ctx.fillStyle = '#ffffff'; // 투명 PNG는 흰 바탕으로 (JPEG에는 투명이 없음)
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap as never, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY));
    if (!blob) throw new Error('이미지를 변환하지 못했어요');
    return blob;
  } finally {
    bitmap.close();
  }
}

export function prepareShot(file: Blob): Promise<Blob> {
  return prepareShotWith(file, {
    decode: (f) => createImageBitmap(f, { imageOrientation: 'from-image' }),
    createCanvas: () => document.createElement('canvas') as unknown as Canvas,
  });
}

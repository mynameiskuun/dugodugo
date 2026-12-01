/**
 * 웹 전용 모듈: SHOT-02 선택기(<input accept="image/*" multiple>, 전체 권한 요청 없음), SHOT-03 리사이즈(긴 변 1600px·JPEG 80%),
 * SHOT-04 OCR(kor+eng, 기기에서, 엔진·모델은 우리 도메인 /ocr/ — 외부 CDN 없음, RULE-05), 오프라인 보관(IndexedDB).
 * 브라우저 API·tesseract.js는 외부 경계라 가짜로 바꾸고, 우리가 넘기는 값과 결과를 단언한다.
 */
import 'fake-indexeddb/auto';

import { fireEvent, render, screen } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';

import { useShotPicker } from '../components/shot-picker.web';
import { prepareShotWith, type PrepareEnv } from '../image-prepare.web';
import { OcrUnavailableError } from '../ocr-errors';
import { createOcr, OCR_LANGS } from '../ocr.web';
import { createIndexedDbShotBlobs } from '../shot-blobs.web';

type HostNode = { type: string; props: Record<string, unknown>; children: (HostNode | string)[] };
function findHost(node: unknown, type: string): HostNode | null {
  if (!node || typeof node !== 'object') return null;
  const n = node as HostNode;
  if (n.type === type) return n;
  for (const c of n.children ?? []) {
    const f = findHost(c, type);
    if (f) return f;
  }
  return null;
}

describe('SHOT-02 웹 사진 선택기', () => {
  function Harness({ onFiles }: { onFiles: (f: File[]) => void }) {
    const picker = useShotPicker(onFiles);
    return (
      <>
        {picker.element}
        <Pressable accessibilityRole="button" onPress={picker.open}>
          <Text>열기</Text>
        </Pressable>
      </>
    );
  }

  it('이미지만, 여러 장, 보이지 않는 파일 입력 (전체 사진 권한을 요청하지 않는 시스템 선택기)', async () => {
    await render(<Harness onFiles={() => {}} />);
    const input = findHost(screen.root, 'input')!;
    expect(input.props).toMatchObject({ type: 'file', accept: 'image/*', multiple: true });
    expect(input.props.style).toMatchObject({ display: 'none' });
  });

  it('고른 파일을 넘기고, 같은 파일을 다시 고를 수 있게 값을 비운다', async () => {
    const got: File[][] = [];
    await render(<Harness onFiles={(f) => got.push(f)} />);
    const input = findHost(screen.root, 'input')!;
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    const target = { files: [file], value: 'C:\\fakepath\\a.png' };
    await fireEvent(input as never, 'change', { currentTarget: target });
    expect(got).toEqual([[file]]);
    expect(target.value).toBe('');
  });

  it('아무것도 고르지 않으면 넘기지 않는다', async () => {
    const got: File[][] = [];
    await render(<Harness onFiles={(f) => got.push(f)} />);
    await fireEvent(findHost(screen.root, 'input') as never, 'change', { currentTarget: { files: [], value: '' } });
    expect(got).toEqual([]);
  });
});

describe('SHOT-03 웹 리사이즈 (prepareShotWith)', () => {
  function fakeEnv(width: number, height: number) {
    const calls = { drawn: [] as number[][], toBlob: [] as [string, number][], closed: 0, canvas: { width: 0, height: 0 } };
    const env: PrepareEnv = {
      decode: async () => ({ width, height, close: () => void calls.closed++ }),
      createCanvas: () => {
        const canvas = {
          width: 0,
          height: 0,
          getContext: () => ({ fillStyle: '', fillRect: () => {}, drawImage: (_i: never, x: number, y: number, w: number, h: number) => void calls.drawn.push([x, y, w, h]) }),
          toBlob: (cb: (b: Blob | null) => void, type: string, q: number) => {
            calls.toBlob.push([type, q]);
            calls.canvas = { width: canvas.width, height: canvas.height };
            cb(new Blob(['jpeg'], { type }));
          },
        };
        return canvas;
      },
    };
    return { env, calls };
  }

  it('세로 스크린샷 1080×2400 → 720×1600 JPEG 품질 0.8', async () => {
    const { env, calls } = fakeEnv(1080, 2400);
    const out = await prepareShotWith(new Blob(['png']), env);
    expect(out.type).toBe('image/jpeg');
    expect(calls.canvas).toEqual({ width: 720, height: 1600 });
    expect(calls.drawn).toEqual([[0, 0, 720, 1600]]);
    expect(calls.toBlob).toEqual([['image/jpeg', 0.8]]);
    expect(calls.closed).toBe(1);
  });

  it('작은 이미지는 키우지 않는다', async () => {
    const { env, calls } = fakeEnv(800, 600);
    await prepareShotWith(new Blob(['png']), env);
    expect(calls.canvas).toEqual({ width: 800, height: 600 });
  });

  it('열 수 없는 파일은 안내 문구로 실패', async () => {
    const env: PrepareEnv = {
      decode: async () => {
        throw new Error('decode');
      },
      createCanvas: () => {
        throw new Error('unused');
      },
    };
    await expect(prepareShotWith(new Blob(['x']), env)).rejects.toThrow('이미지를 열지 못했어요');
  });

  it('변환 결과가 없으면 실패하고 디코드한 이미지는 닫는다', async () => {
    const { env, calls } = fakeEnv(100, 100);
    const make = env.createCanvas;
    env.createCanvas = () => ({ ...make(), toBlob: (cb) => cb(null) });
    await expect(prepareShotWith(new Blob(['x']), env)).rejects.toThrow('이미지를 변환하지 못했어요');
    expect(calls.closed).toBe(1);
  });
});

describe('SHOT-04 웹 OCR 엔진 (createOcr)', () => {
  function fakeTesseract(fail = 0) {
    const created: unknown[][] = [];
    let failures = fail;
    const mod = {
      OEM: { LSTM_ONLY: 1 },
      createWorker: async (...args: unknown[]) => {
        created.push(args);
        if (failures-- > 0) throw new Error('fetch /ocr/kor.traineddata.gz failed');
        return { recognize: async () => ({ data: { text: '성수 카페' } }) };
      },
    };
    return { load: async () => mod as never, created };
  }

  it('한국어+영어, LSTM 엔진, 워커·엔진·모델 경로가 모두 우리 도메인의 /ocr/ (외부 CDN 없음)', async () => {
    const { load, created } = fakeTesseract();
    const recognize = createOcr(load, () => 'https://moa.example.app');
    await expect(recognize(new Blob(['img']))).resolves.toBe('성수 카페');
    expect(OCR_LANGS).toEqual(['kor', 'eng']);
    expect(created).toEqual([
      [['kor', 'eng'], 1, { workerPath: 'https://moa.example.app/ocr/worker.min.js', corePath: 'https://moa.example.app/ocr', langPath: 'https://moa.example.app/ocr' }],
    ]);
  });

  it('엔진은 한 번만 만들고 다시 쓴다', async () => {
    const { load, created } = fakeTesseract();
    const recognize = createOcr(load, () => 'https://moa.example.app');
    await recognize(new Blob(['1']));
    await recognize(new Blob(['2']));
    expect(created).toHaveLength(1);
  });

  it('엔진·모델을 못 받으면 OcrUnavailableError, 다음 호출에서 다시 시도해 성공한다 (오프라인 → 연결)', async () => {
    const { load, created } = fakeTesseract(1);
    const recognize = createOcr(load, () => 'https://moa.example.app');
    await expect(recognize(new Blob(['1']))).rejects.toBeInstanceOf(OcrUnavailableError);
    await expect(recognize(new Blob(['1']))).resolves.toBe('성수 카페');
    expect(created).toHaveLength(2);
  });

  it('코드를 못 받아도(코드 분할 청크 실패) OcrUnavailableError', async () => {
    const recognize = createOcr(
      async () => {
        throw new Error('ChunkLoadError');
      },
      () => 'https://moa.example.app',
    );
    await expect(recognize(new Blob(['1']))).rejects.toBeInstanceOf(OcrUnavailableError);
  });
});

describe('PRD 11장 오프라인 보관: 기기 이미지 저장소 (IndexedDB)', () => {
  it('넣고·읽고·목록·지우기 — 탭을 다시 열어도(새 연결) 남는다', async () => {
    const name = `moa-shot-blobs-test-${Math.random()}`;
    const store = createIndexedDbShotBlobs(name);
    await store.put('s1', new Blob(['jpeg-1'], { type: 'image/jpeg' }));
    await store.put('s2', new Blob(['jpeg-2'], { type: 'image/jpeg' }));
    const reopened = createIndexedDbShotBlobs(name);
    expect((await reopened.keys()).sort()).toEqual(['s1', 's2']);
    const got = await reopened.get('s1');
    expect(got).not.toBeNull();
    await reopened.remove('s1');
    expect(await reopened.keys()).toEqual(['s2']);
    expect(await reopened.get('s1')).toBeNull();
  });
});

/**
 * SHOT-04 OCR 대기 작업. 스크린샷을 붙이면 작업이 생기고, 기기에서 글자를 읽은 뒤 결과를 대기열(shot_ocr)로 보낸다.
 * 업로드와 따로 돈다 — 업로드가 먼저 끝나면 행을 고치고(update), 업로드 전이면 추가 요청에 합쳐진다(queue.ts).
 * "OCR 실패해도 저장은 성공": 이미지 인식이 실패하면 3번까지 다시 시도하고, 그래도 안 되면 글자 없이 끝낸다.
 * 엔진·모델을 못 불러온 경우(오프라인)는 횟수에 넣지 않는다 — 연결되면 다시 시도한다.
 */
import { OcrUnavailableError } from './ocr-errors';
import { normalizeOcrText } from './ocr-text';

export type OcrJob = { shotId: string; itemId: string; userId: string; attempts: number };
export const OCR_MAX_ATTEMPTS = 3;

export function parseJobs(raw: string | null): OcrJob[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    if (!Array.isArray(v)) return [];
    return v.filter(
      (j): j is OcrJob =>
        !!j && typeof j.shotId === 'string' && typeof j.itemId === 'string' && typeof j.userId === 'string' && typeof j.attempts === 'number',
    );
  } catch {
    return [];
  }
}

export type OcrRunDeps = {
  userId: string;
  readJobs: () => OcrJob[];
  writeJobs: (jobs: OcrJob[]) => void;
  getBlob: (shotId: string) => Promise<Blob | null>;
  recognize: (image: Blob) => Promise<string>;
  /** 결과를 대기열로 (shot_ocr) */
  saveText: (job: OcrJob, text: string | null) => Promise<void>;
  isCancelled: () => boolean;
};

const without = (jobs: OcrJob[], shotId: string) => jobs.filter((j) => j.shotId !== shotId);

/** 이 사용자의 작업을 하나씩 처리한다. 예외를 밖으로 던지지 않는다 */
export async function runOcrJobs(deps: OcrRunDeps): Promise<void> {
  for (;;) {
    if (deps.isCancelled()) return;
    const job = deps.readJobs().find((j) => j.userId === deps.userId);
    if (!job) return;
    let blob: Blob | null = null;
    try {
      blob = await deps.getBlob(job.shotId);
    } catch {
      blob = null;
    }
    if (!blob) {
      // 이미지가 없다(삭제됨) → 할 일 없음
      deps.writeJobs(without(deps.readJobs(), job.shotId));
      continue;
    }
    let text: string | null;
    try {
      text = normalizeOcrText(await deps.recognize(blob));
    } catch (e) {
      if (deps.isCancelled()) return;
      if (e instanceof OcrUnavailableError) return; // 이미지 탓이 아님: 작업을 그대로 두고 다음 기회(연결 복구·앱 활성화)에
      const attempts = job.attempts + 1;
      const rest = without(deps.readJobs(), job.shotId);
      if (attempts >= OCR_MAX_ATTEMPTS) {
        deps.writeJobs(rest); // 포기: 글자 없이 둔다 (저장은 이미 됐음)
        continue;
      }
      deps.writeJobs([...rest, { ...job, attempts }]);
      continue; // 이 장은 뒤로 미루고 다음 장
    }
    if (deps.isCancelled()) return;
    try {
      await deps.saveText(job, text);
    } catch {
      return; // 대기열 저장 실패: 작업을 남겨 다음에 다시
    }
    deps.writeJobs(without(deps.readJobs(), job.shotId));
  }
}

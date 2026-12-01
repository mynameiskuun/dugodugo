/**
 * PREVIEW-01 og 값 채우기 루프 — 의존성을 주입받아 실제 대기열·가짜 서버로 테스트한다 (`use-open-metadata.ts`가 실제 값을 넣어 부른다).
 */
import type { Item, MetaPatch } from '@/features/items/types';

import type { MetadataOutcome } from './metadata-api';
import { needsOpenMetadata, parseAttempts, recordAttempt } from './open-metadata';

type Target = Pick<Item, 'id' | 'url' | 'is_closed' | 'og_image_url' | 'og_title_suggestion'>;

export type BackfillDeps = {
  request: (url: string) => Promise<MetadataOutcome>;
  /** 대기열에 og 값 쓰기 (updateItem) */
  save: (id: string, patch: MetaPatch) => Promise<void>;
  readAttempts: () => string | null;
  writeAttempts: (raw: string) => void;
  now: () => Date;
  /** 화면이 바뀌어(대상 목록·로그인 사용자 변경) 이 실행을 버려야 하면 true */
  isCancelled: () => boolean;
  /** 같은 아이템을 동시에 두 번 묻지 않기 위한 공유 집합 */
  inFlight: Set<string>;
  onError?: (error: unknown) => void;
};

/**
 * 대상을 순서대로 묻는다.
 * - 앱이 서버에 닿지 못하면(retry) 기록 없이 멈춘다 (오프라인이면 나머지도 실패하므로).
 * - 서버가 답하면 "언제 다시 물을지"를 기록하고, 값이 있으면 대기열에 저장.
 * - 취소되면 응답을 받았어도 아무것도 쓰지 않는다 (계정 전환 중 이전 사용자 대기열에 쓰지 않게).
 * - 예외는 밖으로 던지지 않는다 (미리보기 실패가 앱을 막지 않음, PRD 10장).
 */
export async function runBackfill(targets: readonly Target[], deps: BackfillDeps): Promise<void> {
  for (const item of targets) {
    if (deps.isCancelled()) return;
    // 이중 방어: 대상 선정이 잘못돼도 폐쇄형·og 있는 아이템은 묻지 않는다 (RULE-01)
    if (!item.url || !needsOpenMetadata(item) || deps.inFlight.has(item.id)) continue;
    deps.inFlight.add(item.id);
    try {
      const outcome = await deps.request(item.url);
      if (deps.isCancelled()) return;
      if (outcome.kind === 'retry') return;
      const attempts = recordAttempt(parseAttempts(deps.readAttempts()), item.id, deps.now(), outcome.retryAfterMs);
      deps.writeAttempts(JSON.stringify(attempts));
      if (outcome.patch) await deps.save(item.id, outcome.patch);
    } catch (e) {
      deps.onError?.(e);
      return;
    } finally {
      deps.inFlight.delete(item.id);
    }
  }
}

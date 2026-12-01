/**
 * SHOT-01~05 스크린샷 읽기·쓰기. 읽기 = 서버 행 + 대기열 반영, 쓰기 = 기기에 이미지 보관 → 대기열 → 자동 업로드 (SHARE-07과 같은 방식).
 * 표시는 서명 URL(1시간)로만 (SHOT-03). 권한은 Storage 정책·RLS가 강제한다.
 */
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';

import { kvGetSync, kvSetSync } from '@/lib/kv-storage';
import { applyShotOps, type DisplayShot } from '@/lib/offline-queue/queue';
import { addOp, queueReady, useOfflineQueue } from '@/lib/offline-queue/sync';
import { supabase } from '@/lib/supabase/client';

import { runBlobCleanup } from './blob-cleanup';
import { prepareShot } from './image-prepare';
import { ocrSupported, recognizeText } from './ocr';
import { parseJobs, runOcrJobs, type OcrJob } from './ocr-jobs';
import { shotBlobs } from './shot-blobs';
import { signShotUrls } from './shot-sign';
import { addShotsWith, createShotItemWith, type AddShotsResult, type ShotWriteDeps } from './shot-writer';

import { SHOT_MAX } from './shot-limits';

export { SHOT_MAX };
export const OCR_JOBS_KEY = 'moa.ocrJobs';
export const shotsKey = (userId: string | undefined) => ['shots', userId] as const;

type ServerShot = { id: string; item_id: string; storage_path: string; sort_order: number };

function useServerShots(userId: string | undefined) {
  return useQuery({
    queryKey: shotsKey(userId),
    enabled: !!userId,
    queryFn: async (): Promise<ServerShot[]> => {
      const { data, error } = await supabase.from('item_shots').select('id, item_id, storage_path, sort_order').order('sort_order');
      if (error) throw error;
      return data;
    },
  });
}

/** 화면에 보일 스크린샷 전체 (아이템별 순서대로) */
export function useShots(userId: string | undefined): DisplayShot[] {
  const server = useServerShots(userId);
  const ops = useOfflineQueue((s) => s.ops);
  const confirmed = useOfflineQueue((s) => s.confirmed);
  return useMemo(
    () => (userId ? applyShotOps(server.data ?? [], [...confirmed, ...ops], userId) : []),
    [server.data, confirmed, ops, userId],
  );
}

/** 한 아이템의 지금 장 (서버 + 대기열) — 화면 목록을 아직 못 받았을 때(공유 직후) 10장 계산용 */
export async function currentShotsOf(userId: string, itemId: string): Promise<DisplayShot[]> {
  const { data, error } = await supabase.from('item_shots').select('id, item_id, storage_path, sort_order').eq('item_id', itemId);
  if (error) throw error;
  const { ops, confirmed } = useOfflineQueue.getState();
  return shotsOf(applyShotOps(data, [...confirmed, ...ops], userId), itemId);
}

export function shotsOf(shots: readonly DisplayShot[], itemId: string): DisplayShot[] {
  return shots.filter((s) => s.item_id === itemId);
}

/** 아이템별 첫 장 (PREVIEW-05 ① 카드 썸네일) */
export function firstShots(shots: readonly DisplayShot[]): DisplayShot[] {
  const seen = new Set<string>();
  return shots.filter((s) => (seen.has(s.item_id) ? false : (seen.add(s.item_id), true)));
}

/**
 * 표시용 주소: 서버 장은 서명 URL(1시간, 50분 동안 재사용), 업로드 전 장은 기기 이미지의 object URL.
 * 반환: shotId → URI (아직 준비 안 됐으면 없음)
 */
export function useShotUris(shots: readonly DisplayShot[]): Record<string, string> {
  const paths = useMemo(() => shots.filter((s) => s.storage_path).map((s) => s.storage_path!).sort(), [shots]);
  const signed = useQuery({
    queryKey: ['shot-urls', paths.join('|')],
    enabled: paths.length > 0,
    staleTime: 50 * 60_000,
    gcTime: 55 * 60_000,
    queryFn: () => signShotUrls(supabase, paths),
  });

  const localIds = useMemo(() => shots.filter((s) => s.local).map((s) => s.id).join(','), [shots]);
  const [localUris, setLocalUris] = useState<Record<string, string>>({});
  useEffect(() => {
    const ids = localIds ? localIds.split(',') : [];
    if (!ids.length || typeof URL === 'undefined' || !URL.createObjectURL) return;
    let alive = true;
    const created: string[] = [];
    void Promise.all(ids.map(async (id) => [id, await shotBlobs.get(id)] as const)).then((pairs) => {
      if (!alive) return;
      const next: Record<string, string> = {};
      for (const [id, blob] of pairs) {
        if (!blob) continue;
        const uri = URL.createObjectURL(blob);
        created.push(uri);
        next[id] = uri;
      }
      setLocalUris(next);
    });
    return () => {
      alive = false;
      created.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [localIds]);

  return useMemo(() => {
    const out: Record<string, string> = {};
    for (const s of shots) {
      const uri = s.storage_path ? signed.data?.[s.storage_path] : localUris[s.id];
      if (uri) out[s.id] = uri;
    }
    return out;
  }, [shots, signed.data, localUris]);
}

// ─── 쓰기 ────────────────────────────────────────────────────

const now = () => new Date().toISOString();
const readJobs = () => parseJobs(kvGetSync(OCR_JOBS_KEY));
const writeJobs = (jobs: OcrJob[]) => kvSetSync(OCR_JOBS_KEY, jobs.length ? JSON.stringify(jobs) : null);
/** 이미지는 저장했지만 아직 대기열·작업에 올리기 전인 장 (정리가 지우지 않게) */
const inProgress = new Set<string>();

const writeDeps: ShotWriteDeps = {
  prepare: prepareShot,
  putBlob: (id, blob) => shotBlobs.put(id, blob),
  removeBlob: (id) => shotBlobs.remove(id),
  addOp,
  readJobs,
  writeJobs,
  ocrSupported,
  newId: randomUUID,
  now,
  inProgress,
};

export type { AddShotsResult };

/**
 * SHOT-01·02·03: 고른 이미지를 줄여 기기에 보관하고 대기열에 올린다. 10장을 넘는 몫은 건너뛴다.
 * 화면에는 바로 보이고(업로드 전 장), 연결되면 업로드 → OCR 결과 반영.
 */
export async function addShots(userId: string, itemId: string, files: readonly Blob[], current: readonly DisplayShot[]): Promise<AddShotsResult> {
  const result = await addShotsWith(writeDeps, userId, itemId, files, current);
  if (result.added) kickOcr();
  return result;
}

/** SHOT-05: 스크린샷만으로 아이템 만들기. 한 장도 못 열면 만들지 않는다(id null) */
export async function createShotItem(userId: string, files: readonly Blob[]) {
  const result = await createShotItemWith(writeDeps, userId, files);
  if (result.added) kickOcr();
  return result;
}

/** SHOT-01 삭제 (실행 취소 시간이 지난 뒤 부른다) */
export async function deleteShot(userId: string, itemId: string, shotId: string): Promise<void> {
  writeJobs(readJobs().filter((j) => j.shotId !== shotId));
  await addOp({ opId: randomUUID(), kind: 'shot_delete', id: itemId, userId, at: now(), data: { shotId } });
  void cleanupShotBlobs();
}

/** ITEM-07: 아이템을 지우면 그 아이템 장들의 OCR 작업도 필요 없다 */
export function dropOcrJobsOf(itemId: string): void {
  writeJobs(readJobs().filter((j) => j.itemId !== itemId));
}

/** 업로드도 OCR도 기다리지 않는 기기 이미지를 지운다 (blob-cleanup.ts의 순서 규칙) */
export function cleanupShotBlobs(): Promise<string[]> {
  return runBlobCleanup({
    ready: queueReady,
    keys: () => shotBlobs.keys(),
    readOps: () => {
      const { ops, confirmed } = useOfflineQueue.getState();
      return [...confirmed, ...ops];
    },
    readOcrPending: () => new Set(readJobs().map((j) => j.shotId)),
    inProgress,
    remove: (id) => shotBlobs.remove(id),
  });
}

// ─── OCR 실행 ────────────────────────────────────────────────

const kickListeners = new Set<() => void>();
function kickOcr() {
  kickListeners.forEach((l) => l());
}

/**
 * 로그인 동안 OCR 대기 작업을 처리한다 — 스크린샷을 추가할 때, 앱을 열 때·다시 볼 때, 연결이 돌아올 때
 * (오프라인이라 엔진을 못 받았던 작업도 결국 처리된다).
 */
export function useOcrRunner(userId: string | undefined) {
  useEffect(() => {
    if (!userId || !ocrSupported) return;
    let cancelled = false;
    let running = false;
    let again = false;
    const run = async () => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      do {
        again = false;
        await runOcrJobs({
          userId,
          readJobs,
          writeJobs,
          getBlob: (id) => shotBlobs.get(id),
          recognize: recognizeText,
          saveText: (job, text) =>
            addOp({ opId: randomUUID(), kind: 'shot_ocr', id: job.itemId, userId, at: now(), data: { shotId: job.shotId, ocr_text: text } }),
          isCancelled: () => cancelled,
        });
      } while (again && !cancelled);
      running = false;
      void cleanupShotBlobs();
    };
    kickListeners.add(run);
    void run();
    const appState = AppState.addEventListener('change', (st) => st === 'active' && void run());
    const hasWindow = typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    const onOnline = () => void run();
    if (hasWindow) window.addEventListener('online', onOnline);
    return () => {
      cancelled = true;
      kickListeners.delete(run);
      appState.remove();
      if (hasWindow) window.removeEventListener('online', onOnline);
    };
  }, [userId]);
}

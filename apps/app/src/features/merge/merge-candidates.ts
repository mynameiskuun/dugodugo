/**
 * CLIP-03 병합 제안 대상 (순수 함수):
 * "링크만 있는 아이템과 스크린샷만 있는 아이템이 5분 이내에 각각 저장됐으면 '같은 게시물인가요?'. [아니요]는 그 쌍에 대해 다시 묻지 않음"
 * - 링크 아이템: 링크 있음 + 스크린샷 0장 / 스크린샷 아이템: 링크 없음 + 스크린샷 1장 이상
 * - 업로드 대기 중인 아이템·장은 빼낸다 (합치기는 서버에서 하므로 다 올라간 뒤에)
 * - 여러 쌍이면 가장 최근에 저장된 쌍, 같으면 시간 차가 작은 쌍
 */
import type { Item } from '@/features/items/types';
import type { DisplayShot } from '@/lib/offline-queue/queue';

export const MERGE_WINDOW_MS = 5 * 60 * 1000;

export type MergePair = { link: Item; shot: Item; shotCount: number };

export const pairKey = (linkId: string, shotId: string) => `${linkId}|${shotId}`;

export function findMergeCandidate({
  items,
  shots,
  dismissed,
  pendingItemIds,
}: {
  items: readonly Item[];
  shots: readonly DisplayShot[];
  /** pairKey(link, shot) */
  dismissed: ReadonlySet<string>;
  /** 대기열에 작업이 남은 아이템 */
  pendingItemIds: ReadonlySet<string>;
}): MergePair | null {
  const shotCount = new Map<string, number>();
  const hasLocalShot = new Set<string>();
  for (const s of shots) {
    shotCount.set(s.item_id, (shotCount.get(s.item_id) ?? 0) + 1);
    if (s.local) hasLocalShot.add(s.item_id);
  }
  const settled = (i: Item) => !pendingItemIds.has(i.id) && !hasLocalShot.has(i.id);
  const links = items.filter((i) => i.url && !shotCount.get(i.id) && settled(i));
  const shotItems = items.filter((i) => !i.url && (shotCount.get(i.id) ?? 0) > 0 && settled(i));

  let best: { pair: MergePair; latest: number; gap: number } | null = null;
  for (const link of links) {
    const lt = Date.parse(link.created_at);
    for (const shot of shotItems) {
      const st = Date.parse(shot.created_at);
      const gap = Math.abs(lt - st);
      if (!(gap <= MERGE_WINDOW_MS) || dismissed.has(pairKey(link.id, shot.id))) continue;
      const latest = Math.max(lt, st);
      if (!best || latest > best.latest || (latest === best.latest && gap < best.gap)) {
        best = { pair: { link, shot, shotCount: shotCount.get(shot.id) ?? 0 }, latest, gap };
      }
    }
  }
  return best?.pair ?? null;
}

/**
 * [아니요] 기록 동기화 계획: 기기에만 있는 기록(오프라인에서 거절) 중 두 아이템이 아직 있는 것만 서버로 보낸다.
 * 서버에 이미 있는 기록, 합쳐졌거나 지워진 아이템의 기록은 기기에서 지운다 (보내면 외래 키 오류로 영원히 실패).
 */
export function planDismissSync(local: readonly string[], server: readonly string[], liveItemIds: ReadonlySet<string>) {
  const onServer = new Set(server);
  const keep = local.filter((k) => {
    const [linkId, shotId] = k.split('|');
    return !onServer.has(k) && liveItemIds.has(linkId) && liveItemIds.has(shotId);
  });
  return { toSend: keep, keep };
}

/** RPC 오류 → 안내 문구 */
export function mergeErrorMessage(message: string | undefined): string {
  if (message?.includes('SHOT_LIMIT')) return '합치면 스크린샷이 10장을 넘어요. 몇 장 지운 뒤 다시 시도해 주세요';
  if (message?.includes('MERGE_NOT_FOUND')) return '이미 지워졌거나 합칠 수 없는 항목이에요';
  if (message?.includes('MERGE_CHANGED')) return '그사이 스크린샷이 바뀌었어요. 다시 시도해 주세요';
  return '합치지 못했어요. 연결을 확인하고 다시 시도해 주세요';
}

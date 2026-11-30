import type { QueueOp } from './queue';

/** ok: 반영됨(또는 반영할 대상 없음) · retry: 네트워크·인증 문제로 나중에 다시 · drop: 다시 보내도 실패(제약 위반 등) */
export type SendResult = 'ok' | 'retry' | 'drop';

export type DrainDeps = {
  userId: string;
  read: () => readonly QueueOp[];
  send: (op: QueueOp) => Promise<SendResult>;
  /** 반영됐거나 버린 작업을 대기열에서 뺀다 */
  remove: (op: QueueOp, result: 'ok' | 'drop') => void | Promise<void>;
  setInFlight: (opId: string | null) => void;
  /** 보내기 직전에 표시 — 응답을 못 받아도 서버에 반영됐을 수 있으므로 이후 작업을 합치지 않게 한다 */
  markAttempted: (opId: string) => void | Promise<void>;
};

export type DrainResult = { sent: number; dropped: QueueOp[]; stoppedForRetry: boolean };

/**
 * SHARE-07: 이 사용자의 작업을 앞에서부터 하나씩 보낸다.
 * retry면 그 자리에서 멈춰 순서를 지키고(뒤 작업이 앞 작업에 의존할 수 있음), drop은 빼고 계속한다.
 * 다른 사용자의 작업은 보내지 않는다 — 계정을 바꿨을 때 남의 계정으로 올라가는 것을 막는다.
 */
export async function drain({ userId, read, send, remove, setInFlight, markAttempted }: DrainDeps): Promise<DrainResult> {
  const dropped: QueueOp[] = [];
  let sent = 0;
  for (;;) {
    const found = read().find((o) => o.userId === userId);
    if (!found) return { sent, dropped, stoppedForRetry: false };

    setInFlight(found.opId);
    let result: SendResult;
    try {
      await markAttempted(found.opId);
      // 표시 직후의 최신 값을 보낸다 (같은 opId)
      const op = read().find((o) => o.opId === found.opId) ?? found;
      result = await send(op);
    } catch {
      result = 'retry'; // 요청 도중 연결이 끊긴 경우 — 같은 작업(같은 UUID)으로 다시 보낸다
    } finally {
      setInFlight(null);
    }

    if (result === 'retry') return { sent, dropped, stoppedForRetry: true };
    if (result === 'drop') dropped.push(found);
    else sent += 1;
    await remove(found, result);
  }
}

import type { QueueOp } from './queue';

export type QueueStorage = {
  load: () => Promise<QueueOp[]>;
  save: (ops: readonly QueueOp[]) => Promise<void>;
};

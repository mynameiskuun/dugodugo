import Storage from 'expo-sqlite/kv-store';

import type { QueueOp } from './queue';
import type { QueueStorage } from './storage-types';

const KEY = 'moa.offline-queue.ops';

/** 네이티브: expo-sqlite kv-store (CLAUDE.md 확정 결정. 네이티브 출시는 보류지만 막지 않는다) */
export const queueStorage: QueueStorage = {
  async load() {
    const raw = await Storage.getItem(KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueueOp[]) : [];
  },
  async save(ops) {
    await Storage.setItem(KEY, JSON.stringify(ops));
  },
};

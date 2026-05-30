import Dexie, { type Table } from 'dexie';
import type { ContentBlock, MemoEntry } from './types';

function newId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

class MemoDB extends Dexie {
  entries!: Table<MemoEntry>;

  constructor() {
    super('memo-db');

    // v1 — legacy schema (type/content flat fields)
    this.version(1).stores({
      entries: '++id, type, timestamp, createdAt',
    });

    // v2 — blocks + versions schema
    this.version(2)
      .stores({ entries: '++id, updatedAt, createdAt' })
      .upgrade(async (tx) => {
        const all = await tx.table('entries').toArray();
        for (const old of all) {
          if (old.blocks) continue; // already v2
          const block: ContentBlock = {
            id: newId(),
            type: old.type ?? 'text',
            content: old.content ?? '',
            mimeType: old.mimeType,
            createdAt: new Date(old.createdAt ?? old.timestamp ?? Date.now()).toISOString(),
          };
          await tx.table('entries').put({
            id: old.id,
            title: old.title ?? 'Untitled',
            blocks: [block],
            versions: [],
            location: old.location,
            tags: old.tags ?? [],
            createdAt: new Date(old.createdAt ?? old.timestamp ?? Date.now()),
            updatedAt: new Date(old.updatedAt ?? old.timestamp ?? Date.now()),
          });
        }
      });
  }
}

export const db = new MemoDB();
export { newId };

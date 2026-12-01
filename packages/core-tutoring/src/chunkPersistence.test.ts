import { describe, expect, it } from 'vitest';
import type { ContentItem } from '@acos/core-cms';

import { publishDocumentChunks, type PublishOutcome } from './chunkPersistence';
import type { TextChunk } from './textChunking';
import type { SqlPool } from './acceptanceTransaction';

// Deterministic in-memory fake of migration 0073's document_chunks table
// plus a minimal content_items row list (for the stale-publication
// re-check's SELECT ... FOR UPDATE) -- same house pattern as
// acceptanceTransaction.test.ts's fakePool, NOT a substitute for real-
// Postgres concurrency verification (Phase 3, separate, unexecuted).
interface FakeChunkRow {
  id: string;
  content_item_id: string;
  source_version: Date;
  chunk_index: number;
  text: string;
  heading_path: string;
  normalizer_version: number;
  chunker_version: number;
}

function clone<T>(rows: T[]): T[] {
  return rows.map((r) => ({ ...r }));
}

function fakePool(options: { failOnNthInsert?: number } = {}): SqlPool & {
  chunks: FakeChunkRow[];
  contentItems: Map<string, Date>;
} {
  const chunks: FakeChunkRow[] = [];
  const contentItems = new Map<string, Date>();
  let backup: { chunks: FakeChunkRow[] } | null = null;
  let insertCount = 0;

  async function query(sql: string, params: readonly unknown[] = []): Promise<{ rows: unknown[]; rowCount: number | null }> {
    if (sql === 'BEGIN') {
      backup = { chunks: clone(chunks) };
      return { rows: [], rowCount: null };
    }
    if (sql === 'COMMIT') {
      backup = null;
      return { rows: [], rowCount: null };
    }
    if (sql === 'ROLLBACK') {
      if (backup) {
        chunks.length = 0;
        chunks.push(...backup.chunks);
        backup = null;
      }
      return { rows: [], rowCount: null };
    }

    if (sql.includes('INSERT INTO document_chunks')) {
      insertCount += 1;
      if (options.failOnNthInsert === insertCount) {
        throw new Error('connection reset');
      }
      const [id, contentItemId, sourceVersion, chunkIndex, text, headingPath, normalizerVersion, chunkerVersion] =
        params as [string, string, Date, number, string, string, number, number];
      const conflict = chunks.some(
        (c) =>
          c.content_item_id === contentItemId &&
          c.source_version.getTime() === sourceVersion.getTime() &&
          c.chunk_index === chunkIndex,
      );
      if (conflict) return { rows: [], rowCount: 0 };
      chunks.push({
        id,
        content_item_id: contentItemId,
        source_version: sourceVersion,
        chunk_index: chunkIndex,
        text,
        heading_path: headingPath,
        normalizer_version: normalizerVersion,
        chunker_version: chunkerVersion,
      });
      return { rows: [], rowCount: 1 };
    }

    if (sql.includes('SELECT updated_at FROM content_items')) {
      const [contentItemId] = params as [string];
      const updatedAt = contentItems.get(contentItemId);
      return { rows: updatedAt ? [{ updated_at: updatedAt }] : [], rowCount: updatedAt ? 1 : 0 };
    }

    throw new Error(`fakePool: unrecognized SQL: ${sql}`);
  }

  return {
    chunks,
    contentItems,
    query,
    async connect() {
      return { query, release: () => undefined };
    },
  };
}

function contentItem(overrides: Partial<ContentItem> = {}): ContentItem {
  return {
    id: 'content_1',
    owningProductId: 'product_1',
    parentId: 'topic_1',
    nodeType: 'ASSET',
    assetKind: 'md',
    title: 'Lesson',
    description: null,
    storageKey: 'products/product_1/content_1.md',
    bytes: '123',
    orderIndex: 0,
    status: 'PUBLISHED',
    archivedAt: null,
    createdAt: new Date('2026-11-01T00:00:00.000Z'),
    updatedAt: new Date('2026-11-20T00:00:00.000Z'),
    ...overrides,
  } as ContentItem;
}

function chunk(index: number, text = `chunk ${index}`): TextChunk {
  return { index, text, headingPath: [], startOffset: 0, endOffset: text.length };
}

describe('publishDocumentChunks', () => {
  it('publishes a fresh chunk set atomically', async () => {
    const pool = fakePool();
    const item = contentItem();
    pool.contentItems.set(item.id, item.updatedAt);

    const result = await publishDocumentChunks(pool, item, [chunk(0), chunk(1)], 1, 1);

    expect(result).toEqual<PublishOutcome>({ kind: 'PUBLISHED', chunkCount: 2 });
    expect(pool.chunks).toHaveLength(2);
    expect(pool.chunks.map((c) => c.chunk_index)).toEqual([0, 1]);
  });

  it('is idempotent: republishing the identical chunk set creates no duplicate rows', async () => {
    const pool = fakePool();
    const item = contentItem();
    pool.contentItems.set(item.id, item.updatedAt);

    await publishDocumentChunks(pool, item, [chunk(0), chunk(1)], 1, 1);
    const result = await publishDocumentChunks(pool, item, [chunk(0), chunk(1)], 1, 1);

    expect(result).toEqual<PublishOutcome>({ kind: 'PUBLISHED', chunkCount: 2 });
    expect(pool.chunks).toHaveLength(2); // still 2, not 4
  });

  it('rolls back and returns STALE_VERSION when content_items.updated_at no longer matches', async () => {
    const pool = fakePool();
    const item = contentItem();
    // The CURRENT row in content_items has a newer updated_at than what
    // this ingestion run started with -- simulates a replacement that
    // committed while this run was still computing chunks.
    pool.contentItems.set(item.id, new Date('2026-11-21T00:00:00.000Z'));

    const result = await publishDocumentChunks(pool, item, [chunk(0)], 1, 1);

    expect(result).toEqual<PublishOutcome>({ kind: 'STALE_VERSION' });
    expect(pool.chunks).toHaveLength(0); // the insert was rolled back too
  });

  it('rolls back and returns STALE_VERSION when the content_items row is missing entirely', async () => {
    const pool = fakePool();
    const item = contentItem();
    // Never set in pool.contentItems -- simulates a row that vanished
    // (should not happen in real Postgres, since content_items rows are
    // never hard-deleted, but this function fails closed regardless).

    const result = await publishDocumentChunks(pool, item, [chunk(0)], 1, 1);

    expect(result).toEqual<PublishOutcome>({ kind: 'STALE_VERSION' });
    expect(pool.chunks).toHaveLength(0);
  });

  it('records the exact normalizer/chunker version passed in on every row', async () => {
    const pool = fakePool();
    const item = contentItem();
    pool.contentItems.set(item.id, item.updatedAt);

    await publishDocumentChunks(pool, item, [chunk(0)], 3, 7);

    expect(pool.chunks[0]!.normalizer_version).toBe(3);
    expect(pool.chunks[0]!.chunker_version).toBe(7);
  });

  it('propagates a storage-layer failure rather than swallowing it', async () => {
    const pool = fakePool({ failOnNthInsert: 2 });
    const item = contentItem();
    pool.contentItems.set(item.id, item.updatedAt);

    await expect(publishDocumentChunks(pool, item, [chunk(0), chunk(1)], 1, 1)).rejects.toThrow('connection reset');
    expect(pool.chunks).toHaveLength(0); // rolled back, not left half-inserted (chunk 0's insert is undone too)
  });
});

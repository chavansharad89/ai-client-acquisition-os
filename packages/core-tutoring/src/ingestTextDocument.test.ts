import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository, type SubscriptionPeriod } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import { ingestTextDocument, type IngestOutcome } from './ingestTextDocument';
import type { RawDocumentReaderDeps, RawDocumentReaderStorage } from './rawDocumentReader';
import type { SqlPool } from './acceptanceTransaction';

// Task 6B, Phase 2: end-to-end orchestration tests (readTextDocument ->
// normalize -> chunk -> publish), each non-READ/non-NORMALIZED outcome
// short-circuiting before any chunk is computed or persisted. Reuses
// rawDocumentReader.test.ts's real fake-CMS-repository infrastructure for
// the read side (not a shortcut -- the same real resolveTopicDocumentScope
// + fakeContentItemRepository this engagement already independently
// reviewed) and chunkPersistence.test.ts's fake-SqlPool pattern for the
// persistence side. NOT a substitute for Phase 3's real-Postgres tests.

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 5 * 1024 * 1024;

function subscriptionPeriod(overrides: Partial<SubscriptionPeriod> & { userId: string; productSlug: string }): SubscriptionPeriod {
  return {
    id: `sp_${Math.random().toString(36).slice(2)}`,
    razorpaySubscriptionId: 'sub_test',
    razorpayPaymentId: `pay_${Math.random().toString(36).slice(2)}`,
    activationAt: new Date(Date.now() - DAY_MS),
    durationDays: 30,
    refundedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

async function buildDeps(periods: SubscriptionPeriod[]): Promise<TutoringContentDeps> {
  return {
    subscriptionPeriods: fakeSubscriptionPeriodRepository(periods),
    contentItems: fakeContentItemRepository(),
  };
}

function fakeStorage(seed: Readonly<Record<string, { bytes: Buffer; contentType: string }>> = {}): RawDocumentReaderStorage {
  const objects = new Map(Object.entries(seed));
  return {
    async headObject(key) {
      const obj = objects.get(key);
      return obj ? { bytes: obj.bytes.length, contentType: obj.contentType } : null;
    },
    async readObjectBytes(key, maxBytes) {
      const obj = objects.get(key);
      if (!obj) return null;
      if (obj.bytes.length > maxBytes) throw new Error(`object at '${key}' exceeds the ${maxBytes}-byte read cap`);
      return obj.bytes;
    },
  };
}

interface FakeChunkRow {
  content_item_id: string;
  source_version: Date;
  chunk_index: number;
  text: string;
  normalizer_version: number;
  chunker_version: number;
}

function fakePersistencePool(): SqlPool & { chunks: FakeChunkRow[]; contentItemUpdatedAt: Map<string, Date> } {
  const chunks: FakeChunkRow[] = [];
  const contentItemUpdatedAt = new Map<string, Date>();
  let backup: FakeChunkRow[] | null = null;

  async function query(sql: string, params: readonly unknown[] = []): Promise<{ rows: unknown[]; rowCount: number | null }> {
    if (sql === 'BEGIN') {
      backup = chunks.map((c) => ({ ...c }));
      return { rows: [], rowCount: null };
    }
    if (sql === 'COMMIT') {
      backup = null;
      return { rows: [], rowCount: null };
    }
    if (sql === 'ROLLBACK') {
      if (backup) {
        chunks.length = 0;
        chunks.push(...backup);
        backup = null;
      }
      return { rows: [], rowCount: null };
    }
    if (sql.includes('INSERT INTO document_chunks')) {
      const [, contentItemId, sourceVersion, chunkIndex, text, , normalizerVersion, chunkerVersion] =
        params as [string, string, Date, number, string, string, number, number];
      const conflict = chunks.some(
        (c) => c.content_item_id === contentItemId && c.source_version.getTime() === sourceVersion.getTime() && c.chunk_index === chunkIndex,
      );
      if (conflict) return { rows: [], rowCount: 0 };
      chunks.push({ content_item_id: contentItemId, source_version: sourceVersion, chunk_index: chunkIndex, text, normalizer_version: normalizerVersion, chunker_version: chunkerVersion });
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('SELECT updated_at FROM content_items')) {
      const [contentItemId] = params as [string];
      const updatedAt = contentItemUpdatedAt.get(contentItemId);
      return { rows: updatedAt ? [{ updated_at: updatedAt }] : [], rowCount: updatedAt ? 1 : 0 };
    }
    throw new Error(`fakePersistencePool: unrecognized SQL: ${sql}`);
  }

  return {
    chunks,
    contentItemUpdatedAt,
    query,
    async connect() {
      return { query, release: () => undefined };
    },
  };
}

describe('ingestTextDocument', () => {
  it('reads, normalizes, chunks, and publishes a valid published .md document end to end', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'Lesson', assetKind: 'md', storageKey: 'key-1', bytes: '20',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    const current = (await deps.contentItems.findWithAncestorChain(doc.id))![0]!;

    const storage = fakeStorage({ 'key-1': { bytes: Buffer.from('# Heading\n\nSome lesson text.'), contentType: 'text/markdown' } });
    const readerDeps: RawDocumentReaderDeps = { ...deps, storage };
    const pool = fakePersistencePool();
    pool.contentItemUpdatedAt.set(doc.id, current.updatedAt);

    const result = await ingestTextDocument(readerDeps, pool, scope, doc.id, { maxBytes: MAX_BYTES, normalizerVersion: 1, chunkerVersion: 1 });

    expect(result.kind).toBe('PUBLISHED');
    expect((result as { chunkCount: number }).chunkCount).toBeGreaterThan(0);
    expect(pool.chunks.length).toBe((result as { chunkCount: number }).chunkCount);
    expect(pool.chunks[0]!.normalizer_version).toBe(1);
    expect(pool.chunks[0]!.chunker_version).toBe(1);
  });

  it('is idempotent: ingesting the identical document twice persists no duplicate chunks', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'Lesson', assetKind: 'txt', storageKey: 'key-1', bytes: '5',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    const current = (await deps.contentItems.findWithAncestorChain(doc.id))![0]!;

    const storage = fakeStorage({ 'key-1': { bytes: Buffer.from('hello'), contentType: 'text/plain' } });
    const readerDeps: RawDocumentReaderDeps = { ...deps, storage };
    const pool = fakePersistencePool();
    pool.contentItemUpdatedAt.set(doc.id, current.updatedAt);

    const first = await ingestTextDocument(readerDeps, pool, scope, doc.id, { maxBytes: MAX_BYTES, normalizerVersion: 1, chunkerVersion: 1 });
    const second = await ingestTextDocument(readerDeps, pool, scope, doc.id, { maxBytes: MAX_BYTES, normalizerVersion: 1, chunkerVersion: 1 });

    expect(first).toEqual(second);
    expect(pool.chunks.length).toBe((first as { chunkCount: number }).chunkCount); // not doubled
  });

  it.each<[IngestOutcome['kind'], () => Promise<{ readerDeps: RawDocumentReaderDeps; scope: Awaited<ReturnType<typeof resolveTopicDocumentScope>>; docId: string }>]>([
    [
      'NOT_IN_SCOPE',
      async () => {
        const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
        const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
        await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
        // At least one real, published document is needed for scope
        // resolution itself to succeed (an empty allow-list is its own,
        // separate rejection, not this test's concern) -- the id under
        // test below is a DIFFERENT, never-resolved id.
        const inScopeDoc = await createAsset(deps, { owningProductId: 'ai_income_99', parentId: topic.id, title: 'In scope', assetKind: 'txt', storageKey: 'k-in-scope', bytes: '1' });
        await deps.contentItems.setStatus(inScopeDoc.id, 'PUBLISHED');
        const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
        return { readerDeps: { ...deps, storage: fakeStorage() }, scope, docId: 'not-a-real-document' };
      },
    ],
    [
      'UNSUPPORTED_ASSET_KIND',
      async () => {
        const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
        const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
        await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
        const doc = await createAsset(deps, { owningProductId: 'ai_income_99', parentId: topic.id, title: 'PDF', assetKind: 'pdf', storageKey: 'k', bytes: '1' });
        await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
        const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
        return { readerDeps: { ...deps, storage: fakeStorage({ k: { bytes: Buffer.from('%PDF'), contentType: 'application/pdf' } }) }, scope, docId: doc.id };
      },
    ],
  ])('short-circuits to %s before computing or persisting any chunk', async (expectedKind, setup) => {
    const { readerDeps, scope, docId } = await setup();
    const pool = fakePersistencePool();

    const result = await ingestTextDocument(readerDeps, pool, scope, docId, { maxBytes: MAX_BYTES, normalizerVersion: 1, chunkerVersion: 1 });

    expect(result).toEqual({ kind: expectedKind });
    expect(pool.chunks).toHaveLength(0);
  });

  it('propagates STALE_VERSION from publishDocumentChunks when the version changed between read and publish', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, { owningProductId: 'ai_income_99', parentId: topic.id, title: 'Lesson', assetKind: 'txt', storageKey: 'k', bytes: '5' });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    const storage = fakeStorage({ k: { bytes: Buffer.from('hello'), contentType: 'text/plain' } });
    const pool = fakePersistencePool();
    // The fake pool's own content_items row reports a DIFFERENT
    // updated_at than what readTextDocument's ContentItem carries --
    // simulates a replacement committing after the read but before
    // publish reaches its own re-check.
    pool.contentItemUpdatedAt.set(doc.id, new Date('2099-01-01T00:00:00.000Z'));

    const result = await ingestTextDocument({ ...deps, storage }, pool, scope, doc.id, { maxBytes: MAX_BYTES, normalizerVersion: 1, chunkerVersion: 1 });

    expect(result).toEqual({ kind: 'STALE_VERSION' });
    expect(pool.chunks).toHaveLength(0);
  });

  it('short-circuits to EMPTY_CONTENT for a whitespace-only document, before any chunk is computed', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, { owningProductId: 'ai_income_99', parentId: topic.id, title: 'Blank', assetKind: 'txt', storageKey: 'k', bytes: '3' });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    const storage = fakeStorage({ k: { bytes: Buffer.from('   \n  \n'), contentType: 'text/plain' } });
    const pool = fakePersistencePool();

    const result = await ingestTextDocument({ ...deps, storage }, pool, scope, doc.id, { maxBytes: MAX_BYTES, normalizerVersion: 1, chunkerVersion: 1 });

    expect(result).toEqual({ kind: 'EMPTY_CONTENT' });
    expect(pool.chunks).toHaveLength(0);
  });
});

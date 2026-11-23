import { createAsset, createContainer, fakeContentItemRepository, type ContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository, type SubscriptionPeriod } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import {
  retrieveRelevantChunks,
  MAX_QUERY_LENGTH,
  MAX_RESULTS,
  type RetrieveRelevantChunksDeps,
} from './retrieveRelevantChunks';
import type { SqlClient } from './accountingRepository';

// Stage 3, Task 6C-B (CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001). Unit-level
// tests only -- deterministic fakes for both the CMS lifecycle layer
// (reusing rawDocumentReader.test.ts/ingestTextDocument.test.ts's real
// fakeContentItemRepository + resolveTopicDocumentScope infrastructure,
// never a shortcut) and the document_chunks query layer (a crude,
// JS-side lexical-match simulation of the real tsvector/tsquery SQL --
// genuine PostgreSQL full-text semantics, GIN index usage, and
// unnest-pairing correctness are Phase 3's real-Postgres tests, not
// this file's job).
// -----------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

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

async function buildDeps(periods: SubscriptionPeriod[]): Promise<TutoringContentDeps & RetrieveRelevantChunksDeps> {
  return {
    subscriptionPeriods: fakeSubscriptionPeriodRepository(periods),
    contentItems: fakeContentItemRepository(),
  };
}

interface FakeChunkRow {
  content_item_id: string;
  source_version: Date;
  chunk_index: number;
  text: string;
  heading_path: readonly string[];
}

/**
 * A crude JS-side stand-in for the real tsvector/tsquery/unnest SQL:
 * correctly implements the ELIGIBILITY pairing (only a chunk whose own
 * (content_item_id, source_version) exactly matches one of the supplied
 * eligible pairs may ever be considered -- the one piece of this query's
 * logic a unit-level fake both CAN and MUST prove, since it's pure JS
 * logic, not a PostgreSQL-specific feature), plus a simple substring/
 * word-count "relevance" simulation sufficient to test ranking order,
 * limits, and empty-result behavior. Never claims to prove real
 * PostgreSQL full-text-search correctness.
 */
function fakeChunkPool(chunks: readonly FakeChunkRow[]): SqlClient {
  return {
    async query(sql: string, params: readonly unknown[] = []) {
      if (!sql.includes('FROM document_chunks dc')) {
        throw new Error(`fakeChunkPool: unexpected SQL: ${sql}`);
      }
      const [ids, versions, rawQuery, limit] = params as [string[], Date[], string, number];
      const eligiblePairs = new Set(ids.map((id, i) => `${id}|${versions[i]!.getTime()}`));
      const terms = rawQuery.toLowerCase().split(/\s+/).filter(Boolean);

      const matches = chunks
        .filter((c) => eligiblePairs.has(`${c.content_item_id}|${c.source_version.getTime()}`))
        .map((c) => {
          const lowerText = c.text.toLowerCase();
          const rank = terms.reduce((sum, term) => sum + (lowerText.includes(term) ? 1 : 0), 0);
          return { c, rank };
        })
        .filter((m) => m.rank > 0)
        .sort((a, b) => b.rank - a.rank || a.c.content_item_id.localeCompare(b.c.content_item_id) || a.c.chunk_index - b.c.chunk_index)
        .slice(0, limit);

      return {
        rows: matches.map((m) => ({
          content_item_id: m.c.content_item_id,
          source_version: m.c.source_version,
          chunk_index: m.c.chunk_index,
          text: m.c.text,
          heading_path: m.c.heading_path,
        })),
        rowCount: matches.length,
      };
    },
  };
}

async function seedPublishedTopic(
  deps: TutoringContentDeps,
  overrides: { userId?: string } = {},
): Promise<{ topicId: string; documentId: string; productId: string; userId: string; updatedAt: Date }> {
  const productId = 'ai_income_99' as const;
  const userId = overrides.userId ?? 'user_1';
  const topic = await createContainer(deps, { owningProductId: productId, parentId: null, title: 'Topic' });
  await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
  const doc = await createAsset(deps, {
    owningProductId: productId,
    parentId: topic.id,
    title: 'Lesson.md',
    assetKind: 'md',
    storageKey: 'key-1',
    bytes: '10',
  });
  const published = await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
  return { topicId: topic.id, documentId: doc.id, productId, userId, updatedAt: published.updatedAt };
}

describe('retrieveRelevantChunks', () => {
  it('1. a matching query returns the relevant chunk', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, documentId, productId, userId, updatedAt } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);
    const pool = fakeChunkPool([
      { content_item_id: documentId, source_version: updatedAt, chunk_index: 0, text: 'Setup instructions for installing dependencies.', heading_path: ['Setup'] },
    ]);

    const result = await retrieveRelevantChunks(deps, pool, scope, 'installing dependencies');
    expect(result.kind).toBe('RESULTS');
    if (result.kind !== 'RESULTS') throw new Error('unreachable');
    expect(result.chunks).toHaveLength(1);
    expect(result.chunks[0]!.contentItemId).toBe(documentId);
  });

  it('2. an irrelevant query returns no results', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, documentId, productId, userId, updatedAt } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);
    const pool = fakeChunkPool([
      { content_item_id: documentId, source_version: updatedAt, chunk_index: 0, text: 'Setup instructions for installing dependencies.', heading_path: [] },
    ]);

    const result = await retrieveRelevantChunks(deps, pool, scope, 'completely unrelated astronomy');
    expect(result).toEqual({ kind: 'RESULTS', chunks: [] });
  });

  it('3. an empty query is rejected', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, productId, userId } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);
    const result = await retrieveRelevantChunks(deps, fakeChunkPool([]), scope, '   ');
    expect(result).toEqual({ kind: 'EMPTY_QUERY' });
  });

  it('4. a query over the max length is rejected', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, productId, userId } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);
    const result = await retrieveRelevantChunks(deps, fakeChunkPool([]), scope, 'a'.repeat(MAX_QUERY_LENGTH + 1));
    expect(result).toEqual({ kind: 'QUERY_TOO_LONG' });
  });

  it('5. a requested maxResults above the hard ceiling is clamped, never honored as-is', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, documentId, productId, userId, updatedAt } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);
    const chunks: FakeChunkRow[] = Array.from({ length: 30 }, (_, i) => ({
      content_item_id: documentId,
      source_version: updatedAt,
      chunk_index: i,
      text: 'alpha term repeated for ranking',
      heading_path: [],
    }));
    const pool = fakeChunkPool(chunks);

    const result = await retrieveRelevantChunks(deps, pool, scope, 'alpha', { maxResults: 9999 });
    expect(result.kind).toBe('RESULTS');
    if (result.kind !== 'RESULTS') throw new Error('unreachable');
    expect(result.chunks.length).toBeLessThanOrEqual(MAX_RESULTS);
    expect(result.chunks).toHaveLength(MAX_RESULTS);
  });

  it('6. a document that fails the live lifecycle check contributes zero results, even though it is in scope.allowedDocumentIds', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, documentId, productId, userId, updatedAt } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);
    expect(scope.allowedDocumentIds.has(documentId)).toBe(true);

    // Archive the document AFTER scope resolution -- scope.documents'
    // own snapshot still (incorrectly, if trusted) looks fine; only a
    // LIVE re-check catches this.
    await deps.contentItems.setStatus(documentId, 'ARCHIVED');

    const pool = fakeChunkPool([
      { content_item_id: documentId, source_version: updatedAt, chunk_index: 0, text: 'Setup instructions for installing dependencies.', heading_path: [] },
    ]);
    const result = await retrieveRelevantChunks(deps, pool, scope, 'installing dependencies');
    expect(result).toEqual({ kind: 'RESULTS', chunks: [] });
  });

  it('7. a document whose chunks are behind the live version contributes zero results -- never a stale fallback', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, documentId, productId, userId, updatedAt } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);

    // Chunks exist, but under the OLD version -- the document has since
    // been replaced (a fresh updated_at), and re-ingestion has not yet
    // happened. MAX(source_version) would wrongly serve this; the live
    // comparison must not.
    const staleVersion = new Date(updatedAt.getTime() - 60_000);
    await deps.contentItems.updateMetadata(documentId, { title: 'Lesson.md (replaced)' }); // bumps updated_at
    const pool = fakeChunkPool([
      { content_item_id: documentId, source_version: staleVersion, chunk_index: 0, text: 'Setup instructions for installing dependencies.', heading_path: [] },
    ]);
    const result = await retrieveRelevantChunks(deps, pool, scope, 'installing dependencies');
    expect(result).toEqual({ kind: 'RESULTS', chunks: [] });
  });

  it('8. deterministic tie-breaking: equal-rank chunks are ordered by (contentItemId, chunkIndex), not call order', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, documentId, productId, userId, updatedAt } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);
    const pool = fakeChunkPool([
      { content_item_id: documentId, source_version: updatedAt, chunk_index: 2, text: 'alpha alpha', heading_path: [] },
      { content_item_id: documentId, source_version: updatedAt, chunk_index: 0, text: 'alpha alpha', heading_path: [] },
      { content_item_id: documentId, source_version: updatedAt, chunk_index: 1, text: 'alpha alpha', heading_path: [] },
    ]);

    const result = await retrieveRelevantChunks(deps, pool, scope, 'alpha');
    expect(result.kind).toBe('RESULTS');
    if (result.kind !== 'RESULTS') throw new Error('unreachable');
    expect(result.chunks.map((c) => c.chunkIndex)).toEqual([0, 1, 2]);
  });

  it('9. a thrown database error propagates -- never a silent empty-but-successful result', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const { topicId, productId, userId } = await seedPublishedTopic(deps);
    const scope = await resolveTopicDocumentScope(deps, userId, productId, topicId);
    const failingPool: SqlClient = {
      async query() {
        throw new Error('connection reset');
      },
    };

    await expect(retrieveRelevantChunks(deps, failingPool, scope, 'anything')).rejects.toThrow('connection reset');
  });

  it('10. rejects an object that merely looks like a ResolvedScope', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user_1', productSlug: 'ai_income_99' })]);
    const forged = { userId: 'user_1', productId: 'prod_1', topicId: 'topic_1', allowedDocumentIds: new Set(['x']), documents: new Map() };
    await expect(
      retrieveRelevantChunks(deps, fakeChunkPool([]), forged as never, 'anything'),
    ).rejects.toThrow();
  });
});

import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import { InvalidRetrievedChunkError, PostgresDocumentRetriever, type RetrieveRelevantChunksFn } from './postgresDocumentRetriever';
import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import type { RetrievalOutcome, RetrieveRelevantChunksDeps } from './retrieveRelevantChunks';

// Task 6E Phase 6E-1 (CMS-PO-018-STAGE3-TASK6E-AUTH-001). Unit-level only
// -- the injected `fakeRetrieveFn` below stands in for the real
// `retrieveRelevantChunks()` (already independently reviewed under
// CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001), so these tests exercise only
// this adapter's own translation/fail-closed logic, never re-proving
// Task 6C-B's SQL/lifecycle correctness.
// -----------------------------------------------------------------------

async function buildScope() {
  const content: TutoringContentDeps = {
    subscriptionPeriods: fakeSubscriptionPeriodRepository([
      {
        id: 'sp1',
        userId: 'user-plus',
        productSlug: 'ai_income_99',
        razorpaySubscriptionId: 'sub',
        razorpayPaymentId: 'pay',
        activationAt: new Date(Date.now() - 86_400_000),
        durationDays: 30,
        refundedAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]),
    contentItems: fakeContentItemRepository(),
  };
  const topic = await createContainer(content, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
  await content.contentItems.setStatus(topic.id, 'PUBLISHED');
  const doc = await createAsset(content, {
    owningProductId: 'ai_income_99',
    parentId: topic.id,
    title: 'Doc',
    assetKind: 'FILE',
    storageKey: 'k',
    bytes: '1',
  });
  await content.contentItems.setStatus(doc.id, 'PUBLISHED');
  const scope = await resolveTopicDocumentScope(content, 'user-plus', 'ai_income_99', topic.id);
  return { scope, doc, deps: content as unknown as RetrieveRelevantChunksDeps };
}

const DUMMY_POOL = { query: async () => ({ rows: [], rowCount: 0 }) };

describe('PostgresDocumentRetriever', () => {
  it('maps a real-shaped RetrievedChunk[] result into DocumentChunk[], including Date -> ISO sourceVersion', async () => {
    const { scope, doc, deps } = await buildScope();
    const sourceVersion = new Date('2026-01-01T00:00:00.000Z');
    const fakeRetrieveFn: RetrieveRelevantChunksFn = async (): Promise<RetrievalOutcome> => ({
      kind: 'RESULTS',
      chunks: [
        { contentItemId: doc.id, sourceVersion, chunkIndex: 2, text: 'forty dollars weekly', headingPath: ['Pricing', 'Weekly'] },
        { contentItemId: doc.id, sourceVersion, chunkIndex: 5, text: 'another chunk', headingPath: [] },
      ],
    });
    const retriever = new PostgresDocumentRetriever(deps, DUMMY_POOL, fakeRetrieveFn);

    const result = await retriever.retrieve(scope, 'what is the weekly limit', new Map());

    expect(result).toEqual([
      { documentId: doc.id, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 2, headingPath: ['Pricing', 'Weekly'], text: 'forty dollars weekly' },
      { documentId: doc.id, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 5, headingPath: [], text: 'another chunk' },
    ]);
  });

  it('maps EMPTY_QUERY to an empty result, not an error', async () => {
    const { scope, deps } = await buildScope();
    const fakeRetrieveFn: RetrieveRelevantChunksFn = async (): Promise<RetrievalOutcome> => ({ kind: 'EMPTY_QUERY' });
    const retriever = new PostgresDocumentRetriever(deps, DUMMY_POOL, fakeRetrieveFn);

    const result = await retriever.retrieve(scope, '', new Map());
    expect(result).toEqual([]);
  });

  it('maps QUERY_TOO_LONG to an empty result, not an error', async () => {
    const { scope, deps } = await buildScope();
    const fakeRetrieveFn: RetrieveRelevantChunksFn = async (): Promise<RetrievalOutcome> => ({ kind: 'QUERY_TOO_LONG' });
    const retriever = new PostgresDocumentRetriever(deps, DUMMY_POOL, fakeRetrieveFn);

    const result = await retriever.retrieve(scope, 'x'.repeat(600), new Map());
    expect(result).toEqual([]);
  });

  it('propagates a thrown error from retrieveRelevantChunks unchanged (never caught and converted into an empty result)', async () => {
    const { scope, deps } = await buildScope();
    const dbError = new Error('simulated database failure');
    const fakeRetrieveFn: RetrieveRelevantChunksFn = async () => {
      throw dbError;
    };
    const retriever = new PostgresDocumentRetriever(deps, DUMMY_POOL, fakeRetrieveFn);

    await expect(retriever.retrieve(scope, 'a genuine question', new Map())).rejects.toBe(dbError);
  });

  it('throws InvalidRetrievedChunkError, not a silent filter, for a chunk with an empty documentId', async () => {
    const { scope, deps } = await buildScope();
    const fakeRetrieveFn: RetrieveRelevantChunksFn = async (): Promise<RetrievalOutcome> => ({
      kind: 'RESULTS',
      chunks: [{ contentItemId: '', sourceVersion: new Date(), chunkIndex: 0, text: 't', headingPath: [] }],
    });
    const retriever = new PostgresDocumentRetriever(deps, DUMMY_POOL, fakeRetrieveFn);

    await expect(retriever.retrieve(scope, 'q', new Map())).rejects.toBeInstanceOf(InvalidRetrievedChunkError);
  });

  it('throws InvalidRetrievedChunkError for a chunk with an invalid (NaN) sourceVersion', async () => {
    const { scope, doc, deps } = await buildScope();
    const fakeRetrieveFn: RetrieveRelevantChunksFn = async (): Promise<RetrievalOutcome> => ({
      kind: 'RESULTS',
      chunks: [{ contentItemId: doc.id, sourceVersion: new Date(NaN), chunkIndex: 0, text: 't', headingPath: [] }],
    });
    const retriever = new PostgresDocumentRetriever(deps, DUMMY_POOL, fakeRetrieveFn);

    await expect(retriever.retrieve(scope, 'q', new Map())).rejects.toBeInstanceOf(InvalidRetrievedChunkError);
  });

  it('throws InvalidRetrievedChunkError for a chunk with a negative chunkIndex', async () => {
    const { scope, doc, deps } = await buildScope();
    const fakeRetrieveFn: RetrieveRelevantChunksFn = async (): Promise<RetrievalOutcome> => ({
      kind: 'RESULTS',
      chunks: [{ contentItemId: doc.id, sourceVersion: new Date(), chunkIndex: -1, text: 't', headingPath: [] }],
    });
    const retriever = new PostgresDocumentRetriever(deps, DUMMY_POOL, fakeRetrieveFn);

    await expect(retriever.retrieve(scope, 'q', new Map())).rejects.toBeInstanceOf(InvalidRetrievedChunkError);
  });

  it('never reads the supplied corpus argument (it has its own real data source)', async () => {
    const { scope, doc, deps } = await buildScope();
    let corpusTouched = false;
    const corpus = new Proxy(new Map(), {
      get(target, prop, receiver) {
        corpusTouched = true;
        return Reflect.get(target, prop, receiver);
      },
    });
    const fakeRetrieveFn: RetrieveRelevantChunksFn = async (): Promise<RetrievalOutcome> => ({
      kind: 'RESULTS',
      chunks: [{ contentItemId: doc.id, sourceVersion: new Date(), chunkIndex: 0, text: 't', headingPath: [] }],
    });
    const retriever = new PostgresDocumentRetriever(deps, DUMMY_POOL, fakeRetrieveFn);

    await retriever.retrieve(scope, 'q', corpus);
    expect(corpusTouched).toBe(false);
  });
});

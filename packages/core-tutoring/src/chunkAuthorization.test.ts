import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import { assertChunksWithinScope, UnauthorizedChunkError, type DocumentChunk } from './chunkAuthorization';
import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';

async function buildScope() {
  const deps: TutoringContentDeps = {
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
  const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
  await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
  const doc = await createAsset(deps, {
    owningProductId: 'ai_income_99',
    parentId: topic.id,
    title: 'Doc',
    assetKind: 'FILE',
    storageKey: 'k',
    bytes: '1',
  });
  await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
  const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
  return { scope, allowedDocId: doc.id };
}

describe('assertChunksWithinScope (the generation boundary)', () => {
  it('passes silently when every chunk belongs to the allow-list', async () => {
    const { scope, allowedDocId } = await buildScope();
    const chunks: DocumentChunk[] = [
      { documentId: allowedDocId, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'hello' },
    ];
    expect(() => assertChunksWithinScope(scope, chunks)).not.toThrow();
  });

  it('rejects a chunk from an out-of-scope document', async () => {
    const { scope } = await buildScope();
    const chunks: DocumentChunk[] = [
      { documentId: 'foreign-doc', sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'hello' },
    ];
    expect(() => assertChunksWithinScope(scope, chunks)).toThrow(UnauthorizedChunkError);
  });

  it('DEFENSE-IN-DEPTH: catches an out-of-scope chunk even when a buggy retriever is simulated as having already returned it', async () => {
    const { scope, allowedDocId } = await buildScope();
    // Simulate exactly the Stage 1 prototype's own "simulated retrieval
    // bug" test: a chunk from a document outside the allow-list is
    // injected directly, bypassing whatever the retriever itself would
    // have filtered.
    const simulatedBuggyRetrievalResult: DocumentChunk[] = [
      { documentId: allowedDocId, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'legitimate' },
      {
        documentId: 'leaked-from-another-topic',
        sourceVersion: '2026-01-01T00:00:00.000Z',
        chunkIndex: 0,
        headingPath: [],
        text: 'should never reach generation',
      },
    ];
    expect(() => assertChunksWithinScope(scope, simulatedBuggyRetrievalResult)).toThrow(UnauthorizedChunkError);
  });

  it('rejects the entire batch on the FIRST unauthorized chunk — never silently drops it and continues with the rest', async () => {
    const { scope, allowedDocId } = await buildScope();
    const chunks: DocumentChunk[] = [
      { documentId: 'foreign', sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'bad' },
      { documentId: allowedDocId, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'good' },
    ];
    expect(() => assertChunksWithinScope(scope, chunks)).toThrow(UnauthorizedChunkError);
  });
});

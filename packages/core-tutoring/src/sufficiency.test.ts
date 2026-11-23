import { describe, expect, it } from 'vitest';

import { DeterministicFakeSufficiencyClassifier } from './sufficiency';
import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository } from '@acos/core-subscriptions';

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
  const doc = await createAsset(deps, { owningProductId: 'ai_income_99', parentId: topic.id, title: 'Doc', assetKind: 'FILE', storageKey: 'k', bytes: '1' });
  await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
  return { scope: await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id), docId: doc.id };
}

describe('DeterministicFakeSufficiencyClassifier', () => {
  it('UNSUPPORTED when there are no candidate chunks at all (explicit no-answer, not a silent fallback)', async () => {
    const { scope } = await buildScope();
    const result = new DeterministicFakeSufficiencyClassifier().classify(scope, 'anything', []);
    expect(result.label).toBe('UNSUPPORTED');
    expect(result.supportingChunks).toHaveLength(0);
  });

  it('UNSUPPORTED for a topically-unrelated candidate (a lookalike that does not actually cover the question terms)', async () => {
    const { scope, docId } = await buildScope();
    const result = new DeterministicFakeSufficiencyClassifier().classify(scope, 'what is the weekly printing limit', [
      {
        documentId: docId,
        sourceVersion: '2026-01-01T00:00:00.000Z',
        chunkIndex: 0,
        headingPath: [],
        text: 'this page discusses an entirely different subject with no overlap',
      },
    ]);
    expect(result.label).toBe('UNSUPPORTED');
  });

  it('FULLY_SUPPORTED when a candidate chunk covers the question terms well', async () => {
    const { scope, docId } = await buildScope();
    const result = new DeterministicFakeSufficiencyClassifier().classify(scope, 'what is the weekly limit', [
      {
        documentId: docId,
        sourceVersion: '2026-01-01T00:00:00.000Z',
        chunkIndex: 0,
        headingPath: [],
        text: 'the weekly limit is clearly stated here',
      },
    ]);
    expect(result.label).toBe('FULLY_SUPPORTED');
    expect(result.supportingChunks).toHaveLength(1);
  });

  it('PARTIALLY_SUPPORTED when a candidate chunk covers only some question terms (below the full-coverage threshold but above the partial one)', async () => {
    const { scope, docId } = await buildScope();
    // Question has 5 terms (what/is/the/weekly/limit); this chunk covers
    // only "weekly" and "limit" (2/5 = 0.4) -- below FULL_COVERAGE_THRESHOLD
    // (0.6) but above PARTIAL_COVERAGE_THRESHOLD (0.3).
    const result = new DeterministicFakeSufficiencyClassifier().classify(scope, 'what is the weekly limit', [
      { documentId: docId, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'weekly limit mentioned only in passing' },
    ]);
    expect(result.label).toBe('PARTIALLY_SUPPORTED');
    expect(result.supportingChunks).toHaveLength(1);
  });

  it('UNSUPPORTED when coverage falls below even the partial threshold', async () => {
    const { scope, docId } = await buildScope();
    // Covers only "the" (1/5 = 0.2), below PARTIAL_COVERAGE_THRESHOLD (0.3).
    const result = new DeterministicFakeSufficiencyClassifier().classify(scope, 'what is the weekly limit', [
      { documentId: docId, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'the quick brown fox jumps' },
    ]);
    expect(result.label).toBe('UNSUPPORTED');
  });
});

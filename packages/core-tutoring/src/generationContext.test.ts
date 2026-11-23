import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import { UnauthorizedChunkError } from './chunkAuthorization';
import { buildGenerationContext } from './generationContext';
import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import type { SufficiencyResult } from './sufficiency';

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

const SOURCE_VERSION = '2026-01-01T00:00:00.000Z';

describe('buildGenerationContext (Decision 6: structured evidence delimitation)', () => {
  it('carries the question and the evidence label/items through as separate, typed fields -- never concatenated into one string', async () => {
    const { scope, docId } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [], text: 'forty dollars weekly' }],
      unsupportedElements: [],
    };
    const context = buildGenerationContext(scope, 'what is the weekly limit', evidence);
    expect(context.question).toBe('what is the weekly limit');
    expect(context.evidenceLabel).toBe('FULLY_SUPPORTED');
    expect(context.evidenceItems).toEqual(evidence.supportingChunks);
    // Structural proof of delimitation: the object has exactly these
    // three fields, no single pre-formatted "prompt" string field exists
    // anywhere for evidence text to be interpolated into.
    expect(Object.keys(context).sort()).toEqual(['evidenceItems', 'evidenceLabel', 'question']);
  });

  it('DEFENSE-IN-DEPTH: rejects evidence containing a chunk from outside the resolved scope, even if an upstream check already should have caught it', async () => {
    const { scope } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [
        { documentId: 'leaked-from-elsewhere', sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [], text: 'should never reach generation' },
      ],
      unsupportedElements: [],
    };
    expect(() => buildGenerationContext(scope, 'anything', evidence)).toThrow(UnauthorizedChunkError);
  });
});

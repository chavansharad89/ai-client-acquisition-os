import { describe, expect, it } from 'vitest';

import type { DocumentChunk } from './chunkAuthorization';
import { LexicalDocumentRetriever } from './retrieval';

// isResolvedScope/assertResolvedScope are exercised via scope.test.ts's
// public resolution path; here we only need a scope-shaped value the
// retriever will accept, so we resolve one minimally via the same
// public function rather than constructing a fake — consistent with
// "never construct a ResolvedScope outside its own module" everywhere
// in this package, tests included.
import { fakeContentItemRepository, createAsset, createContainer } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository } from '@acos/core-subscriptions';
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
  const docA = await createAsset(deps, {
    owningProductId: 'ai_income_99',
    parentId: topic.id,
    title: 'A',
    assetKind: 'FILE',
    storageKey: 'a',
    bytes: '1',
  });
  await deps.contentItems.setStatus(docA.id, 'PUBLISHED');
  return { scope: await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id), docA };
}

describe('LexicalDocumentRetriever', () => {
  it('only ever reads chunks belonging to documents in the scope allow-list, ignoring anything else in the corpus', async () => {
    const { scope, docA } = await buildScope();
    const corpus = new Map<string, readonly DocumentChunk[]>([
      [
        docA.id,
        [{ documentId: docA.id, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'refund policy applies for thirty days' }],
      ],
      [
        'outside-the-scope-entirely',
        [
          {
            documentId: 'outside-the-scope-entirely',
            sourceVersion: '2026-01-01T00:00:00.000Z',
            chunkIndex: 0,
            headingPath: [],
            text: 'refund policy also here',
          },
        ],
      ],
    ]);
    const retriever = new LexicalDocumentRetriever();
    const results = retriever.retrieve(scope, 'what is the refund policy', corpus);
    expect(results.every((chunk) => chunk.documentId === docA.id)).toBe(true);
  });

  it('returns no candidates for a question with no term overlap in any allowed document', async () => {
    const { scope, docA } = await buildScope();
    const corpus = new Map<string, readonly DocumentChunk[]>([
      [
        docA.id,
        [{ documentId: docA.id, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [], text: 'refund policy applies for thirty days' }],
      ],
    ]);
    const results = new LexicalDocumentRetriever().retrieve(scope, 'unrelated completely different topic zzz', corpus);
    expect(results).toHaveLength(0);
  });
});

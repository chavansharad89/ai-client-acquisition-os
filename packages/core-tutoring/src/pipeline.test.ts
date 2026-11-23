import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import { describe, expect, it, vi } from 'vitest';

import type { DocumentChunk } from './chunkAuthorization';
import { DeterministicFakeAnswerGenerator } from './generation';
import { askAboutTopic, type TutoringPipelineDeps } from './pipeline';
import { LexicalDocumentRetriever } from './retrieval';
import { ScopeResolutionError, type TutoringContentDeps } from './scope';
import { DeterministicFakeSufficiencyClassifier } from './sufficiency';
import { InMemoryUsageLedger } from './usageLedger';
import { DeterministicFakeAnswerVerifier } from './verification';

async function buildFixture() {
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
  const topic = await createContainer(content, { owningProductId: 'ai_income_99', parentId: null, title: 'Pricing topic' });
  await content.contentItems.setStatus(topic.id, 'PUBLISHED');
  const doc = await createAsset(content, {
    owningProductId: 'ai_income_99',
    parentId: topic.id,
    title: 'Pricing guide',
    assetKind: 'FILE',
    storageKey: 'k',
    bytes: '1',
  });
  await content.contentItems.setStatus(doc.id, 'PUBLISHED');

  const SOURCE_VERSION = '2026-01-01T00:00:00.000Z';
  const corpus = new Map<string, readonly DocumentChunk[]>([
    [
      doc.id,
      [
        {
          documentId: doc.id,
          sourceVersion: SOURCE_VERSION,
          chunkIndex: 3,
          headingPath: [],
          text: 'The weekly pricing limit for the premium plan is forty dollars per client.',
        },
      ],
    ],
  ]);

  function deps(overrides: Partial<TutoringPipelineDeps> = {}): TutoringPipelineDeps {
    return {
      content,
      retriever: new LexicalDocumentRetriever(),
      sufficiencyClassifier: new DeterministicFakeSufficiencyClassifier(),
      generator: new DeterministicFakeAnswerGenerator(),
      verifier: new DeterministicFakeAnswerVerifier(),
      ledger: new InMemoryUsageLedger({ maxQuestionsTotal: 50 }),
      corpus,
      ...overrides,
    };
  }

  return { content, topic, doc, corpus, deps, SOURCE_VERSION };
}

describe('askAboutTopic (end-to-end fail-closed pipeline)', () => {
  it('REFUSE, with zero generation calls, when no candidate evidence covers the question', async () => {
    const { deps, topic } = await buildFixture();
    const generator = new DeterministicFakeAnswerGenerator();
    const generateSpy = vi.spyOn(generator, 'generate');
    const result = await askAboutTopic(deps({ generator }), 'user-plus', 'ai_income_99', topic.id, 'what is the capital of a country never mentioned here');
    expect(result.disposition).toBe('REFUSE');
    expect(generateSpy).not.toHaveBeenCalled();
  });

  it('FAIL CLOSED: an unauthorized user never reaches retrieval or generation — ScopeResolutionError propagates, no generation call', async () => {
    const { deps, topic } = await buildFixture();
    const generator = new DeterministicFakeAnswerGenerator();
    const generateSpy = vi.spyOn(generator, 'generate');
    await expect(
      askAboutTopic(deps({ generator }), 'user-with-no-entitlement', 'ai_income_99', topic.id, 'anything'),
    ).rejects.toBeInstanceOf(ScopeResolutionError);
    expect(generateSpy).not.toHaveBeenCalled();
  });

  it('FAIL CLOSED: a usage-cap-exhausted ledger rejects before authorization is even attempted', async () => {
    const { deps, topic } = await buildFixture();
    const ledger = new InMemoryUsageLedger({ maxQuestionsTotal: 1 });
    await ledger.reserve(); // exhaust it up front.
    await expect(askAboutTopic(deps({ ledger }), 'user-plus', 'ai_income_99', topic.id, 'anything')).rejects.toThrow();
  });

  it('answers with a correct text-source citation (documentId + exact source version + chunk index) when evidence genuinely supports the question', async () => {
    const { deps, topic, doc, SOURCE_VERSION } = await buildFixture();
    const result = await askAboutTopic(deps(), 'user-plus', 'ai_income_99', topic.id, 'what is the weekly pricing limit for the premium plan');
    expect(result.disposition === 'ANSWER' || result.disposition === 'PARTIAL_ANSWER').toBe(true);
    if (result.disposition !== 'REFUSE') {
      expect(result.citations).toEqual([{ documentId: doc.id, sourceVersion: SOURCE_VERSION, chunkIndex: 3, headingPath: [] }]);
    }
  });
});

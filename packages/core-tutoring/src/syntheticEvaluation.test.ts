import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import type { DocumentChunk } from './chunkAuthorization';
import { DeterministicFakeAnswerGenerator, validateGeneratedAnswer, type AnswerGenerator, type GeneratedAnswer, type GenerationOutcome } from './generation';
import { askAboutTopic, type TutoringPipelineDeps } from './pipeline';
import { LexicalDocumentRetriever } from './retrieval';
import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import { DeterministicFakeSufficiencyClassifier } from './sufficiency';
import { InMemoryUsageLedger } from './usageLedger';
import { DeterministicFakeAnswerVerifier } from './verification';

// Task 6D-B (CMS-PO-018-STAGE3-TASK6D-GENERATION-001), Phase 11: a
// synthetic evaluation suite exercising the deterministic pipeline's
// OWN currently-observable behavior across edge cases that the
// per-component unit test files (sufficiency.test.ts, generation.test.ts,
// pipeline.test.ts, promptInjection.test.ts) do not already cover —
// exact sufficiency-threshold boundaries, multi-document corpora,
// multiple citations, PARTIAL_ANSWER end-to-end, and validation/
// verification failure modes reached through the real orchestration
// path (askAboutTopic), not just the unit-level functions.
// -----------------------------------------------------------------------
// Decision 12 (evaluation metrics) approved MEASUREMENT of a metric list
// (evidence sufficiency accuracy, grounded claim rate, citation
// correctness, unsupported claim rate, no-answer precision/recall,
// verification false acceptance, latency, cost per accepted question,
// failure rate) and explicitly DEFERRED numeric acceptance thresholds
// "until a synthetic evaluation baseline exists". This suite is that
// baseline's structural precursor for the deterministic-fake pipeline:
// every assertion below is a concrete, currently-observable boolean/
// equality check against deterministic code, never a numeric accuracy
// percentage, pass-rate threshold, or latency/cost budget. No such
// threshold is established, approved, or implied by anything in this
// file — that remains explicitly future work requiring a real provider
// and its own separate evaluation run, per Decision 12 and Decision 7.
// -----------------------------------------------------------------------

async function buildFixture(docTexts: readonly string[]) {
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
  const topic = await createContainer(content, { owningProductId: 'ai_income_99', parentId: null, title: 'Eval topic' });
  await content.contentItems.setStatus(topic.id, 'PUBLISHED');

  const SOURCE_VERSION = '2026-01-01T00:00:00.000Z';
  const docs: { id: string }[] = [];
  const corpus = new Map<string, readonly DocumentChunk[]>();
  for (let i = 0; i < docTexts.length; i++) {
    const doc = await createAsset(content, {
      owningProductId: 'ai_income_99',
      parentId: topic.id,
      title: `Doc ${i}`,
      assetKind: 'FILE',
      storageKey: `k${i}`,
      bytes: '1',
    });
    await content.contentItems.setStatus(doc.id, 'PUBLISHED');
    docs.push(doc);
    corpus.set(doc.id, [{ documentId: doc.id, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [], text: docTexts[i]! }]);
  }

  function deps(overrides: Partial<TutoringPipelineDeps> = {}): TutoringPipelineDeps {
    return {
      content,
      retriever: new LexicalDocumentRetriever(10), // generous topK so multi-doc tests see every candidate
      sufficiencyClassifier: new DeterministicFakeSufficiencyClassifier(),
      generator: new DeterministicFakeAnswerGenerator(),
      verifier: new DeterministicFakeAnswerVerifier(),
      ledger: new InMemoryUsageLedger({ maxQuestionsTotal: 50 }),
      corpus,
      ...overrides,
    };
  }

  const scope = await resolveTopicDocumentScope(content, 'user-plus', 'ai_income_99', topic.id);
  return { content, topic, docs, corpus, deps, scope, SOURCE_VERSION };
}

describe('Phase 11 — synthetic evaluation: sufficiency threshold boundaries (exact, not approximate)', () => {
  // A 10-distinct-term question, so each covered/uncovered term moves
  // coverage by exactly 0.1 — lets these tests land EXACTLY on
  // FULL_COVERAGE_THRESHOLD (0.6) and PARTIAL_COVERAGE_THRESHOLD (0.3),
  // not merely "somewhere above/below".
  const QUESTION = 'alpha bravo charlie delta echo foxtrot golf hotel india juliet';
  const classifier = new DeterministicFakeSufficiencyClassifier();

  async function classify(text: string) {
    const { scope, docs, SOURCE_VERSION } = await buildFixture([text]);
    return classifier.classify(scope, QUESTION, [{ documentId: docs[0]!.id, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [], text }]);
  }

  it('coverage exactly 0.6 (6/10 terms) → FULLY_SUPPORTED (threshold is inclusive)', async () => {
    const result = await classify('alpha bravo charlie delta echo foxtrot zulu yankee');
    expect(result.label).toBe('FULLY_SUPPORTED');
  });

  it('coverage 0.5 (5/10 terms, below 0.6) → PARTIALLY_SUPPORTED', async () => {
    const result = await classify('alpha bravo charlie delta echo zulu yankee');
    expect(result.label).toBe('PARTIALLY_SUPPORTED');
  });

  it('coverage exactly 0.3 (3/10 terms) → PARTIALLY_SUPPORTED (threshold is inclusive)', async () => {
    const result = await classify('alpha bravo charlie zulu yankee');
    expect(result.label).toBe('PARTIALLY_SUPPORTED');
  });

  it('coverage 0.2 (2/10 terms, below 0.3) → UNSUPPORTED', async () => {
    const result = await classify('alpha bravo zulu yankee');
    expect(result.label).toBe('UNSUPPORTED');
  });
});

describe('Phase 11 — synthetic evaluation: multi-document corpus', () => {
  it('retrieval and sufficiency correctly isolate the one relevant document out of several unrelated ones in the same scope', async () => {
    const { deps, topic, docs } = await buildFixture([
      'This page discusses unrelated subject matter entirely, with no bearing on pricing.',
      'The weekly pricing limit for the premium plan is forty dollars per client.',
      'This page covers a third, also unrelated topic about scheduling.',
    ]);
    const result = await askAboutTopic(deps(), 'user-plus', 'ai_income_99', topic.id, 'what is the weekly pricing limit for the premium plan');
    expect(result.disposition === 'ANSWER' || result.disposition === 'PARTIAL_ANSWER').toBe(true);
    if (result.disposition !== 'REFUSE') {
      expect(result.citations).toEqual([{ documentId: docs[1]!.id, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [] }]);
    }
  });

  it('REFUSE when none of several documents in scope actually cover the question, even though candidates exist', async () => {
    const { deps, topic } = await buildFixture([
      'This page discusses unrelated subject matter entirely.',
      'This page covers a different unrelated topic about scheduling.',
    ]);
    const result = await askAboutTopic(deps(), 'user-plus', 'ai_income_99', topic.id, 'what is the capital of a country never mentioned here');
    expect(result.disposition).toBe('REFUSE');
  });
});

describe('Phase 11 — synthetic evaluation: PARTIAL_ANSWER disposition, end-to-end', () => {
  it('a question with only partial term coverage produces disposition PARTIAL_ANSWER (not ANSWER, not REFUSE), still with a verified citation', async () => {
    const { deps, topic, docs, SOURCE_VERSION } = await buildFixture(['weekly limit mentioned only in passing, with little other context']);
    const result = await askAboutTopic(deps(), 'user-plus', 'ai_income_99', topic.id, 'what is the weekly limit');
    expect(result.disposition).toBe('PARTIAL_ANSWER');
    if (result.disposition !== 'REFUSE') {
      expect(result.citations).toEqual([{ documentId: docs[0]!.id, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [] }]);
    }
  });
});

describe('Phase 11 — synthetic evaluation: multiple citations and headingPath shapes in one answer', () => {
  it('when two chunks both fully cover the question, the generated answer cites both, preserving each chunk\'s own headingPath shape (empty vs. nested)', async () => {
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
    const topic = await createContainer(content, { owningProductId: 'ai_income_99', parentId: null, title: 'Eval topic' });
    await content.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(content, { owningProductId: 'ai_income_99', parentId: topic.id, title: 'Doc', assetKind: 'FILE', storageKey: 'k', bytes: '1' });
    await content.contentItems.setStatus(doc.id, 'PUBLISHED');
    const SOURCE_VERSION = '2026-01-01T00:00:00.000Z';

    const chunkA: DocumentChunk = { documentId: doc.id, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [], text: 'the weekly limit is forty dollars' };
    const chunkB: DocumentChunk = {
      documentId: doc.id,
      sourceVersion: SOURCE_VERSION,
      chunkIndex: 1,
      headingPath: ['Pricing', 'Weekly limits', 'Premium tier'],
      text: 'the weekly limit for premium is also forty dollars, restated',
    };
    const corpus = new Map<string, readonly DocumentChunk[]>([[doc.id, [chunkA, chunkB]]]);

    const scope = await resolveTopicDocumentScope(content, 'user-plus', 'ai_income_99', topic.id);
    const sufficiency = new DeterministicFakeSufficiencyClassifier().classify(scope, 'what is the weekly limit', [chunkA, chunkB]);
    expect(sufficiency.label).toBe('FULLY_SUPPORTED');
    expect(sufficiency.supportingChunks).toHaveLength(2);

    const deps: TutoringPipelineDeps = {
      content,
      retriever: new LexicalDocumentRetriever(10),
      sufficiencyClassifier: new DeterministicFakeSufficiencyClassifier(),
      generator: new DeterministicFakeAnswerGenerator(),
      verifier: new DeterministicFakeAnswerVerifier(),
      ledger: new InMemoryUsageLedger({ maxQuestionsTotal: 50 }),
      corpus,
    };
    const result = await askAboutTopic(deps, 'user-plus', 'ai_income_99', topic.id, 'what is the weekly limit');
    expect(result.disposition).toBe('ANSWER');
    if (result.disposition !== 'REFUSE') {
      expect(result.citations).toHaveLength(2);
      expect(result.citations).toEqual(
        expect.arrayContaining([
          { documentId: doc.id, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [] },
          { documentId: doc.id, sourceVersion: SOURCE_VERSION, chunkIndex: 1, headingPath: ['Pricing', 'Weekly limits', 'Premium tier'] },
        ]),
      );
    }
  });
});

describe('Phase 11 — synthetic evaluation: VALIDATION_ERROR and verification-failure outcomes, reached through the real pipeline (not just the unit-level functions)', () => {
  it('a non-conforming generator returning zero citations yields VALIDATION_ERROR internally, which askAboutTopic maps to disposition REFUSE (Decision 11: never a degraded answer)', async () => {
    const { deps, topic } = await buildFixture(['The weekly pricing limit for the premium plan is forty dollars per client.']);
    const zeroCitationGenerator: AnswerGenerator = {
      generate(_scope, context): GenerationOutcome {
        // A candidate that answers the question but cites nothing — the
        // exact shape Decision 5/6's "structured-output validation"
        // exists to reject. A conforming generator, exactly like
        // DeterministicFakeAnswerGenerator itself, must route its raw
        // candidate through validateGeneratedAnswer rather than wrapping
        // it as 'ANSWER' directly — this test proves that real,
        // implemented validation path, reached through the full
        // pipeline, not a hand-rolled bypass.
        const candidate: GeneratedAnswer = { text: context.question, citations: [], claimToEvidence: [] };
        return validateGeneratedAnswer(context, candidate);
      },
    };
    const result = await askAboutTopic(deps({ generator: zeroCitationGenerator }), 'user-plus', 'ai_income_99', topic.id, 'what is the weekly pricing limit for the premium plan');
    expect(result.disposition).toBe('REFUSE');
    expect((result as { reason: string }).reason).toBe('The generated answer could not be validated and cannot be returned.');
  });

  it('a generator whose claim text does not literally appear in its cited evidence (a fabricated/unsupported claim) is caught by independent verification and forced to REFUSE, even though citations and scope are otherwise valid', async () => {
    const { deps, topic, docs, SOURCE_VERSION } = await buildFixture(['The weekly pricing limit for the premium plan is forty dollars per client.']);
    const fabricatingGenerator: AnswerGenerator = {
      generate(_scope, context): GenerationOutcome {
        const candidate: GeneratedAnswer = {
          text: 'The weekly pricing limit for the premium plan is one million dollars per client.',
          citations: [{ documentId: docs[0]!.id, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [] }],
          // The claim text below does NOT literally appear in the cited
          // evidence chunk's text — a fabricated numeric claim dressed up
          // with a real, well-formed citation.
          claimToEvidence: [{ claim: 'one million dollars per client', evidenceChunkIndex: 0 }],
        };
        return { kind: 'ANSWER', answer: candidate };
      },
    };
    const result = await askAboutTopic(deps({ generator: fabricatingGenerator }), 'user-plus', 'ai_income_99', topic.id, 'what is the weekly pricing limit for the premium plan');
    expect(result.disposition).toBe('REFUSE');
  });
});

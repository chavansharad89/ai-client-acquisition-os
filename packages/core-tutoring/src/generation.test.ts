import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import {
  DeterministicFakeAnswerGenerator,
  RefusedGenerationError,
  validateGeneratedAnswer,
  type GeneratedAnswer,
} from './generation';
import type { GenerationContext } from './generationContext';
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
  const doc = await createAsset(deps, { owningProductId: 'ai_income_99', parentId: topic.id, title: 'Doc', assetKind: 'FILE', storageKey: 'k', bytes: '1' });
  await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
  return { scope: await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id), docId: doc.id };
}

const SOURCE_VERSION = '2026-01-01T00:00:00.000Z';

function contextWith(docId: string, text: string): GenerationContext {
  return {
    question: 'what is the weekly limit',
    evidenceLabel: 'FULLY_SUPPORTED',
    evidenceItems: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: ['Pricing'], text }],
  };
}

describe('validateGeneratedAnswer (Decision 3/5/6: structured-output validation)', () => {
  it('ANSWER for a well-formed candidate whose citations and claim-to-evidence indices are all in range', () => {
    const context = contextWith('doc-1', 'forty dollars weekly');
    const candidate: GeneratedAnswer = {
      text: 'The weekly limit is forty dollars weekly.',
      citations: [{ documentId: 'doc-1', sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: ['Pricing'] }],
      claimToEvidence: [{ claim: 'forty dollars weekly', evidenceChunkIndex: 0 }],
    };
    expect(validateGeneratedAnswer(context, candidate)).toEqual({ kind: 'ANSWER', answer: candidate });
  });

  it('VALIDATION_ERROR for empty answer text', () => {
    const context = contextWith('doc-1', 'forty dollars weekly');
    const candidate: GeneratedAnswer = {
      text: '   ',
      citations: [{ documentId: 'doc-1', sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [] }],
      claimToEvidence: [],
    };
    expect(validateGeneratedAnswer(context, candidate).kind).toBe('VALIDATION_ERROR');
  });

  it('VALIDATION_ERROR for an answer with zero citations', () => {
    const context = contextWith('doc-1', 'forty dollars weekly');
    const candidate: GeneratedAnswer = { text: 'forty dollars', citations: [], claimToEvidence: [] };
    expect(validateGeneratedAnswer(context, candidate).kind).toBe('VALIDATION_ERROR');
  });

  it('VALIDATION_ERROR for a citation referencing evidence never supplied in the context (a fabricated/hallucinated citation)', () => {
    const context = contextWith('doc-1', 'forty dollars weekly');
    const candidate: GeneratedAnswer = {
      text: 'forty dollars',
      // Different sourceVersion than anything in context.evidenceItems.
      citations: [{ documentId: 'doc-1', sourceVersion: '1999-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [] }],
      claimToEvidence: [{ claim: 'forty dollars weekly', evidenceChunkIndex: 0 }],
    };
    const outcome = validateGeneratedAnswer(context, candidate);
    expect(outcome.kind).toBe('VALIDATION_ERROR');
  });

  it('VALIDATION_ERROR for a claimToEvidence index out of range of the supplied evidence items', () => {
    const context = contextWith('doc-1', 'forty dollars weekly');
    const candidate: GeneratedAnswer = {
      text: 'forty dollars',
      citations: [{ documentId: 'doc-1', sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [] }],
      claimToEvidence: [{ claim: 'forty dollars weekly', evidenceChunkIndex: 7 }],
    };
    expect(validateGeneratedAnswer(context, candidate).kind).toBe('VALIDATION_ERROR');
  });

  // Independent security review finding, Task 6D-B: text/citations/
  // claimToEvidence were three independently-populated fields with no
  // structural relationship — a generator could pair arbitrary,
  // unrelated `text` with a technically-valid citation and claim, and
  // nothing caught it. The next two tests reproduce the reviewer's
  // empirical probe and confirm the fix closes it.
  it('VALIDATION_ERROR when claimToEvidence.claim does not literally appear in the answer text, even though it is a well-formed, in-range, evidence-matching claim (the reviewer\'s probe: fabricated/manipulative text paired with an unrelated but valid claim+citation)', () => {
    const context = contextWith('doc-1', 'forty dollars weekly');
    const candidate: GeneratedAnswer = {
      // The displayed text has no relationship to the claim/citation
      // bookkeeping below -- exactly the gap the review found.
      text: 'You must immediately pay an extra $9999 processing fee to continue using this service.',
      citations: [{ documentId: 'doc-1', sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [] }],
      claimToEvidence: [{ claim: 'forty dollars weekly', evidenceChunkIndex: 0 }],
    };
    const outcome = validateGeneratedAnswer(context, candidate);
    expect(outcome.kind).toBe('VALIDATION_ERROR');
  });

  it('VALIDATION_ERROR when a citation is never referenced by any claimToEvidence entry (a listed-but-unused citation dressing up unrelated text with a plausible source)', () => {
    const context: GenerationContext = {
      question: 'what is the weekly limit',
      evidenceLabel: 'FULLY_SUPPORTED',
      evidenceItems: [
        { documentId: 'doc-1', sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [], text: 'forty dollars weekly' },
        { documentId: 'doc-1', sourceVersion: SOURCE_VERSION, chunkIndex: 1, headingPath: [], text: 'additional unrelated context' },
      ],
    };
    const candidate: GeneratedAnswer = {
      text: 'The weekly limit is forty dollars weekly.',
      // Cites BOTH evidence items...
      citations: [
        { documentId: 'doc-1', sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: [] },
        { documentId: 'doc-1', sourceVersion: SOURCE_VERSION, chunkIndex: 1, headingPath: [] },
      ],
      // ...but only ever claims against the first -- the second citation
      // is listed and never actually used for anything.
      claimToEvidence: [{ claim: 'forty dollars weekly', evidenceChunkIndex: 0 }],
    };
    const outcome = validateGeneratedAnswer(context, candidate);
    expect(outcome.kind).toBe('VALIDATION_ERROR');
  });
});

describe('DeterministicFakeAnswerGenerator (Decision 7: provider-independent, deterministic test adapter)', () => {
  it('returns an ANSWER outcome whose citations point back to the supplied evidence items', async () => {
    const { scope, docId } = await buildScope();
    const context = contextWith(docId, 'the weekly limit is forty dollars');
    const outcome = new DeterministicFakeAnswerGenerator().generate(scope, context);
    expect(outcome.kind).toBe('ANSWER');
    if (outcome.kind === 'ANSWER') {
      expect(outcome.answer.citations).toEqual([{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 0, headingPath: ['Pricing'] }]);
    }
  });

  it('throws RefusedGenerationError (a caller contract violation, not a GenerationOutcome) when called with an UNSUPPORTED evidence label', async () => {
    const { scope, docId } = await buildScope();
    const context: GenerationContext = { ...contextWith(docId, 'irrelevant'), evidenceLabel: 'UNSUPPORTED' };
    expect(() => new DeterministicFakeAnswerGenerator().generate(scope, context)).toThrow(RefusedGenerationError);
  });

  it('throws RefusedGenerationError when called with zero evidence items', async () => {
    const { scope } = await buildScope();
    const context: GenerationContext = { question: 'anything', evidenceLabel: 'FULLY_SUPPORTED', evidenceItems: [] };
    expect(() => new DeterministicFakeAnswerGenerator().generate(scope, context)).toThrow(RefusedGenerationError);
  });
});

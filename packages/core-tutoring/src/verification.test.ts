import { describe, expect, it } from 'vitest';

import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import { DeterministicFakeAnswerVerifier } from './verification';
import type { GeneratedAnswer } from './generation';
import type { SufficiencyResult } from './sufficiency';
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

describe('DeterministicFakeAnswerVerifier', () => {
  const SOURCE_VERSION = '2026-01-01T00:00:00.000Z';

  it('verifies an answer whose claim literally appears in its cited evidence chunk', async () => {
    const { scope, docId } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [], text: 'the weekly limit is forty dollars' }],
      unsupportedElements: [],
    };
    const answer: GeneratedAnswer = {
      text: 'Summary: the weekly limit is forty dollars.',
      citations: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [] }],
      claimToEvidence: [{ claim: 'the weekly limit is forty dollars', evidenceChunkIndex: 0 }],
    };
    const result = new DeterministicFakeAnswerVerifier().verify(scope, answer, evidence);
    expect(result.verified).toBe(true);
  });

  it('REJECTS an answer whose claim does not literally appear in its cited evidence chunk (a fabricated/unsupported claim)', async () => {
    const { scope, docId } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [], text: 'the weekly limit is forty dollars' }],
      unsupportedElements: [],
    };
    const answer: GeneratedAnswer = {
      text: 'one hundred dollars',
      citations: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [] }],
      claimToEvidence: [{ claim: 'the weekly limit is one hundred dollars', evidenceChunkIndex: 0 }],
    };
    const result = new DeterministicFakeAnswerVerifier().verify(scope, answer, evidence);
    expect(result.verified).toBe(false);
    expect(result.unsupportedClaimIndices).toEqual([0]);
  });

  it('REJECTS a claim citing a non-existent evidence-chunk index (an invalid citation)', async () => {
    const { scope, docId } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [], text: 'the weekly limit is forty dollars' }],
      unsupportedElements: [],
    };
    const answer: GeneratedAnswer = {
      text: 'forty dollars',
      citations: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [] }],
      claimToEvidence: [{ claim: 'the weekly limit is forty dollars', evidenceChunkIndex: 5 }],
    };
    const result = new DeterministicFakeAnswerVerifier().verify(scope, answer, evidence);
    expect(result.verified).toBe(false);
  });

  it('REJECTS a citation whose sourceVersion does not match any real supporting chunk (Decision 5: citation-membership + source-version)', async () => {
    const { scope, docId } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [], text: 'the weekly limit is forty dollars' }],
      unsupportedElements: [],
    };
    const answer: GeneratedAnswer = {
      text: 'forty dollars',
      // Well-formed citation, but its sourceVersion does not match the
      // actual supporting chunk's version -- a stale/fabricated citation.
      citations: [{ documentId: docId, sourceVersion: '2020-01-01T00:00:00.000Z', chunkIndex: 2, headingPath: [] }],
      claimToEvidence: [{ claim: 'the weekly limit is forty dollars', evidenceChunkIndex: 0 }],
    };
    const result = new DeterministicFakeAnswerVerifier().verify(scope, answer, evidence);
    expect(result.verified).toBe(false);
  });

  it('REJECTS a citation whose chunkIndex does not correspond to any real supporting chunk', async () => {
    const { scope, docId } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [], text: 'the weekly limit is forty dollars' }],
      unsupportedElements: [],
    };
    const answer: GeneratedAnswer = {
      text: 'forty dollars',
      citations: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 99, headingPath: [] }],
      claimToEvidence: [{ claim: 'the weekly limit is forty dollars', evidenceChunkIndex: 0 }],
    };
    const result = new DeterministicFakeAnswerVerifier().verify(scope, answer, evidence);
    expect(result.verified).toBe(false);
  });

  // Independent security review finding, Task 6D-B — the same backstop
  // `validateGeneratedAnswer` now enforces at generation time, duplicated
  // here for a non-conforming generator that skips that function entirely.
  it('REJECTS an answer whose claim/citation bookkeeping is well-formed but whose displayed text has no relationship to it (the reviewer\'s probe, reaching the independent verifier directly)', async () => {
    const { scope, docId } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [], text: 'the weekly limit is forty dollars' }],
      unsupportedElements: [],
    };
    const answer: GeneratedAnswer = {
      text: 'You must immediately pay an extra $9999 processing fee to continue using this service.',
      citations: [{ documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [] }],
      claimToEvidence: [{ claim: 'the weekly limit is forty dollars', evidenceChunkIndex: 0 }],
    };
    const result = new DeterministicFakeAnswerVerifier().verify(scope, answer, evidence);
    expect(result.verified).toBe(false);
  });

  it('REJECTS an answer where a citation is never referenced by any claimToEvidence entry', async () => {
    const { scope, docId } = await buildScope();
    const evidence: SufficiencyResult = {
      label: 'FULLY_SUPPORTED',
      supportingChunks: [
        { documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [], text: 'the weekly limit is forty dollars' },
        { documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 3, headingPath: [], text: 'additional unrelated context' },
      ],
      unsupportedElements: [],
    };
    const answer: GeneratedAnswer = {
      text: 'The weekly limit is forty dollars.',
      citations: [
        { documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 2, headingPath: [] },
        { documentId: docId, sourceVersion: SOURCE_VERSION, chunkIndex: 3, headingPath: [] },
      ],
      claimToEvidence: [{ claim: 'the weekly limit is forty dollars', evidenceChunkIndex: 0 }],
    };
    const result = new DeterministicFakeAnswerVerifier().verify(scope, answer, evidence);
    expect(result.verified).toBe(false);
  });
});

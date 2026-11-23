import type { GeneratedAnswer } from './generation';
import { assertResolvedScope, type ResolvedScope } from './scope';
import type { SufficiencyResult } from './sufficiency';

// Component 9 (independent answer verification) — deterministic fake
// default, per Privacy Option B / no real inference authorized in
// Stage 2. CMS-PO-018 §12a condition 7 is only partially demonstrated
// in the research line (same-model verification found a genuine miss
// and a structural error in Phase 2B.3A); whether a future real
// implementation should be cross-model rather than same-model remains a
// separate, unresolved open question (CMS-PO-018 §10) that this fake
// implementation does not resolve either way — it only proves the
// pipeline has a distinct, structurally-independent verification STEP
// that can reject a generated answer.

export interface VerificationResult {
  readonly verified: boolean;
  readonly unsupportedClaimIndices: readonly number[];
  readonly reason: string;
}

export interface AnswerVerifier {
  verify(
    scope: ResolvedScope,
    answer: GeneratedAnswer,
    evidence: SufficiencyResult,
  ): Promise<VerificationResult> | VerificationResult;
}

/**
 * Checks that every claim-to-evidence mapping's claim text literally
 * appears in its cited evidence chunk (a string-match check, not a
 * judgment call, mirroring the Stage 1/1.1 prototype's citation-integrity
 * check design) AND — Task 6D-B (CMS-PO-018-STAGE3-TASK6D-GENERATION-001,
 * Decision 5) — that every citation in the answer corresponds, by
 * (documentId, sourceVersion, chunkIndex), to an actual chunk in
 * `evidence.supportingChunks`. The second check is "citation-membership
 * and source-version" validation: a citation that is well-formed but
 * does not literally match any real supporting chunk (wrong version,
 * wrong index, or a document the answer was never actually generated
 * from) is rejected here, never trusted merely because it has the right
 * shape. Per Decision 5's own text, neither check establishes semantic
 * correctness — only structural integrity: that the answer's citations
 * are real, current, and that its claims are not fabricated relative to
 * the cited text.
 *
 * Two further checks (independent security review finding, Task 6D-B)
 * are deliberately duplicated here even though `validateGeneratedAnswer`
 * (generation.ts) already performs the equivalent checks on a
 * *conforming* generator's raw candidate: this verifier is the backstop
 * for a NON-conforming `AnswerGenerator` that skips
 * `validateGeneratedAnswer` entirely and returns `{ kind: 'ANSWER', ... }`
 * directly (exactly what `promptInjection.test.ts` and
 * `syntheticEvaluation.test.ts`'s malicious-generator test doubles
 * already do) — the same "never trust a prior check" defense-in-depth
 * reasoning `assertChunksWithinScope` already applies at both pipeline
 * step 4 and step 7, not the "duplicate orchestration" Decision 1 warns
 * against (no new orchestration is introduced; this is a security
 * backstop on an interface boundary a hostile implementation can bypass):
 *  - every `claimToEvidence[].claim` must be a non-empty literal
 *    substring of `answer.text` itself, not merely of its cited evidence
 *    chunk — without this, `text` could be entirely unrelated to what
 *    the claim/citation bookkeeping describes and still "verify".
 *  - every citation must be referenced by at least one `claimToEvidence`
 *    entry pointing at the same supporting chunk — a citation that is
 *    listed but never actually claimed-against is rejected, rather than
 *    being allowed to dress up an unrelated answer with a plausible
 *    source.
 */
export class DeterministicFakeAnswerVerifier implements AnswerVerifier {
  verify(scope: ResolvedScope, answer: GeneratedAnswer, evidence: SufficiencyResult): VerificationResult {
    assertResolvedScope(scope);
    const unsupported: number[] = [];
    answer.claimToEvidence.forEach((mapping, index) => {
      const evidenceChunk = evidence.supportingChunks[mapping.evidenceChunkIndex];
      const supportedByEvidence = !!evidenceChunk && evidenceChunk.text.includes(mapping.claim);
      const tiedToDisplayedAnswer = mapping.claim.trim().length > 0 && answer.text.includes(mapping.claim);
      if (!supportedByEvidence || !tiedToDisplayedAnswer) {
        unsupported.push(index);
      }
    });

    const citationEvidenceIndices: number[] = [];
    const citationMismatch = answer.citations.some((citation) => {
      const evidenceIndex = evidence.supportingChunks.findIndex(
        (chunk) =>
          chunk.documentId === citation.documentId &&
          chunk.sourceVersion === citation.sourceVersion &&
          chunk.chunkIndex === citation.chunkIndex,
      );
      if (evidenceIndex === -1) return true;
      citationEvidenceIndices.push(evidenceIndex);
      return false;
    });

    const claimedEvidenceIndices = new Set(answer.claimToEvidence.map((mapping) => mapping.evidenceChunkIndex));
    const unreferencedCitation = citationEvidenceIndices.some((index) => !claimedEvidenceIndices.has(index));

    const verified = unsupported.length === 0 && !citationMismatch && !unreferencedCitation;
    return {
      verified,
      unsupportedClaimIndices: unsupported,
      reason: verified
        ? 'every claim traces verbatim to a cited evidence chunk and to the displayed answer text, and every citation matches a real, claimed-against supporting chunk at its exact source version'
        : citationMismatch
          ? 'a citation does not correspond to any supporting chunk at its claimed source version/chunk index'
          : unreferencedCitation
            ? 'a citation is not referenced by any claimToEvidence entry'
            : 'a claim does not literally appear in its cited evidence chunk and/or in the displayed answer text',
    };
  }
}

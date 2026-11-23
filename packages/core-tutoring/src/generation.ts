import type { GenerationContext } from './generationContext';
import { assertResolvedScope, type ResolvedScope } from './scope';

// Component 8 (grounded answer generation).
// -----------------------------------------------------------------------
// Task 6D-B (CMS-PO-018-STAGE3-TASK6D-GENERATION-001):
//   Decision 4A — text-source citation model, bound to the exact source
//     version (no `page`; see `Citation` below).
//   Decision 4B — no persistent character offsets for the initial MVP
//     (deliberately absent from `Citation`).
//   Decision 7 — provider-independent: `AnswerGenerator` is a pure
//     interface over `GenerationContext` in, `GenerationOutcome` out; no
//     network call, SDK, or credential is permitted by any conforming
//     implementation. `DeterministicFakeAnswerGenerator` remains the
//     only implementation this package ships, exactly as Stage 2's
//     Privacy Option B already required.
// -----------------------------------------------------------------------

/**
 * A text-source citation, bound to the exact source version it was
 * drawn from (Decision 4A) — `documentId` + `sourceVersion` +
 * `chunkIndex` together identify one immutable, already-ingested chunk
 * (see `chunkAuthorization.ts`'s `DocumentChunk`); `headingPath` is
 * carried through for display only. Deliberately has no character
 * offsets (Decision 4B) and no `page` (the field it replaces).
 */
export interface Citation {
  readonly documentId: string;
  readonly sourceVersion: string;
  readonly chunkIndex: number;
  readonly headingPath: readonly string[];
}

export interface ClaimToEvidence {
  readonly claim: string;
  /**
   * A POSITIONAL index into the `evidenceItems`/`supportingChunks` array
   * this answer was generated from — NOT the same thing as a
   * `DocumentChunk.chunkIndex` (that chunk's own index within its source
   * document). Two different "index" concepts that happen to share nothing
   * but the English word; never conflate them.
   */
  readonly evidenceChunkIndex: number;
}

export interface GeneratedAnswer {
  readonly text: string;
  readonly citations: readonly Citation[];
  readonly claimToEvidence: readonly ClaimToEvidence[];
}

// Decision 3 (validation outcomes): a generator's result is always one
// of exactly two outcomes at this layer — REFUSE is not reachable from
// here, because `askAboutTopic` (pipeline.ts) never calls `generate()`
// unless sufficiency has already ruled out UNSUPPORTED/CONTRADICTORY
// (that is where REFUSE comes from). `VALIDATION_ERROR` is the new,
// genuinely distinct outcome this decision requires: a generator's raw
// output that fails structured validation (Decision 5/6's
// "structured-output validation" / "strict output validation") must
// never surface as a successful answer — `validateGeneratedAnswer`
// below is the one place that decides ANSWER vs VALIDATION_ERROR, so no
// conforming implementation can silently skip it.
export type GenerationOutcome =
  | { readonly kind: 'ANSWER'; readonly answer: GeneratedAnswer }
  | { readonly kind: 'VALIDATION_ERROR'; readonly reason: string };

export interface AnswerGenerator {
  generate(scope: ResolvedScope, context: GenerationContext): Promise<GenerationOutcome> | GenerationOutcome;
}

/**
 * Thrown when `generate()` is invoked in violation of its own calling
 * contract — zero evidence items, or an `evidenceLabel` that is neither
 * `FULLY_SUPPORTED` nor `PARTIALLY_SUPPORTED`. This is a caller
 * programming-contract violation (the pipeline's sufficiency gate should
 * never let this happen), not a normal business outcome — it is
 * therefore NOT one of `GenerationOutcome`'s two variants, exactly as
 * Stage 2's original design already distinguished "should never happen"
 * failures from real decision outcomes.
 */
export class RefusedGenerationError extends Error {
  constructor() {
    super('generation must not be called for UNSUPPORTED/CONTRADICTORY evidence, or with zero evidence items');
    this.name = 'RefusedGenerationError';
  }
}

/**
 * Deterministic structured-output validation (Decision 5: "...and
 * structured-output validation"; Decision 6: "strict output
 * validation"). Every `AnswerGenerator` implementation is expected to
 * route its raw candidate through this function rather than returning
 * `{ kind: 'ANSWER', ... }` directly — this is the one place that can
 * turn a structurally-invalid candidate into `VALIDATION_ERROR` instead
 * of a false success.
 *
 * Checks performed, all purely structural (never a semantic/correctness
 * judgment — that is `AnswerVerifier`'s job, and even there Decision 5
 * explicitly disclaims semantic correctness):
 *  1. `text` is non-empty.
 *  2. At least one citation exists (an answer must cite something).
 *  3. Every citation corresponds, by (documentId, sourceVersion,
 *     chunkIndex), to an actual item in `context.evidenceItems` — a
 *     citation to evidence the generator was never given is rejected
 *     here, not trusted until `AnswerVerifier` happens to catch it.
 *  4. Every `claimToEvidence[].evidenceChunkIndex` is in range of
 *     `context.evidenceItems`.
 *  5. Every `claimToEvidence[].claim` is a literal, non-empty substring
 *     of `text` itself (independent security review finding, Task 6D-B:
 *     without this, `text`/`citations`/`claimToEvidence` are three
 *     independently-populated fields with no structural relationship —
 *     a non-conforming generator could pair arbitrary, unrelated `text`
 *     with a technically-valid citation and claim, and nothing would
 *     catch it. This ties the claim bookkeeping to what is actually
 *     displayed to the learner.)
 *  6. Every citation in `citations` is referenced by at least one
 *     `claimToEvidence` entry pointing at the same evidence item (same
 *     review finding: a citation that is never actually claimed-against
 *     is a listed-but-unused citation, which could otherwise be used to
 *     dress up an unrelated answer with a plausible-looking source).
 */
export function validateGeneratedAnswer(
  context: GenerationContext,
  candidate: GeneratedAnswer,
): GenerationOutcome {
  if (candidate.text.trim().length === 0) {
    return { kind: 'VALIDATION_ERROR', reason: 'generated answer text is empty' };
  }
  if (candidate.citations.length === 0) {
    return { kind: 'VALIDATION_ERROR', reason: 'generated answer carries no citations' };
  }
  const citationEvidenceIndices = new Set<number>();
  for (const citation of candidate.citations) {
    const evidenceIndex = context.evidenceItems.findIndex(
      (item) =>
        item.documentId === citation.documentId &&
        item.sourceVersion === citation.sourceVersion &&
        item.chunkIndex === citation.chunkIndex,
    );
    if (evidenceIndex === -1) {
      return {
        kind: 'VALIDATION_ERROR',
        reason: `citation (documentId=${citation.documentId}, chunkIndex=${citation.chunkIndex}) does not correspond to any evidence item supplied in the generation context`,
      };
    }
    citationEvidenceIndices.add(evidenceIndex);
  }
  for (const mapping of candidate.claimToEvidence) {
    if (mapping.evidenceChunkIndex < 0 || mapping.evidenceChunkIndex >= context.evidenceItems.length) {
      return {
        kind: 'VALIDATION_ERROR',
        reason: `claimToEvidence.evidenceChunkIndex ${mapping.evidenceChunkIndex} is out of range for ${context.evidenceItems.length} evidence item(s)`,
      };
    }
    if (mapping.claim.trim().length === 0 || !candidate.text.includes(mapping.claim)) {
      return {
        kind: 'VALIDATION_ERROR',
        reason: 'claimToEvidence.claim is not a non-empty literal substring of the answer text',
      };
    }
  }
  const claimedEvidenceIndices = new Set(candidate.claimToEvidence.map((mapping) => mapping.evidenceChunkIndex));
  for (const evidenceIndex of citationEvidenceIndices) {
    if (!claimedEvidenceIndices.has(evidenceIndex)) {
      const item = context.evidenceItems[evidenceIndex]!;
      return {
        kind: 'VALIDATION_ERROR',
        reason: `citation (documentId=${item.documentId}, chunkIndex=${item.chunkIndex}) is not referenced by any claimToEvidence entry`,
      };
    }
  }
  return { kind: 'ANSWER', answer: candidate };
}

/**
 * Every claim in the fake answer traces, verbatim, to a cited evidence
 * chunk — deliberately checkable by `DeterministicFakeAnswerVerifier`
 * below, so the pipeline's verification step has something real to
 * confirm rather than trivially passing. One claim is quoted per cited
 * evidence item (not just the first), each with its own
 * `claimToEvidence` entry at the matching positional index — every
 * citation this generator produces is therefore always backed by its
 * own claim, satisfying `validateGeneratedAnswer`'s "every citation is
 * referenced by a claimToEvidence entry" check (independent security
 * review finding, Task 6D-B) for any number of supporting chunks, not
 * only the single-chunk case.
 */
export class DeterministicFakeAnswerGenerator implements AnswerGenerator {
  generate(scope: ResolvedScope, context: GenerationContext): GenerationOutcome {
    assertResolvedScope(scope);
    if (context.evidenceLabel !== 'FULLY_SUPPORTED' && context.evidenceLabel !== 'PARTIALLY_SUPPORTED') {
      throw new RefusedGenerationError();
    }
    if (context.evidenceItems.length === 0) throw new RefusedGenerationError();
    const claims = context.evidenceItems.map((item) => item.text.slice(0, 160));
    const candidate: GeneratedAnswer = {
      text: `Based on the referenced material: ${claims.join(' ')}`,
      citations: context.evidenceItems.map((item) => ({
        documentId: item.documentId,
        sourceVersion: item.sourceVersion,
        chunkIndex: item.chunkIndex,
        headingPath: item.headingPath,
      })),
      claimToEvidence: claims.map((claim, evidenceChunkIndex) => ({ claim, evidenceChunkIndex })),
    };
    return validateGeneratedAnswer(context, candidate);
  }
}

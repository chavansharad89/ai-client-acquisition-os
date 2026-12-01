import type { DocumentChunk } from './chunkAuthorization';
import { assertResolvedScope, type ResolvedScope } from './scope';
import { tokenize } from './text';

// Component 7 (evidence sufficiency classification).
// -----------------------------------------------------------------------
// `DeterministicFakeSufficiencyClassifier` is Stage 2's REQUIRED default
// — per Privacy Option B and the Stage 2 authorization's explicit
// restriction, no real model call is permitted in this phase. This is a
// structural/functional stand-in proving the pipeline has a distinct
// sufficiency-decision step before generation — it is NOT a claim about
// real sufficiency-judgment quality, and must not be confused with the
// already-researched Prompt A design (Phase 2B.3/2B.3A), which requires
// its own separate external-inference authorization (Gate 2) before a
// real-model-backed implementation of this same interface may be
// substituted in.
// -----------------------------------------------------------------------

export type SufficiencyLabel = 'FULLY_SUPPORTED' | 'PARTIALLY_SUPPORTED' | 'UNSUPPORTED' | 'CONTRADICTORY';

export interface SufficiencyResult {
  readonly label: SufficiencyLabel;
  readonly supportingChunks: readonly DocumentChunk[];
  readonly unsupportedElements: readonly string[];
}

export interface SufficiencyClassifier {
  classify(
    scope: ResolvedScope,
    question: string,
    candidates: readonly DocumentChunk[],
  ): Promise<SufficiencyResult> | SufficiencyResult;
}

const FULL_COVERAGE_THRESHOLD = 0.6;
const PARTIAL_COVERAGE_THRESHOLD = 0.3;

// Task 6D-B (CMS-PO-018-STAGE3-TASK6D-GENERATION-001, Decision 2):
// deterministic-first, model-independent sufficiency. The two-threshold
// coverage check below is a genuine (if still simple) sufficiency
// decision, not a structural stand-in: a chunk's term-overlap against
// the question is computed and compared against two FIXED thresholds,
// never a model-generated confidence score, matching Decision 2's own
// "no model-generated confidence score may independently establish
// evidence sufficiency" constraint by construction (there is no model
// call anywhere in this classifier).
//
// CONTRADICTORY is deliberately never returned by this classifier: a
// genuine contradiction check (two passages disagreeing about the same
// fact) requires semantic understanding this deterministic, term-overlap
// method cannot provide without delegating the judgment to a model --
// which Decision 2 forbids for sufficiency. This is a disclosed scope
// limit, not an oversight; a future model-backed classifier (requiring
// its own separate external-inference authorization, per `sufficiency.ts`'s
// existing header note) would be the correct place to add it.
export class DeterministicFakeSufficiencyClassifier implements SufficiencyClassifier {
  classify(scope: ResolvedScope, question: string, candidates: readonly DocumentChunk[]): SufficiencyResult {
    assertResolvedScope(scope);
    const questionTerms = new Set(tokenize(question));
    if (candidates.length === 0 || questionTerms.size === 0) {
      return { label: 'UNSUPPORTED', supportingChunks: [], unsupportedElements: [question] };
    }
    const scored = candidates.map((chunk) => {
      const chunkTerms = new Set(tokenize(chunk.text));
      const covered = [...questionTerms].filter((term) => chunkTerms.has(term)).length;
      return { chunk, coverage: covered / questionTerms.size };
    });

    const fullyCovering = scored.filter((s) => s.coverage >= FULL_COVERAGE_THRESHOLD).map((s) => s.chunk);
    if (fullyCovering.length > 0) {
      return { label: 'FULLY_SUPPORTED', supportingChunks: fullyCovering, unsupportedElements: [] };
    }

    const partiallyCovering = scored.filter((s) => s.coverage >= PARTIAL_COVERAGE_THRESHOLD).map((s) => s.chunk);
    if (partiallyCovering.length > 0) {
      return { label: 'PARTIALLY_SUPPORTED', supportingChunks: partiallyCovering, unsupportedElements: [question] };
    }

    return { label: 'UNSUPPORTED', supportingChunks: [], unsupportedElements: [question] };
  }
}

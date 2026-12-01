import { assertChunksWithinScope, type DocumentChunk } from './chunkAuthorization';
import { assertResolvedScope, type ResolvedScope } from './scope';
import type { SufficiencyLabel, SufficiencyResult } from './sufficiency';

// Task 6D-B (CMS-PO-018-STAGE3-TASK6D-GENERATION-001, Decision 6 —
// prompt-injection protection, mechanism "structured evidence
// delimitation" / "separation between privileged instructions and
// retrieved evidence"): the structural boundary a provider-independent
// generator interface is built against.
// -----------------------------------------------------------------------
// `GenerationContext` is a typed, field-separated data object -- never a
// single formatted/concatenated prompt string. `question` (the only
// caller-controlled, "instruction-shaped" input) and `evidenceItems`
// (server-retrieved, untrusted content) are always two distinct fields,
// never interpolated into one string here. This is what "treat retrieved
// content as untrusted data" and "structured evidence delimitation" mean
// in a provider-independent implementation that makes no real model
// call: there is no prompt string for injected text to escape INTO,
// because none is ever constructed by this module. A future real-LLM
// `AnswerGenerator` implementation is the component responsible for
// turning this structured object into an actual request (with its own
// provider-specific delimiting discipline, e.g. a dedicated "evidence"
// message role/field never merged with system instructions) -- that
// choice is explicitly out of scope here, since no provider is
// authorized (Decision 7).
//
// "Prohibition of privileged tool execution from retrieved instructions"
// (the other Decision 6 mechanism relevant at this layer): nothing in
// this module, or in any `AnswerGenerator` conforming to this package's
// interface, calls a tool or performs a side effect as a function of
// evidence TEXT content. `buildGenerationContext` is a pure function --
// it reads `evidence.supportingChunks` and returns a plain data object,
// never branches on what a chunk's text SAYS.
// -----------------------------------------------------------------------

export interface GenerationContext {
  readonly question: string;
  readonly evidenceLabel: SufficiencyLabel;
  readonly evidenceItems: readonly DocumentChunk[];
}

/**
 * Builds the structured, delimited input a provider-independent
 * `AnswerGenerator` receives. Re-asserts the resolved scope and re-checks
 * every evidence chunk against the scope's allow-list -- defense-in-depth
 * on top of whatever check already ran upstream (the same "never trust a
 * prior check" discipline `assertChunksWithinScope`'s own header already
 * documents), not a replacement for it.
 */
export function buildGenerationContext(
  scope: ResolvedScope,
  question: string,
  evidence: SufficiencyResult,
): GenerationContext {
  assertResolvedScope(scope);
  assertChunksWithinScope(scope, evidence.supportingChunks);
  return {
    question,
    evidenceLabel: evidence.label,
    evidenceItems: evidence.supportingChunks,
  };
}

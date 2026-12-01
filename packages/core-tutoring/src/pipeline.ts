import { assertChunksWithinScope, type DocumentChunk } from './chunkAuthorization';
import type { AnswerGenerator, Citation } from './generation';
import { buildGenerationContext } from './generationContext';
import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import type { SufficiencyClassifier } from './sufficiency';
import { InMemoryUsageLedger } from './usageLedger';
import type { AnswerVerifier } from './verification';
import type { DocumentRetriever } from './retrieval';

// Orchestration — the single place every CMS-PO-018 §12a condition this
// package implements is composed in the required order. Every step that
// can fail throws; nothing after a throw executes. There is no
// catch-and-continue anywhere in this function: an authorization,
// retrieval, or verification failure always means the function returns
// (or throws) before any generation call, never falls through to one.
// -----------------------------------------------------------------------

export type AskResult =
  | { readonly disposition: 'ANSWER' | 'PARTIAL_ANSWER'; readonly answer: string; readonly citations: readonly Citation[] }
  | { readonly disposition: 'REFUSE'; readonly reason: string };

export interface TutoringPipelineDeps {
  readonly content: TutoringContentDeps;
  readonly retriever: DocumentRetriever;
  readonly sufficiencyClassifier: SufficiencyClassifier;
  readonly generator: AnswerGenerator;
  readonly verifier: AnswerVerifier;
  readonly ledger: InMemoryUsageLedger;
  readonly corpus: ReadonlyMap<string, readonly DocumentChunk[]>;
}

export async function askAboutTopic(
  deps: TutoringPipelineDeps,
  userId: string,
  productId: string,
  topicId: string,
  question: string,
): Promise<AskResult> {
  // 1. Usage cap — fail closed before anything else runs.
  await deps.ledger.reserve();

  // 2. Authorization — server-side topic/document allow-list resolution.
  //    Throws ScopeResolutionError on any failure; the route maps every
  //    instance to the same uniform rejection response.
  const scope = await resolveTopicDocumentScope(deps.content, userId, productId, topicId);

  // 3. Retrieval — candidate-narrowing only, never a sufficiency decision.
  // Task 6E Phase 6E-1: `DocumentRetriever.retrieve()`'s return type is
  // now `Promise<...> | ...` (retrieval.ts's own header explains why) --
  // `await` resolves a synchronous implementation's value immediately
  // and a real async one (`PostgresDocumentRetriever`) normally.
  const candidates = await deps.retriever.retrieve(scope, question, deps.corpus);

  // 4. Generation boundary — defense-in-depth re-check, independent of
  //    whether the retriever already scoped correctly.
  assertChunksWithinScope(scope, candidates);

  // 5. Evidence sufficiency — the decision step this entire research
  //    line exists to get right.
  const sufficiency = await deps.sufficiencyClassifier.classify(scope, question, candidates);
  if (sufficiency.label === 'UNSUPPORTED' || sufficiency.label === 'CONTRADICTORY') {
    return {
      disposition: 'REFUSE',
      reason:
        sufficiency.label === 'CONTRADICTORY'
          ? 'The available material contains conflicting information on this question.'
          : "I can't find a clear answer to this in the topic's material.",
    };
  }

  // 6. Grounded generation — only ever reached for supported evidence.
  // Task 6D-B, Decision 6 (prompt-injection protection): the generator
  // never receives the raw `question`/`sufficiency` pair directly — only
  // the structurally-delimited `GenerationContext` `buildGenerationContext`
  // constructs (see that module's own header for why this, not a
  // concatenated prompt string, is the boundary). Decision 3 (validation
  // outcomes): the generator's own structured-output validation can now
  // return `VALIDATION_ERROR` as a genuinely distinct outcome from both
  // ANSWER and REFUSE — Decision 11 requires it never reach the caller as
  // a successful answer, so it is mapped to this same REFUSE disposition
  // here, the existing "approved refusal/error contract" `AskResult`
  // already uses (no new external shape is introduced by this mapping).
  const context = buildGenerationContext(scope, question, sufficiency);
  const generationOutcome = await deps.generator.generate(scope, context);
  if (generationOutcome.kind === 'VALIDATION_ERROR') {
    return {
      disposition: 'REFUSE',
      reason: 'The generated answer could not be validated and cannot be returned.',
    };
  }
  const answer = generationOutcome.answer;

  // 7. Re-check the answer's own citations against the scope too — a
  //    generator that cited an out-of-scope document must be caught
  //    here, not trusted because step 4 already passed on the input
  //    chunks.
  assertChunksWithinScope(
    scope,
    answer.citations.map((citation) => ({ ...citation, text: '' })),
  );

  // 8. Independent verification.
  const verification = await deps.verifier.verify(scope, answer, sufficiency);
  if (!verification.verified) {
    return {
      disposition: 'REFUSE',
      reason: 'The generated answer could not be independently verified against the source material.',
    };
  }

  return {
    disposition: sufficiency.label === 'FULLY_SUPPORTED' ? 'ANSWER' : 'PARTIAL_ANSWER',
    answer: answer.text,
    citations: answer.citations,
  };
}

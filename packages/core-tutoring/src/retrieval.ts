import type { DocumentChunk } from './chunkAuthorization';
import { assertResolvedScope, type ResolvedScope } from './scope';
import { tokenize } from './text';

// Component 5 (document-scoped retrieval), implemented behind a
// swappable interface per Retrieval Technology Option C
// (`CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md`): candidate
// generation is a replaceable component, kept separate from the
// allow-list/generation-boundary logic. `LexicalDocumentRetriever` is
// the initial default — lightweight TF-term-overlap ranking, no
// embedding model, no vector database, no new dependency.
// -----------------------------------------------------------------------
// This interface only ever reads chunks for document ids already in
// `scope.allowedDocumentIds` — it cannot structurally return a chunk
// from an out-of-scope document, since it iterates the allow-list
// itself rather than the whole corpus. `assertChunksWithinScope` (the
// generation boundary) is still a mandatory second check on the result,
// per CMS-PO-018 §12a condition 5 — this retriever's own scoping is
// defense *in addition to*, not a replacement for, that check.
// -----------------------------------------------------------------------

// Task 6E Phase 6E-1 (CMS-PO-018-STAGE3-TASK6E-AUTH-001, Decision 3): the
// return type is widened to `Promise<readonly DocumentChunk[]> | readonly
// DocumentChunk[]` so a real, PostgreSQL-backed implementation
// (`PostgresDocumentRetriever`, `postgresDocumentRetriever.ts`) can do a
// genuine async database round-trip without a synchronous-blocking
// workaround -- the thing Decision 3 explicitly forbids
// ("Do not introduce synchronous workarounds, blocking behavior"). A
// synchronous implementation (`LexicalDocumentRetriever`, below) remains
// valid under this wider signature with no change to it required --
// returning `T` always satisfies a declared `Promise<T> | T` return
// type. `pipeline.ts`'s one call site now `await`s this call, which
// resolves immediately for a non-Promise value and normally for a real
// one.
export interface DocumentRetriever {
  retrieve(
    scope: ResolvedScope,
    question: string,
    corpus: ReadonlyMap<string, readonly DocumentChunk[]>,
  ): Promise<readonly DocumentChunk[]> | readonly DocumentChunk[];
}

export class LexicalDocumentRetriever implements DocumentRetriever {
  constructor(private readonly topK: number = 3) {}

  retrieve(
    scope: ResolvedScope,
    question: string,
    corpus: ReadonlyMap<string, readonly DocumentChunk[]>,
  ): readonly DocumentChunk[] {
    assertResolvedScope(scope);
    const questionTerms = new Set(tokenize(question));
    const scored: { chunk: DocumentChunk; score: number }[] = [];
    for (const documentId of scope.allowedDocumentIds) {
      const chunks = corpus.get(documentId) ?? [];
      for (const chunk of chunks) {
        const terms = tokenize(chunk.text);
        const overlap = terms.filter((t) => questionTerms.has(t)).length;
        if (overlap > 0) scored.push({ chunk, score: overlap });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, this.topK).map((s) => s.chunk);
  }
}

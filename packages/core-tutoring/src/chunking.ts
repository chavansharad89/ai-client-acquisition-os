// Component 10 (PDF page-level citations): page-aware chunking.
// -----------------------------------------------------------------------
// Pure, dependency-free re-implementation of the pattern validated since
// Phase 1 of the research line: a chunk never spans two source pages,
// so every chunk has one unambiguous source page for citation purposes.
//
// This module chunks already-extracted page text — it does NOT parse a
// PDF binary. Extracting real text from a real R2-stored PDF would need
// a new npm dependency (no PDF-parsing library exists anywhere in this
// repository today), which this authorization's permitted-dependency
// list does not cover ("none beyond what Stage 1/2B.3A's isolated
// prototype already used" — that was Python tooling, not applicable
// here). Real PDF text sourcing is therefore an explicitly flagged open
// item (see the Stage 2 implementation report), not silently worked
// around with an unauthorized dependency.
// -----------------------------------------------------------------------

export interface PageText {
  readonly page: number;
  readonly text: string;
}

/**
 * A PDF-page-oriented chunk, deliberately NOT {@link DocumentChunk} from
 * `chunkAuthorization.ts` -- that type is text-source/version-oriented
 * (Task 6D-B, Decision 4A) and has no `page` concept. This module's own
 * PDF ingestion path remains unbuilt (see the header comment below), so
 * this type stays decoupled rather than forcing an artificial
 * `sourceVersion`/`chunkIndex` onto page-based output.
 */
export interface PageChunk {
  readonly documentId: string;
  readonly page: number;
  readonly text: string;
}

const MAX_CHUNK_CHARS = 700;

export function chunkPages(documentId: string, pages: readonly PageText[]): PageChunk[] {
  const chunks: PageChunk[] = [];
  for (const { page, text } of pages) {
    const trimmed = text.trim();
    if (trimmed.length === 0) continue;
    for (let start = 0; start < trimmed.length; start += MAX_CHUNK_CHARS) {
      chunks.push({ documentId, page, text: trimmed.slice(start, start + MAX_CHUNK_CHARS) });
    }
  }
  return chunks;
}

import { assertResolvedScope, type ResolvedScope } from './scope';

// CMS-PO-018 §12a condition 5: unauthorized chunks must never reach
// generation. This is the generation boundary — the second, independent
// check (defense-in-depth on top of the retriever only ever reading
// allow-listed documents in the first place): even if a retrieval
// implementation has a bug and returns a chunk from outside the scope's
// allow-list, this function is the backstop that still catches it before
// anything is passed to a sufficiency/generation step.
// -----------------------------------------------------------------------

// Task 6D-B (CMS-PO-018-STAGE3-TASK6D-GENERATION-001, Decision 4A): this
// chunk's identity is text-source-oriented (document + exact source
// version + chunk index), not page-oriented -- `page` was Stage 2's PDF
// prototype field, replaced here because a `Citation` derived from this
// chunk must bind to the exact source version (Decision 4A), which a
// page number cannot express. `sourceVersion` is the ISO-8601 string
// form of the exact `content_items.updated_at` this chunk was generated
// from (the same version signal `retrieveRelevantChunks.ts`'s
// `RetrievedChunk` already establishes for the real Postgres-backed
// retrieval path) -- never a page, never `MAX(source_version)`.
export interface DocumentChunk {
  readonly documentId: string;
  readonly sourceVersion: string;
  readonly chunkIndex: number;
  readonly headingPath: readonly string[];
  readonly text: string;
}

export class UnauthorizedChunkError extends Error {
  readonly documentId: string;
  constructor(documentId: string) {
    super(`chunk from document '${documentId}' is outside the resolved scope's allow-list`);
    this.name = 'UnauthorizedChunkError';
    this.documentId = documentId;
  }
}

/** Throws on the FIRST chunk whose documentId is not in `scope.allowedDocumentIds` — never silently drops an unauthorized chunk and continues with the rest. */
export function assertChunksWithinScope(scope: ResolvedScope, chunks: readonly DocumentChunk[]): void {
  assertResolvedScope(scope);
  for (const chunk of chunks) {
    if (!scope.allowedDocumentIds.has(chunk.documentId)) {
      throw new UnauthorizedChunkError(chunk.documentId);
    }
  }
}

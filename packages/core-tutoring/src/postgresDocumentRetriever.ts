import type { DocumentChunk } from './chunkAuthorization';
import type { DocumentRetriever } from './retrieval';
import {
  retrieveRelevantChunks,
  type RetrievedChunk,
  type RetrieveRelevantChunksDeps,
} from './retrieveRelevantChunks';
import type { SqlClient } from './accountingRepository';
import { assertResolvedScope, type ResolvedScope } from './scope';

// Task 6E Phase 6E-1 (CMS-PO-018-STAGE3-TASK6E-AUTH-001,
// CMS-PO-018-STAGE3-TASK6E-INTEGRATION-001, Decision 3 — "Asynchronous
// retrieval adapter"): the tutoring-owned translation layer between
// `DocumentRetriever` (what `askAboutTopic`/`pipeline.ts` depends on)
// and Task 6C-B's real, PostgreSQL-backed `retrieveRelevantChunks()`.
// -----------------------------------------------------------------------
// This is a PURE TRANSLATION layer, never a second authorization or
// lifecycle check: `retrieveRelevantChunks()` already enforces live
// CMS-version validation and full ancestor-lifecycle status (Decisions
// 1-2 of `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`, independently
// reviewed) and only ever reads documents in `scope.allowedDocumentIds`.
// Duplicating any of that here would violate Decision 3's own "do not
// weaken or duplicate Task 6C-B's canonical lifecycle and live-version
// validation" constraint -- so this module contains no SQL, no lifecycle
// logic, and no scope-membership re-check of its own beyond the
// unforgeable-scope assertion every tutoring read path already performs.
// `assertChunksWithinScope` (chunkAuthorization.ts) remains the
// downstream defense-in-depth check at `pipeline.ts` steps 4 and 7 --
// unaffected and unduplicated by this adapter.
//
// `corpus` (this class's third `retrieve()` parameter) is part of
// `DocumentRetriever`'s interface only because `LexicalDocumentRetriever`
// needs it -- this adapter has its own real data source
// (`retrieveRelevantChunks()` against `pool`) and never reads the
// supplied `corpus` argument. This is a deliberate architectural
// decision (ADR), not an oversight: changing `DocumentRetriever`'s
// interface to drop the `corpus` parameter entirely is explicitly out of
// scope for Phase 6E-1 (`LexicalDocumentRetriever` and every existing
// test/fixture that builds a `TutoringPipelineDeps` still supplies a
// `corpus`, per Decision 3's "preserve the existing... orchestration"
// framing and this phase's own "do not redesign the ask route" boundary
// -- a future task may remove it if `LexicalDocumentRetriever` is ever
// retired, but that is not decided or anticipated here).
// -----------------------------------------------------------------------

/**
 * Thrown when a `RetrievedChunk` from `retrieveRelevantChunks()` fails
 * this adapter's own structural-metadata validation (empty `documentId`,
 * an invalid/unparseable `sourceVersion`, or a negative `chunkIndex`).
 *
 * This should never happen from a well-formed `retrieveRelevantChunks()`
 * call -- `document_chunks.content_item_id`/`source_version`/`chunk_index`
 * are all `NOT NULL` columns (migration 0073) and `chunk_index` has a
 * `>= 0` CHECK constraint. This error exists purely as a fail-closed
 * backstop against a layer this adapter does not trust blindly, matching
 * the "never trust a prior check, always re-verify" discipline this
 * codebase already applies elsewhere (`chunkAuthorization.ts`'s own
 * header). It deliberately THROWS rather than silently filtering the
 * offending chunk out of the batch: a malformed chunk reaching this
 * adapter is evidence of a correctness bug upstream (in the query, the
 * schema, or the database itself), which is worth surfacing loudly and
 * failing the whole request closed, not quietly treating as "one fewer
 * candidate" -- the same reasoning `retrieveRelevantChunks()`'s own doc
 * comment already applies ("fails closed by propagating... never an
 * empty-but-successful RESULTS outcome standing in for an unresolved
 * failure").
 */
export class InvalidRetrievedChunkError extends Error {
  constructor(reason: string) {
    super(`PostgresDocumentRetriever received a structurally invalid RetrievedChunk: ${reason}`);
    this.name = 'InvalidRetrievedChunkError';
  }
}

/**
 * Explicit, deterministic field mapping from Task 6C-B's `RetrievedChunk`
 * to `DocumentChunk` (what generation/verification require):
 *
 *  - `contentItemId` -> `documentId` (same value, renamed field only).
 *  - `sourceVersion: Date` -> `sourceVersion: string`, via
 *    `.toISOString()` specifically -- the same serialization
 *    `chunkAuthorization.ts`'s own header already documents for
 *    `DocumentChunk.sourceVersion` ("the ISO-8601 string form of the
 *    exact `content_items.updated_at`"), and the same function
 *    `chunkPersistence.ts`'s `publishDocumentChunks` already uses
 *    (`contentItem.updatedAt.toISOString()`) when computing a chunk's
 *    deterministic id at write time. Using `.toISOString()` here, not a
 *    locale-dependent or truncated format, keeps this adapter's output
 *    byte-for-byte comparable (via ordinary string equality, as
 *    `validateGeneratedAnswer`/`DeterministicFakeAnswerVerifier` already
 *    do) against every other `DocumentChunk.sourceVersion` this codebase
 *    produces, regardless of host timezone -- `toISOString()` always
 *    normalizes to UTC with a fixed `.000Z`-suffixed millisecond
 *    precision, matching `TIMESTAMP(3)`'s own precision exactly.
 *  - `chunkIndex` -> `chunkIndex` (unchanged).
 *  - `headingPath` -> `headingPath` (unchanged).
 *  - `text` -> `text` (unchanged).
 *
 * Throws {@link InvalidRetrievedChunkError} rather than coercing or
 * silently dropping a structurally invalid chunk (see that error's own
 * doc comment).
 */
function mapRetrievedChunk(chunk: RetrievedChunk): DocumentChunk {
  if (typeof chunk.contentItemId !== 'string' || chunk.contentItemId.length === 0) {
    throw new InvalidRetrievedChunkError('documentId (contentItemId) is empty or missing');
  }
  if (!(chunk.sourceVersion instanceof Date) || Number.isNaN(chunk.sourceVersion.getTime())) {
    throw new InvalidRetrievedChunkError(`sourceVersion is not a valid Date (documentId=${chunk.contentItemId})`);
  }
  if (!Number.isInteger(chunk.chunkIndex) || chunk.chunkIndex < 0) {
    throw new InvalidRetrievedChunkError(
      `chunkIndex ${chunk.chunkIndex} is not a non-negative integer (documentId=${chunk.contentItemId})`,
    );
  }
  return {
    documentId: chunk.contentItemId,
    sourceVersion: chunk.sourceVersion.toISOString(),
    chunkIndex: chunk.chunkIndex,
    headingPath: chunk.headingPath,
    text: chunk.text,
  };
}

/** The exact shape of `retrieveRelevantChunks` itself — the injectable seam this adapter's tests use to supply a fake without a real pool/CMS fixtures, mirroring this package's other lazy-singleton/test-seam conventions (e.g. `route.ts`'s `__resetHmacKeysForTests`). */
export type RetrieveRelevantChunksFn = typeof retrieveRelevantChunks;

/**
 * The real, PostgreSQL-backed `DocumentRetriever` implementation.
 * Translates Task 6C-B's `retrieveRelevantChunks()` result into the
 * `DocumentChunk[]` shape `askAboutTopic`'s downstream steps require.
 *
 * Fail-closed behavior (Decision 3's own list, each one-to-one):
 *  - A thrown error from `retrieveRelevantChunks()` (a database error, a
 *    scope-assertion failure, a propagated lifecycle-check failure)
 *    propagates unchanged -- never caught and converted into an empty
 *    result, which would silently present a retrieval FAILURE as "no
 *    evidence found" to `askAboutTopic`'s sufficiency step.
 *  - `RetrievalOutcome.kind === 'EMPTY_QUERY' | 'QUERY_TOO_LONG'` maps to
 *    an empty `DocumentChunk[]` result, NOT an error -- these are
 *    legitimate "no candidates" outcomes under Decision 3 of
 *    `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001` (the 500-character query
 *    limit is an approved MVP safety limit, not a caller error), and
 *    returning empty here correctly lets `askAboutTopic`'s own
 *    sufficiency step (step 5) produce its normal REFUSE outcome for
 *    zero candidates, exactly as it already does for any other
 *    zero-candidate retrieval result.
 *  - A structurally invalid `RetrievedChunk` throws
 *    {@link InvalidRetrievedChunkError} (see that error's own doc
 *    comment) -- never silently coerced or filtered out.
 *  - Never falls back to an empty in-memory corpus or a stale/cached
 *    chunk set under any path above: there is no corpus or cache in this
 *    class at all, only a live call to `retrieveRelevantChunks()` on
 *    every invocation.
 */
export class PostgresDocumentRetriever implements DocumentRetriever {
  constructor(
    private readonly deps: RetrieveRelevantChunksDeps,
    private readonly pool: SqlClient,
    private readonly retrieveFn: RetrieveRelevantChunksFn = retrieveRelevantChunks,
  ) {}

  async retrieve(
    scope: ResolvedScope,
    question: string,
    _corpus: ReadonlyMap<string, readonly DocumentChunk[]>,
  ): Promise<readonly DocumentChunk[]> {
    assertResolvedScope(scope);
    const outcome = await this.retrieveFn(this.deps, this.pool, scope, question);
    if (outcome.kind === 'EMPTY_QUERY' || outcome.kind === 'QUERY_TOO_LONG') {
      return [];
    }
    return outcome.chunks.map(mapRetrievedChunk);
  }
}

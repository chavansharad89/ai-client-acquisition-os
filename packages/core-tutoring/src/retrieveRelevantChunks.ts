import {
  getPublishedContentItemForPlans,
  type ContentItem,
  type CustomerContentServiceDeps,
} from '@acos/core-cms';
import { permittedContentPlans, type CmsAccessDeps } from '@acos/core-subscriptions';

import { assertResolvedScope, type ResolvedScope } from './scope';
import type { SqlClient } from './accountingRepository';

// Stage 3, Task 6C-B (CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001): internal,
// PostgreSQL-native lexical retrieval over `document_chunks`
// (migration 0073) + the FTS index (migration 0074).
// -----------------------------------------------------------------------
// Implements both approved decisions as ONE inseparable eligibility
// check, not two steps a caller could partially bypass:
//
//   Decision 1 (live version validation): a chunk is eligible only if
//   its `source_version` equals the CURRENT `content_items.updated_at`
//   -- never `MAX(source_version)`. A document whose ingested chunks
//   are behind the live CMS version contributes zero chunks.
//
//   Decision 2 (canonical ancestor-lifecycle semantics): a document is
//   eligible only when `getPublishedContentItemForPlans` -- the same
//   full ancestor-walk, fail-closed canonical check `resolveTopicDocumentScope`
//   itself already uses -- returns it as currently published. Leaf-only
//   `content_items.status` checks are never used.
//
// `getPublishedContentItemForPlans` is called once per document in
// `scope.allowedDocumentIds` (not folded into one SQL statement): this
// is the explicitly PREFERRED path per the governing decision ("prefer
// efficient reuse of canonical lifecycle logic"), not a performance
// shortcut. A topic's authorized document set is realistically small
// (confirmed by `resolveTopicDocumentScope`'s own design -- one topic's
// direct ASSET children), so N calls to an already-independently-reviewed
// function is the correct trade favoring lifecycle correctness over
// a raw SQL ancestor walk, consistent with the decision's own "never
// trade lifecycle correctness for query simplicity" instruction. If a
// future topic's document count makes this a genuine performance
// concern, that is a new, separate design question requiring its own
// approval -- not resolved or assumed here.
//
// The call returns the CURRENT ContentItem, including its live
// `updatedAt` -- the exact value Decision 1 requires comparing chunk
// `source_version` against. This one canonical call therefore supplies
// BOTH approved decisions' evidence from a single already-reviewed
// source, with no separate SQL-side lifecycle check needed.
//
// The actual text match/ranking, once the eligible (contentItemId,
// liveVersion) pairs are known, IS one set-based SQL statement (never
// N+1 for the lexical search itself) -- `unnest($1::text[], $2::timestamptz[])`
// pairs each document with its own live version correctly (never an
// ANY/ANY cross-product, which would incorrectly match one document's
// id against a different document's version).
// -----------------------------------------------------------------------

export const MAX_QUERY_LENGTH = 500;
export const MAX_RESULTS = 20;

export interface RetrievedChunk {
  readonly contentItemId: string;
  readonly sourceVersion: Date;
  readonly chunkIndex: number;
  readonly text: string;
  readonly headingPath: readonly string[];
}

export type RetrievalOutcome =
  | { readonly kind: 'RESULTS'; readonly chunks: readonly RetrievedChunk[] }
  | { readonly kind: 'EMPTY_QUERY' }
  | { readonly kind: 'QUERY_TOO_LONG' };

export interface RetrieveRelevantChunksDeps extends CmsAccessDeps, CustomerContentServiceDeps {}

export interface RetrieveRelevantChunksOptions {
  readonly maxResults?: number;
}

interface RawChunkRow {
  content_item_id: string;
  source_version: Date;
  chunk_index: number;
  text: string;
  heading_path: unknown;
}

/**
 * Retrieves lexically-relevant chunks for `query`, drawn exclusively
 * from documents in `scope.allowedDocumentIds` that are, AT THE MOMENT
 * OF THIS CALL, both currently published (full ancestor-lifecycle
 * check) and ingested at their current CMS version -- never a stale or
 * superseded chunk set, never a document outside the resolved scope.
 *
 * `scope` is never trusted merely for having the right shape:
 * {@link assertResolvedScope} rejects anything not literally minted by
 * `resolveTopicDocumentScope`, the same unforgeable-scope guarantee
 * every other tutoring read path already relies on.
 *
 * `maxResults`, if supplied, is clamped to {@link MAX_RESULTS} --
 * a caller can only ever request FEWER results, never more.
 *
 * Fails closed by propagating any error from the canonical lifecycle
 * check or the database as a thrown exception -- never an empty-but-
 * successful `RESULTS` outcome standing in for an unresolved failure.
 */
export async function retrieveRelevantChunks(
  deps: RetrieveRelevantChunksDeps,
  pool: SqlClient,
  scope: ResolvedScope,
  query: string,
  options: RetrieveRelevantChunksOptions = {},
): Promise<RetrievalOutcome> {
  assertResolvedScope(scope);

  const trimmedQuery = query.trim();
  if (trimmedQuery.length === 0) return { kind: 'EMPTY_QUERY' };
  if (query.length > MAX_QUERY_LENGTH) return { kind: 'QUERY_TOO_LONG' };

  const requested = options.maxResults;
  const limit =
    requested === undefined || !Number.isFinite(requested) || requested > MAX_RESULTS || requested < 1
      ? MAX_RESULTS
      : Math.floor(requested);

  // Decisions 1 + 2, both from one canonical, already-independently-
  // reviewed call per document -- never a leaf-only status check, never
  // a reuse of scope.documents' own (possibly stale) snapshot.
  const permitted = await permittedContentPlans(deps, scope.userId, new Date());
  const eligible: ContentItem[] = [];
  for (const documentId of scope.allowedDocumentIds) {
    const current = await getPublishedContentItemForPlans(deps, documentId, permitted);
    if (current && current.owningProductId === scope.productId) {
      eligible.push(current);
    }
  }

  if (eligible.length === 0) {
    return { kind: 'RESULTS', chunks: [] };
  }

  const ids = eligible.map((item) => item.id);
  const versions = eligible.map((item) => item.updatedAt);

  // NOTE on the `::timestamp[]` cast below (not `::timestamptz[]`):
  // `document_chunks.source_version` and `content_items.updated_at` are
  // both `TIMESTAMP(3)` -- timestamp WITHOUT time zone (confirmed via
  // `information_schema.columns`). node-pg's default parameter
  // serialization for a bound `Date` depends on the Postgres type it
  // resolves against: cast as `::timestamptz[]`, the driver/server
  // produce a true-UTC value; cast as `::timestamp[]` (matching the
  // actual column type, no explicit zone), it is interpreted the same
  // way `chunkPersistence.ts`'s own `INSERT ... source_version` already
  // writes it (also bound with no explicit timestamptz cast). Using
  // `::timestamptz[]` here was found, via a real-Postgres integration
  // test (`tests/integration/tutoring-retrieval.integration.test.ts`),
  // to silently produce ZERO matches on a machine whose local system
  // timezone is not UTC (e.g. Asia/Kolkata, UTC+5:30) -- the comparison
  // side bound as `timestamptz` resolves to the correct UTC instant,
  // but `dc.source_version`'s own stored digits were written via the
  // same local-timezone-dependent serialization every other
  // `TIMESTAMP(3)` write in this codebase already uses, so the two
  // sides silently disagreed by the host's UTC offset. Matching the
  // cast to the column's own actual type (`timestamp`, not
  // `timestamptz`) keeps both sides on the identical serialization path
  // and makes the comparison correct regardless of the host's local
  // timezone. This is a real, verified fix, not a guess -- confirmed by
  // testing both casts directly against seeded real rows before and
  // after this change.
  const { rows } = await pool.query(
    `SELECT dc.content_item_id, dc.source_version, dc.chunk_index, dc.text, dc.heading_path,
            ts_rank_cd(to_tsvector('english', dc.text), websearch_to_tsquery('english', $3)) AS rank
       FROM document_chunks dc
       JOIN (SELECT * FROM unnest($1::text[], $2::timestamp[]) AS t(content_item_id, source_version)) eligible
         ON eligible.content_item_id = dc.content_item_id AND eligible.source_version = dc.source_version
      WHERE to_tsvector('english', dc.text) @@ websearch_to_tsquery('english', $3)
      ORDER BY rank DESC, dc.content_item_id ASC, dc.chunk_index ASC
      LIMIT $4`,
    [ids, versions, trimmedQuery, limit],
  );

  const chunks: RetrievedChunk[] = (rows as RawChunkRow[]).map((row) => ({
    contentItemId: row.content_item_id,
    sourceVersion: row.source_version,
    chunkIndex: Number(row.chunk_index),
    text: row.text,
    headingPath: Array.isArray(row.heading_path) ? (row.heading_path as readonly string[]) : [],
  }));

  return { kind: 'RESULTS', chunks };
}

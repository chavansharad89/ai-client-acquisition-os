import type { ContentItem } from '@acos/core-cms';

import { computeChunkId, type TextChunk } from './textChunking';
import type { SqlPool } from './acceptanceTransaction';

// Task 6B, Phase 2 (CMS text ingestion): atomic, idempotent, version-gated
// persistence of derived chunks (migration 0073_tutoring_document_chunks).
// -----------------------------------------------------------------------
// Tutoring owns these rows as DERIVED data only -- content_items remains
// the sole source of truth for the original document and its lifecycle
// (Stage 3 Architecture Decision 1, unaffected by anything here). This
// module never writes to content_items; it only reads content_items.
// updated_at, inside its own transaction, to detect staleness.
//
// No "is this version current" flag exists on document_chunks by
// design (per the approved Task 6B preflight proposal): a future
// retrieval query determines the current chunk set for a document by
// selecting the MAX(source_version) per content_item_id. An older
// version's rows are never deleted or explicitly invalidated here --
// they simply become unreachable once a newer version's rows exist,
// which is sufficient given retrieval (not built in this task) is
// expected to always query by current version, never by an arbitrary
// historical one. If a future retrieval design needs an explicit
// "superseded" marker instead, that is its own, later decision -- not
// invented here.
// -----------------------------------------------------------------------

export type PublishOutcome =
  | { readonly kind: 'PUBLISHED'; readonly chunkCount: number }
  | { readonly kind: 'STALE_VERSION' };

/**
 * Publishes `chunks` for `contentItem` as one atomic unit: either every
 * chunk for this exact `(contentItem.id, contentItem.updatedAt)` pair
 * commits together, or none do -- a reader can never observe a partial
 * chunk set for a version (the mandatory "atomic visibility" /
 * "failed ingestion must never leave a partially published chunk set"
 * requirement).
 *
 * Idempotent: `ON CONFLICT (content_item_id, source_version, chunk_index)
 * DO NOTHING` makes a retry with identical chunks (identical deterministic
 * ids, per {@link computeChunkId}) a safe no-op -- never a duplicate row,
 * never an error.
 *
 * Stale-publication protection (mirrors the already-reviewed "re-lock
 * and re-read before the final write" discipline this engagement already
 * applies to PDF-ingestion design and to `acceptanceTransaction.ts`'s own
 * budget/counter statements): immediately before committing, this
 * function re-reads `content_items.updated_at` for `contentItem.id`
 * UNDER `FOR UPDATE` -- inside the SAME transaction as the chunk
 * inserts above. If the current value no longer equals
 * `contentItem.updatedAt` (the version this chunk set was generated
 * from), the entire transaction rolls back and `STALE_VERSION` is
 * returned: this ingestion run's chunks are discarded rather than
 * published for a document version that is already superseded by the
 * time this call reaches its own commit point. A stale worker can
 * therefore never make an old version current again, by construction
 * of this one check -- not by caller discipline.
 */
export async function publishDocumentChunks(
  pool: SqlPool,
  contentItem: ContentItem,
  chunks: readonly TextChunk[],
  normalizerVersion: number,
  chunkerVersion: number,
): Promise<PublishOutcome> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    for (const chunk of chunks) {
      const id = computeChunkId(contentItem.id, contentItem.updatedAt.toISOString(), chunk.index);
      await client.query(
        `INSERT INTO document_chunks
           (id, content_item_id, source_version, chunk_index, text, heading_path, normalizer_version, chunker_version)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (content_item_id, source_version, chunk_index) DO NOTHING`,
        [
          id,
          contentItem.id,
          contentItem.updatedAt,
          chunk.index,
          chunk.text,
          JSON.stringify(chunk.headingPath),
          normalizerVersion,
          chunkerVersion,
        ],
      );
    }

    // Stale-publication re-check -- the single enforcement point that
    // makes this safe even if contentItem.updatedAt is already arbitrarily
    // stale by the time this transaction runs (a replacement/archive
    // elsewhere already committed in the meantime). FOR UPDATE takes the
    // row lock so a concurrent replacement transaction either already
    // committed (and this read sees its new updated_at) or is forced to
    // wait until THIS transaction finishes (never an interleaving where
    // both race past each other).
    const { rows } = await client.query(
      `SELECT updated_at FROM content_items WHERE id = $1 FOR UPDATE`,
      [contentItem.id],
    );
    const current = rows[0] as { updated_at: Date } | undefined;
    if (!current || current.updated_at.getTime() !== contentItem.updatedAt.getTime()) {
      await client.query('ROLLBACK');
      return { kind: 'STALE_VERSION' };
    }

    await client.query('COMMIT');
    return { kind: 'PUBLISHED', chunkCount: chunks.length };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

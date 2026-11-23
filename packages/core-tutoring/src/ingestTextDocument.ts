import { normalizeDocumentText } from './textNormalization';
import { chunkNormalizedText, type ChunkingOptions } from './textChunking';
import { publishDocumentChunks } from './chunkPersistence';
import { readTextDocument, type RawDocumentReaderDeps } from './rawDocumentReader';
import type { SqlPool } from './acceptanceTransaction';
import type { ResolvedScope } from './scope';

// Task 6B, Phase 2 (CMS text ingestion): the single orchestration point
// composing readTextDocument() -> normalizeDocumentText() ->
// chunkNormalizedText() -> publishDocumentChunks(), in that order.
// -----------------------------------------------------------------------
// Every intermediate rejection (scope/authorization/lifecycle/size/
// encoding, or empty content) short-circuits here with its own distinct
// outcome kind -- never silently treated as success, and never retried
// automatically within this function. A caller that wants a retry
// re-invokes ingestTextDocument() itself; nothing here loops or sleeps.
// -----------------------------------------------------------------------

export type IngestOutcome =
  | { readonly kind: 'PUBLISHED'; readonly chunkCount: number }
  | { readonly kind: 'STALE_VERSION' }
  | { readonly kind: 'EMPTY_CONTENT' }
  | { readonly kind: 'NOT_IN_SCOPE' }
  | { readonly kind: 'UNSUPPORTED_ASSET_KIND' }
  | { readonly kind: 'NO_LONGER_PUBLISHED' }
  | { readonly kind: 'REPLACED' }
  | { readonly kind: 'OBJECT_MISSING' }
  | { readonly kind: 'OBJECT_TOO_LARGE' }
  | { readonly kind: 'INVALID_UTF8' };

export interface IngestTextDocumentOptions {
  readonly maxBytes: number;
  /** Recorded on every persisted chunk row -- lets a future logic change be distinguished from a genuine source-content change. Not inferred automatically; the caller states which version of its own normalization logic it's running. */
  readonly normalizerVersion: number;
  /** Same purpose as {@link IngestTextDocumentOptions.normalizerVersion}, for the chunker. */
  readonly chunkerVersion: number;
  readonly chunking?: ChunkingOptions;
}

/**
 * Ingests one text/markdown document already present in `scope`: reads
 * its current authoritative bytes (via the sole approved raw-read path,
 * {@link readTextDocument}), normalizes, chunks, and atomically publishes
 * the result. Returns a terminal, typed outcome for every possible path
 * -- there is no "partial success" result.
 */
export async function ingestTextDocument(
  deps: RawDocumentReaderDeps,
  pool: SqlPool,
  scope: ResolvedScope,
  documentId: string,
  options: IngestTextDocumentOptions,
): Promise<IngestOutcome> {
  const readResult = await readTextDocument(deps, scope, documentId, options.maxBytes);
  if (readResult.kind !== 'READ') {
    return { kind: readResult.kind };
  }

  const normalized = normalizeDocumentText(readResult.bytes);
  if (normalized.kind === 'EMPTY_CONTENT') {
    return { kind: 'EMPTY_CONTENT' };
  }

  const chunks = chunkNormalizedText(normalized.text, options.chunking);

  return publishDocumentChunks(
    pool,
    readResult.contentItem,
    chunks,
    options.normalizerVersion,
    options.chunkerVersion,
  );
}

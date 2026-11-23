import {
  getPublishedContentItemForPlans,
  type ContentItem,
  type CustomerContentServiceDeps,
} from '@acos/core-cms';
import { permittedContentPlans, type CmsAccessDeps } from '@acos/core-subscriptions';

import { assertResolvedScope, type ResolvedScope } from './scope';

// CMS-PO-018-STAGE3-RAW-READ-001 -- the sole, approved mediation point
// for server-side raw-object reading (the capability Task 6A.1 §4
// identified as a genuine new access-control boundary, and which the
// Product Owner approved as a tutoring-scoped wrapper rather than a
// general method on the shared `AssetStorage` interface).
// -----------------------------------------------------------------------
// Constraint 1 (no caller-supplied arbitrary storage keys): the only
// way into readTextDocument() is a `documentId` that is already a
// member of a real `ResolvedScope.documents` map -- never a bare
// `storageKey` string. `scope` itself is asserted via `assertResolvedScope`,
// the same Symbol-brand + WeakSet-backed guarantee (Stage 2 Gate 1,
// independently reviewed GO) that already prevents a forged scope
// object from reaching this function.
// -----------------------------------------------------------------------

const SUPPORTED_TEXT_ASSET_KINDS = new Set(['txt', 'md']);

export type ReadTextDocumentResult =
  | { readonly kind: 'READ'; readonly contentItem: ContentItem; readonly bytes: Buffer }
  | { readonly kind: 'NOT_IN_SCOPE' }
  | { readonly kind: 'UNSUPPORTED_ASSET_KIND' }
  | { readonly kind: 'NO_LONGER_PUBLISHED' }
  | { readonly kind: 'REPLACED' }
  | { readonly kind: 'OBJECT_MISSING' }
  | { readonly kind: 'OBJECT_TOO_LARGE' }
  | { readonly kind: 'INVALID_UTF8' };

/** The two capabilities this wrapper composes -- intentionally the narrowest possible slice of `AssetStorage` plus the separate `RawObjectReader`, not the full interfaces, so a test double only needs to implement what's actually used. */
export interface RawDocumentReaderStorage {
  headObject(key: string): Promise<{ bytes: number; contentType: string } | null>;
  readObjectBytes(key: string, maxBytes: number): Promise<Buffer | null>;
}

export interface RawDocumentReaderDeps extends CmsAccessDeps, CustomerContentServiceDeps {
  storage: RawDocumentReaderStorage;
}

/**
 * Reads the raw bytes of a text-asset (`txt`/`md`) document that is
 * already present in `scope.documents` -- the caller's own,
 * independently-reviewed, server-resolved allow-list
 * (`resolveTopicDocumentScope`). This is the ONLY approved path to a
 * document's raw content anywhere in this codebase; nothing else may
 * call `RawObjectReader`/`createR2RawObjectReader` directly.
 *
 * Constraint 2 (revalidate before reading): `scope` may be arbitrarily
 * stale by the time this runs -- a document could have been replaced,
 * archived, or unpublished since scope resolution. This function never
 * trusts `scope.documents`' own snapshot of the content item; it always
 * re-fetches the CURRENT row via the same canonical
 * `permittedContentPlans` + `getPublishedContentItemForPlans` check
 * `scope.ts` itself uses, and fails closed (`NO_LONGER_PUBLISHED`) if
 * that current state no longer qualifies -- mirroring the "re-lock and
 * re-read before the final action" discipline this engagement already
 * applied to ingestion's stale-publication protection.
 *
 * Constraint 3 (strict max size): `headObject()` is checked BEFORE any
 * byte is read; `RawObjectReader.readObjectBytes` independently enforces
 * the same cap again against the actual streamed bytes (see its own doc
 * comment) -- belt-and-suspenders, never read-then-check.
 *
 * Constraint 4 (reject unsupported asset types): only `txt`/`md` may be
 * read, even for an otherwise valid, authorized, published document.
 *
 * Constraint 5 (fail closed): every rejection is a distinct, typed
 * result kind -- never a thrown exception for an expected rejection,
 * and never partial/empty content presented as a successful read.
 */
export async function readTextDocument(
  deps: RawDocumentReaderDeps,
  scope: ResolvedScope,
  documentId: string,
  maxBytes: number,
): Promise<ReadTextDocumentResult> {
  assertResolvedScope(scope);

  const scoped = scope.documents.get(documentId);
  if (!scoped) return { kind: 'NOT_IN_SCOPE' };

  const permitted = await permittedContentPlans(deps, scope.userId, new Date());
  const current = await getPublishedContentItemForPlans(deps, documentId, permitted);
  if (!current || current.owningProductId !== scope.productId) {
    return { kind: 'NO_LONGER_PUBLISHED' };
  }

  if (current.assetKind === null || !SUPPORTED_TEXT_ASSET_KINDS.has(current.assetKind)) {
    return { kind: 'UNSUPPORTED_ASSET_KIND' };
  }
  if (current.storageKey === null) {
    return { kind: 'OBJECT_MISSING' };
  }

  // The document may have been replaced since scope resolution. If the
  // CURRENT storageKey differs from what `scope` captured, fail closed
  // rather than silently serving either the old (now-superseded) object
  // or the new one under a scope that never actually vouched for it --
  // the caller must re-resolve scope and retry.
  if (scoped.storageKey !== current.storageKey) {
    return { kind: 'REPLACED' };
  }

  const metadata = await deps.storage.headObject(current.storageKey);
  if (!metadata) return { kind: 'OBJECT_MISSING' };
  if (metadata.bytes > maxBytes) return { kind: 'OBJECT_TOO_LARGE' };

  const bytes = await deps.storage.readObjectBytes(current.storageKey, maxBytes);
  if (bytes === null) return { kind: 'OBJECT_MISSING' };

  if (!isValidUtf8(bytes)) return { kind: 'INVALID_UTF8' };

  return { kind: 'READ', contentItem: current, bytes };
}

/**
 * Round-trip validity check: `Buffer#toString('utf-8')` replaces
 * invalid byte sequences with U+FFFD rather than throwing, so decoding
 * alone never reveals an invalid sequence. Re-encoding the decoded
 * string and comparing byte-for-byte against the original is the
 * standard way to detect that substitution happened, without a
 * dedicated UTF-8-validation dependency.
 */
function isValidUtf8(bytes: Buffer): boolean {
  const decoded = bytes.toString('utf-8');
  return Buffer.compare(Buffer.from(decoded, 'utf-8'), bytes) === 0;
}

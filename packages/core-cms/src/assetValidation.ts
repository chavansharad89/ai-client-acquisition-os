import { CmsValidationError } from './errors';

// CMS-PO-010(R2) Phase 2 -- basic asset-upload validation and the
// system-generated storage-key shape, both pure/synchronous so they can
// be exercised identically whether validating a caller's DECLARED
// upload-authorization request or the ACTUAL object metadata
// `headObject()` returns during completion (CMS-PO-010(R2) Secondary
// Decision 5: "basic validation only" -- extension allowlist, MIME
// check, size ceiling; no malware/virus scanning or deep content
// inspection, deliberately not implemented here).
// -----------------------------------------------------------------------

/** 500 MB per asset (CMS-PO-010(R2) Secondary Decision 4), the default limit for every approved type that has no smaller, type-specific limit below. */
export const MAX_ASSET_BYTES = 500 * 1024 * 1024;

/**
 * CMS-PO-018-STAGE3-TEXT-ASSET-001 (Option D, approved 2026-11-22): a
 * text-based lesson is not a scanned document or a video -- a
 * 500MB "lesson" is never legitimate and is far more likely a corrupt
 * upload or an abuse attempt than a real text file. 5 MB is a
 * deliberately generous ceiling: a technical lesson with extensive code
 * samples runs to a few hundred KB at most in practice, so this leaves
 * roughly a 10-20x safety margin while still bounding the resource cost
 * (storage, and whatever future process reads the full object -- the
 * tutoring ingestion layer, not yet built) of any single text asset.
 */
export const MAX_TEXT_ASSET_BYTES = 5 * 1024 * 1024;

/**
 * Extension -> approved MIME type(s) (CMS-PO-010(R2)-D). A contentType
 * not in this list for the given extension is rejected even if the
 * extension alone is approved -- extension is never trusted alone.
 * `zip` accepts both the standard and the common non-standard MIME type
 * browsers/OSes actually send for it.
 *
 * `txt`/`md` (CMS-PO-018-STAGE3-TEXT-ASSET-001, Option D, approved
 * 2026-11-22): `text/plain` is the one MIME type every browser/OS
 * agrees on for `.txt`. `.md` has no single universally-agreed MIME
 * type -- `text/markdown` (RFC 7763) is the modern standard and
 * `text/x-markdown` is the common legacy value some tools still send;
 * both are accepted, but `text/plain` is deliberately NOT accepted for
 * `.md` (and vice versa) even though some OS file-type registries will
 * report a `.md` file as `text/plain` -- accepting that would blur the
 * extension/MIME binding this allowlist exists to enforce. A caller
 * whose OS mis-reports a `.md` upload's MIME type as `text/plain` will
 * see a `mime-mismatch` rejection; this is a known, disclosed trade-off
 * of keeping the binding strict, not an oversight.
 */
const ASSET_ALLOWLIST: Readonly<Record<string, readonly string[]>> = {
  pdf: ['application/pdf'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  zip: ['application/zip', 'application/x-zip-compressed'],
  jpg: ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png: ['image/png'],
  webp: ['image/webp'],
  mp4: ['video/mp4'],
  txt: ['text/plain'],
  md: ['text/markdown', 'text/x-markdown'],
};

/** Extensions with a smaller-than-default size ceiling (see {@link MAX_TEXT_ASSET_BYTES}'s doc comment for why text assets get their own, lower limit). Anything not listed here uses {@link MAX_ASSET_BYTES}. */
const MAX_BYTES_BY_EXTENSION: Readonly<Record<string, number>> = {
  txt: MAX_TEXT_ASSET_BYTES,
  md: MAX_TEXT_ASSET_BYTES,
};

function maxBytesForExtension(extension: string): number {
  return MAX_BYTES_BY_EXTENSION[extension] ?? MAX_ASSET_BYTES;
}

export function normalizeAssetExtension(extension: string): string {
  return extension.trim().toLowerCase().replace(/^\./, '');
}

export interface AssetCandidate {
  extension: string;
  contentType: string;
  bytes: number;
}

/**
 * Throws {@link CmsValidationError} if `candidate` fails any
 * CMS-PO-010(R2) basic-validation rule. Callers run this twice in
 * practice: once against the caller's DECLARED values when authorizing
 * an upload, and again against the ACTUAL `headObject()` result when
 * completing one -- the second call is what actually gates the asset,
 * per CMS-PO-010(R2)'s instruction not to merely trust the original
 * request.
 */
export function validateAssetCandidate(candidate: AssetCandidate): void {
  const extension = normalizeAssetExtension(candidate.extension);
  const allowedMimeTypes = ASSET_ALLOWLIST[extension];
  if (!allowedMimeTypes) {
    throw new CmsValidationError(
      'extension',
      'unsupported-extension',
      `assets: extension '${extension}' is not in the approved allowlist`,
    );
  }
  if (!allowedMimeTypes.includes(candidate.contentType)) {
    throw new CmsValidationError(
      'contentType',
      'mime-mismatch',
      `assets: contentType '${candidate.contentType}' does not match extension '${extension}'`,
    );
  }
  if (!Number.isInteger(candidate.bytes) || candidate.bytes <= 0) {
    // A zero-byte candidate is rejected here, unconditionally, for every
    // extension including txt/md -- an empty file is never a valid
    // lesson upload, and this check already applied to every existing
    // type before text assets existed; nothing new is needed for text.
    throw new CmsValidationError('bytes', 'invalid-size', 'assets: bytes must be a positive integer');
  }
  const maxBytes = maxBytesForExtension(extension);
  if (candidate.bytes > maxBytes) {
    throw new CmsValidationError(
      'bytes',
      'invalid-size',
      `assets: bytes (${candidate.bytes}) exceeds the ${maxBytes}-byte maximum for '${extension}'`,
    );
  }
}

// CMS-PO-018-STAGE3-TEXT-ASSET-001 -- content-integrity notes (Task
// 6A.1 §3.D), applying to txt/md exactly as they apply to every other
// asset type, since nothing below is new behavior for text specifically:
//
// - Byte-for-byte preservation: this module, and everything upstream of
//   R2 storage, never reads or touches an asset's actual content --
//   only its declared/observed extension, contentType, and byte count.
//   The uploaded bytes are never normalized, transformed, or re-encoded
//   at this layer (or any layer that exists today). Line endings,
//   Markdown syntax, and any other content detail are preserved exactly
//   as uploaded, structurally, because nothing in this pipeline is
//   capable of altering them.
// - Encoding/UTF-8 validity is explicitly NOT checked here, and cannot
//   be: `validateAssetCandidate` only ever sees extension/contentType/
//   byte-count (declared at authorization time, or `headObject()`'s
//   metadata at completion time) -- never the object's actual content.
//   Verifying an uploaded .txt/.md file is valid UTF-8 would require
//   reading its bytes server-side, a capability that does not exist in
//   this codebase today (Task 6A's own investigation finding) and is
//   explicitly out of this change's scope (Task 6A.1 §4, handled
//   separately). This is a disclosed limitation, not a silent gap: an
//   uploaded text file with invalid byte sequences is accepted by this
//   validation layer exactly as a PDF with unexpected internal
//   structure already is -- whatever layer eventually reads the
//   content (the future tutoring ingestion/normalization step, or a
//   future server-side-read capability) is responsible for rejecting
//   invalid encoding at that point, not this one.
// - Unsafe filenames / path traversal: structurally impossible at this
//   layer already, for every asset type, including txt/md -- neither
//   `validateAssetCandidate` nor `buildAssetStorageKey` takes a
//   client-supplied filename as input at all (see `buildAssetStorageKey`
//   below: only `owningProductId`, a server-generated `segmentId`, and
//   the already-validated `extension`). There is no filename parameter
//   anywhere in this file for an attacker-controlled value to reach.

/** The asset's `assetKind` is its normalized extension -- simple, deterministic, and no enum was ever decided for this TEXT column (types.ts's own comment gives 'FILE'/'VIDEO' only as examples). */
export function assetKindForExtension(extension: string): string {
  return normalizeAssetExtension(extension);
}

const ASSET_KEY_PATTERN = /^cms\/([^/]+)\/assets\/([^/.]+)\.([^/.]+)$/;

/**
 * `cms/<owning-product-id>/assets/<segmentId>.<extension>`
 * (CMS-PO-010(R2) Secondary Decision 3). `segmentId` is system-generated
 * (an upload-session id, or -- after a replacement is published -- the
 * id the replacement row had before it was consumed); the caller never
 * supplies it or any other part of the key.
 */
export function buildAssetStorageKey(owningProductId: string, segmentId: string, extension: string): string {
  return `cms/${owningProductId}/assets/${segmentId}.${normalizeAssetExtension(extension)}`;
}

export interface ParsedAssetStorageKey {
  owningProductId: string;
  segmentId: string;
  extension: string;
}

/** Inverse of {@link buildAssetStorageKey}. Returns null for anything that doesn't match the approved shape -- never throws, since a malformed key is a normal, expected validation outcome for a caller-supplied value. */
export function parseAssetStorageKey(key: string): ParsedAssetStorageKey | null {
  const match = ASSET_KEY_PATTERN.exec(key);
  if (!match) return null;
  // Non-null: the pattern's three capturing groups are all mandatory
  // (none optional/quantified), so a successful match always populates
  // match[1..3].
  return { owningProductId: match[1]!, segmentId: match[2]!, extension: match[3]! };
}

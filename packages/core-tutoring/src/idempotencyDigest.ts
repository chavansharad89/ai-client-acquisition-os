import { createHash, createHmac } from 'node:crypto';

// Stage 3, Task 4, Phase 2 (CMS-PO-018-STAGE3-AUTH-001), implementing
// Gate A Decision B (CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md,
// approved 2026-11-22): an HMAC-SHA256 digest of the client-supplied
// idempotency key, with key versioning, replaces permanent storage of
// the raw key. The raw key and the HMAC secret are used only in memory
// here, within one function call each, and never returned, logged, or
// otherwise retained by this module.
// -----------------------------------------------------------------------

/** Thrown for configuration/programming errors — never for attacker-controlled input. Mirrors `RazorpaySignatureConfigError`'s fail-fast convention (packages/core-payments/src/razorpaySignature.ts): this must surface as a startup/wiring bug, not be silently swallowed. */
export class IdempotencyKeyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyKeyConfigError';
  }
}

/** Thrown when a lookup needs to verify against a `key_version` this process has no secret configured for — e.g. a row written under a since-retired version outside any configured rotation-overlap window. This is the explicit, fail-closed behavior Gate A Decision B requires for "invalid/unknown key version": it never falls back to treating the row as absent or the key as fresh. */
export class UnknownKeyVersionError extends Error {
  constructor(version: number) {
    super(`idempotency key version ${version} has no configured secret`);
    this.name = 'UnknownKeyVersionError';
  }
}

/**
 * The secret(s) available to this process for computing or verifying
 * idempotency-key and payload-fingerprint digests, keyed by version.
 * `currentVersion` is the version used for every NEW digest. Historical
 * versions (at most one, by this module's design — see
 * {@link loadHmacKeyVersions}) are retained only so a request whose
 * existing row was written under the previous secret can still be
 * recognized during a bounded rotation-overlap window; this module
 * never uses a historical version to produce a new digest.
 */
export interface HmacKeyVersions {
  readonly currentVersion: number;
  readonly secretsByVersion: ReadonlyMap<number, string>;
}

export interface HmacKeyEnv {
  readonly secret: string;
  readonly version: number;
  readonly previousSecret?: string;
  readonly previousVersion?: number;
}

/**
 * Builds the in-memory key-version table from configuration (in
 * production, `packages/config/src/env.ts`'s `TUTORING_IDEMPOTENCY_HMAC_SECRET`
 * / `_VERSION` / `_PREVIOUS` fields). Fails closed — throws rather than
 * falling back to a weak or absent secret — if the current secret is
 * missing/empty, or if a previous secret is given without its version
 * (or vice versa), or if the two versions collide. This function never
 * generates a secret itself; callers always obtain it from configuration.
 *
 * Deliberately supports at most one historical version, not an
 * unbounded list: Gate A Decision B asks for "a bounded rotation-overlap
 * window," not an open-ended key history. Once that window closes,
 * operators are expected to drop the previous-secret configuration
 * entirely (not add a third), accepting that a request whose key
 * predates the window can no longer be recognized as a replay — the
 * documented, accepted trade-off of never persisting the raw key.
 */
export function loadHmacKeyVersions(env: HmacKeyEnv): HmacKeyVersions {
  if (typeof env.secret !== 'string' || env.secret.length === 0) {
    throw new IdempotencyKeyConfigError(
      'loadHmacKeyVersions: the current HMAC secret must be a non-empty string',
    );
  }
  if (!Number.isInteger(env.version) || env.version < 1) {
    throw new IdempotencyKeyConfigError(
      'loadHmacKeyVersions: the current key version must be a positive integer',
    );
  }

  const secretsByVersion = new Map<number, string>([[env.version, env.secret]]);

  const hasPreviousSecret = env.previousSecret !== undefined;
  const hasPreviousVersion = env.previousVersion !== undefined;
  if (hasPreviousSecret !== hasPreviousVersion) {
    throw new IdempotencyKeyConfigError(
      'loadHmacKeyVersions: a previous secret and a previous version must be configured together, or not at all',
    );
  }
  if (hasPreviousSecret && hasPreviousVersion) {
    if (env.previousSecret!.length === 0) {
      throw new IdempotencyKeyConfigError(
        'loadHmacKeyVersions: the previous HMAC secret, if configured, must be non-empty',
      );
    }
    if (!Number.isInteger(env.previousVersion!) || env.previousVersion! < 1) {
      throw new IdempotencyKeyConfigError(
        'loadHmacKeyVersions: the previous key version, if configured, must be a positive integer',
      );
    }
    if (env.previousVersion === env.version) {
      throw new IdempotencyKeyConfigError(
        'loadHmacKeyVersions: the previous key version must differ from the current version',
      );
    }
    secretsByVersion.set(env.previousVersion!, env.previousSecret!);
  }

  return { currentVersion: env.version, secretsByVersion };
}

/**
 * Computes the digest a NEW request's `idempotency_key_digest` column
 * must store, together with the `key_version` it was computed under —
 * always the CURRENT version, never a historical one.
 */
export function computeIdempotencyKeyDigest(
  rawKey: string,
  keys: HmacKeyVersions,
): { readonly digest: string; readonly keyVersion: number } {
  const secret = keys.secretsByVersion.get(keys.currentVersion);
  if (secret === undefined) {
    // Cannot happen via loadHmacKeyVersions, but asserted explicitly so a
    // future caller that hand-builds HmacKeyVersions fails closed too.
    throw new IdempotencyKeyConfigError(
      `computeIdempotencyKeyDigest: no secret configured for the current key version ${keys.currentVersion}`,
    );
  }
  return { digest: createHmac('sha256', secret).update(rawKey).digest('hex'), keyVersion: keys.currentVersion };
}

/**
 * The ordered list of `(digest, keyVersion)` candidates a lookup should
 * try, given the raw key a client just supplied: the current version
 * first (so a brand-new request's INSERT and a pre-existing row written
 * after rotation are found the same way), then the configured previous
 * version, if any — the mechanism that lets a request whose row predates
 * a secret rotation still be recognized within the overlap window.
 *
 * Does not itself query anything — the repository layer (Phase 3) runs
 * each candidate's digest against `(user_id, idempotency_key_digest)`
 * in turn, stopping at the first match.
 */
export function candidateDigestsForLookup(
  rawKey: string,
  keys: HmacKeyVersions,
): ReadonlyArray<{ readonly digest: string; readonly keyVersion: number }> {
  const versionsInOrder = [keys.currentVersion, ...[...keys.secretsByVersion.keys()].filter((v) => v !== keys.currentVersion)];
  return versionsInOrder.map((keyVersion) => {
    const secret = keys.secretsByVersion.get(keyVersion);
    if (secret === undefined) {
      // Unreachable given secretsByVersion.keys() is the source of
      // versionsInOrder, but kept as an explicit guard rather than a
      // non-null assertion, consistent with this module's fail-closed
      // posture everywhere else.
      throw new UnknownKeyVersionError(keyVersion);
    }
    return { digest: createHmac('sha256', secret).update(rawKey).digest('hex'), keyVersion };
  });
}

/**
 * Re-derives the digest for a specific, already-known `key_version` —
 * used when a row's own `key_version` column (read back from the
 * database) must be verified against rather than guessed. Throws
 * {@link UnknownKeyVersionError} if this process has no secret for that
 * version — the explicit, fail-closed "invalid/unknown key version"
 * behavior Gate A Decision B requires, rather than silently treating the
 * row as unrecognized/absent.
 */
export function digestForKnownKeyVersion(
  rawKey: string,
  keyVersion: number,
  keys: HmacKeyVersions,
): string {
  const secret = keys.secretsByVersion.get(keyVersion);
  if (secret === undefined) {
    throw new UnknownKeyVersionError(keyVersion);
  }
  return createHmac('sha256', secret).update(rawKey).digest('hex');
}

/**
 * The normalized, minimal shape a payload fingerprint is computed over.
 * Deliberately excludes the raw question text itself — only its own
 * digest is included — so this module never becomes a second place raw
 * learner-submitted text could leak into, independent of the separately
 * governed `answer_text`/30-day-retention design.
 */
export interface NormalizedRequestPayload {
  readonly productId: string;
  readonly topicId: string;
  readonly questionText: string;
}

/**
 * Computes the `payload_fingerprint` column's value: an unkeyed SHA-256
 * digest of a canonical JSON representation of `{productId, topicId,
 * questionTextDigest}`, where `questionTextDigest` is itself a SHA-256
 * digest of the raw question text — never the raw text directly. An
 * unkeyed digest is sufficient here (unlike the idempotency key itself,
 * Decision B's HMAC choice): this fingerprint is used only for
 * equality-comparison conflict detection within one already-authenticated
 * `(user_id, idempotency_key_digest)` pair, never as an access-control or
 * uniqueness boundary on its own, so there is no enumeration/guessing
 * threat model an HMAC's keyed secrecy would need to defend against —
 * the same reasoning `packages/core-entitlements/src/accessToken.ts`'s
 * own plain-digest choice documents for its own, differently-shaped,
 * low-stakes case.
 */
export function computePayloadFingerprint(payload: NormalizedRequestPayload): string {
  const questionTextDigest = createHash('sha256').update(payload.questionText).digest('hex');
  const canonical = JSON.stringify({
    productId: payload.productId,
    topicId: payload.topicId,
    questionTextDigest,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

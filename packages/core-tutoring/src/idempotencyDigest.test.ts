import { describe, expect, it } from 'vitest';

import {
  candidateDigestsForLookup,
  computeIdempotencyKeyDigest,
  computePayloadFingerprint,
  digestForKnownKeyVersion,
  IdempotencyKeyConfigError,
  loadHmacKeyVersions,
  UnknownKeyVersionError,
} from './idempotencyDigest';

const CURRENT = { secret: 'current-secret-do-not-use-in-production', version: 2 };
const PREVIOUS = { secret: 'previous-secret-do-not-use-in-production', version: 1 };

describe('loadHmacKeyVersions', () => {
  it('builds a key table from a current secret alone', () => {
    const keys = loadHmacKeyVersions(CURRENT);
    expect(keys.currentVersion).toBe(2);
    expect(keys.secretsByVersion.get(2)).toBe(CURRENT.secret);
    expect(keys.secretsByVersion.size).toBe(1);
  });

  it('builds a key table with a current and one previous secret', () => {
    const keys = loadHmacKeyVersions({ ...CURRENT, previousSecret: PREVIOUS.secret, previousVersion: PREVIOUS.version });
    expect(keys.secretsByVersion.get(1)).toBe(PREVIOUS.secret);
    expect(keys.secretsByVersion.get(2)).toBe(CURRENT.secret);
    expect(keys.secretsByVersion.size).toBe(2);
  });

  it('fails closed on a missing/empty current secret, never defaulting one', () => {
    expect(() => loadHmacKeyVersions({ secret: '', version: 1 })).toThrow(IdempotencyKeyConfigError);
  });

  it('fails closed on a non-positive-integer current version', () => {
    expect(() => loadHmacKeyVersions({ secret: 'x', version: 0 })).toThrow(IdempotencyKeyConfigError);
    expect(() => loadHmacKeyVersions({ secret: 'x', version: 1.5 })).toThrow(IdempotencyKeyConfigError);
  });

  it('rejects a previous secret configured without a previous version', () => {
    expect(() => loadHmacKeyVersions({ ...CURRENT, previousSecret: PREVIOUS.secret })).toThrow(
      IdempotencyKeyConfigError,
    );
  });

  it('rejects a previous version configured without a previous secret', () => {
    expect(() => loadHmacKeyVersions({ ...CURRENT, previousVersion: PREVIOUS.version })).toThrow(
      IdempotencyKeyConfigError,
    );
  });

  it('rejects a previous version equal to the current version', () => {
    expect(() =>
      loadHmacKeyVersions({ ...CURRENT, previousSecret: PREVIOUS.secret, previousVersion: CURRENT.version }),
    ).toThrow(IdempotencyKeyConfigError);
  });
});

describe('computeIdempotencyKeyDigest', () => {
  const keys = loadHmacKeyVersions(CURRENT);

  it('is deterministic: the same raw key and secret always produce the same digest', () => {
    const a = computeIdempotencyKeyDigest('learner-supplied-key-1', keys);
    const b = computeIdempotencyKeyDigest('learner-supplied-key-1', keys);
    expect(a.digest).toBe(b.digest);
    expect(a.keyVersion).toBe(2);
  });

  it('produces different digests for different raw keys under the same secret', () => {
    const a = computeIdempotencyKeyDigest('key-a', keys);
    const b = computeIdempotencyKeyDigest('key-b', keys);
    expect(a.digest).not.toBe(b.digest);
  });

  it('always tags the digest with the CURRENT version, never a historical one', () => {
    const withHistory = loadHmacKeyVersions({ ...CURRENT, previousSecret: PREVIOUS.secret, previousVersion: PREVIOUS.version });
    const result = computeIdempotencyKeyDigest('some-key', withHistory);
    expect(result.keyVersion).toBe(CURRENT.version);
  });

  it('never returns the raw key itself as or within the digest', () => {
    const rawKey = 'a-very-distinctive-raw-key-value';
    const { digest } = computeIdempotencyKeyDigest(rawKey, keys);
    expect(digest).not.toContain(rawKey);
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('candidateDigestsForLookup', () => {
  it('returns only the current-version digest when no previous secret is configured', () => {
    const keys = loadHmacKeyVersions(CURRENT);
    const candidates = candidateDigestsForLookup('some-key', keys);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]!.keyVersion).toBe(CURRENT.version);
  });

  it('returns the current-version digest FIRST, then the previous-version digest, during a rotation-overlap window', () => {
    const keys = loadHmacKeyVersions({ ...CURRENT, previousSecret: PREVIOUS.secret, previousVersion: PREVIOUS.version });
    const candidates = candidateDigestsForLookup('some-key', keys);
    expect(candidates).toHaveLength(2);
    expect(candidates[0]!.keyVersion).toBe(CURRENT.version);
    expect(candidates[1]!.keyVersion).toBe(PREVIOUS.version);
    // The two candidates must actually differ -- proving they were
    // computed under their own distinct secrets, not the same one twice.
    expect(candidates[0]!.digest).not.toBe(candidates[1]!.digest);
  });

  it('a request accepted under the previous secret is still recognizable: its old digest appears among the new candidates', () => {
    const rawKey = 'a-request-from-before-rotation';
    const beforeRotation = loadHmacKeyVersions(PREVIOUS);
    const originalDigest = computeIdempotencyKeyDigest(rawKey, beforeRotation).digest;

    const afterRotation = loadHmacKeyVersions({ ...CURRENT, previousSecret: PREVIOUS.secret, previousVersion: PREVIOUS.version });
    const candidates = candidateDigestsForLookup(rawKey, afterRotation);

    expect(candidates.some((c) => c.digest === originalDigest && c.keyVersion === PREVIOUS.version)).toBe(true);
  });
});

describe('digestForKnownKeyVersion', () => {
  it('re-derives the same digest as computeIdempotencyKeyDigest for the current version', () => {
    const keys = loadHmacKeyVersions(CURRENT);
    const { digest, keyVersion } = computeIdempotencyKeyDigest('key-x', keys);
    expect(digestForKnownKeyVersion('key-x', keyVersion, keys)).toBe(digest);
  });

  it('fails closed for a key_version this process has no secret configured for', () => {
    const keys = loadHmacKeyVersions(CURRENT);
    expect(() => digestForKnownKeyVersion('key-x', 99, keys)).toThrow(UnknownKeyVersionError);
  });
});

describe('computePayloadFingerprint', () => {
  it('is deterministic for identical inputs', () => {
    const payload = { productId: 'p1', topicId: 't1', questionText: 'What is a derivative?' };
    expect(computePayloadFingerprint(payload)).toBe(computePayloadFingerprint({ ...payload }));
  });

  it('differs when the question text differs, even if product/topic match', () => {
    const base = { productId: 'p1', topicId: 't1', questionText: 'What is a derivative?' };
    const changed = { ...base, questionText: 'What is an integral?' };
    expect(computePayloadFingerprint(base)).not.toBe(computePayloadFingerprint(changed));
  });

  it('differs when product or topic differ, even with identical question text', () => {
    const base = { productId: 'p1', topicId: 't1', questionText: 'Same question' };
    expect(computePayloadFingerprint(base)).not.toBe(computePayloadFingerprint({ ...base, productId: 'p2' }));
    expect(computePayloadFingerprint(base)).not.toBe(computePayloadFingerprint({ ...base, topicId: 't2' }));
  });

  it('never embeds the raw question text in its output', () => {
    const questionText = 'a very distinctive raw question nobody else would type';
    const fingerprint = computePayloadFingerprint({ productId: 'p1', topicId: 't1', questionText });
    expect(fingerprint).not.toContain(questionText);
    expect(fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });
});

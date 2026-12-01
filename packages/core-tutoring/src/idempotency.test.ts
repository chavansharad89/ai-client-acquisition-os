import { describe, expect, it } from 'vitest';

import {
  ANSWER_NO_LONGER_AVAILABLE_MESSAGE,
  answerNoLongerAvailableMessage,
  isReplay,
  resolveIdempotentRequest,
  type IdempotentRequestRecord,
  type RetainedAnswerContent,
} from './idempotency';

const content: RetainedAnswerContent = {
  disposition: 'ANSWER',
  answer: 'The photosynthesis process converts light energy into chemical energy.',
  citations: [{ documentId: 'doc-1', sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 3, headingPath: [] }],
};

function record(overrides: Partial<IdempotentRequestRecord> = {}): IdempotentRequestRecord {
  return {
    key: 'idem-key-1',
    payloadFingerprint: 'fp-a',
    status: 'COMPLETED',
    content,
    refusalReason: null,
    ...overrides,
  };
}

describe('resolveIdempotentRequest', () => {
  it('1. first acceptance of a new key is NEW_REQUEST', () => {
    const result = resolveIdempotentRequest(undefined, { key: 'idem-key-1', payloadFingerprint: 'fp-a' });
    expect(result).toEqual({ kind: 'NEW_REQUEST' });
    expect(isReplay(result)).toBe(false);
  });

  it('2. replay with the same key and same payload returns the original retained answer, not a new one', () => {
    const existing = record();
    const result = resolveIdempotentRequest(existing, { key: existing.key, payloadFingerprint: existing.payloadFingerprint });
    expect(result).toEqual({ kind: 'REPLAY_ANSWER', content });
    // the exact same content object the original request produced, never a freshly generated one.
    if (result.kind === 'REPLAY_ANSWER') {
      expect(result.content).toBe(content);
    }
  });

  it('3. the same key with a different payload is a conflict, not a silent accept or overwrite', () => {
    const existing = record({ payloadFingerprint: 'fp-a' });
    const result = resolveIdempotentRequest(existing, { key: existing.key, payloadFingerprint: 'fp-b' });
    expect(result).toEqual({ kind: 'PAYLOAD_CONFLICT' });
  });

  it('4. replay after answer-content deletion returns the stable non-content resolution, never the original key/payload', () => {
    const existing = record({ content: null });
    const result = resolveIdempotentRequest(existing, { key: existing.key, payloadFingerprint: existing.payloadFingerprint });
    expect(result).toEqual({ kind: 'REPLAY_CONTENT_EXPIRED' });
    expect(answerNoLongerAvailableMessage(result)).toBe(ANSWER_NO_LONGER_AVAILABLE_MESSAGE);
  });

  it('5. a replay resolution never carries anything that would let a caller invoke inference for it', () => {
    // There is no `generate`/inference dependency anywhere in this module's
    // signature — resolveIdempotentRequest cannot call one even by mistake.
    // What this test asserts is the caller-facing contract: every non-new
    // resolution is flagged by isReplay(), which is the only signal a
    // correctly-written caller has any business branching on before it
    // would otherwise invoke its generator.
    const inFlight = resolveIdempotentRequest(record({ status: 'PROCESSING' }), {
      key: 'idem-key-1',
      payloadFingerprint: 'fp-a',
    });
    const expired = resolveIdempotentRequest(record({ content: null }), { key: 'idem-key-1', payloadFingerprint: 'fp-a' });
    const answered = resolveIdempotentRequest(record(), { key: 'idem-key-1', payloadFingerprint: 'fp-a' });
    for (const result of [inFlight, expired, answered]) {
      expect(isReplay(result)).toBe(true);
    }
  });

  it('6. a replay resolution signals the caller must not increment usage (isReplay is the sole count-gating check)', () => {
    const result = resolveIdempotentRequest(record(), { key: 'idem-key-1', payloadFingerprint: 'fp-a' });
    expect(isReplay(result)).toBe(true);
    expect(result.kind).not.toBe('NEW_REQUEST');
  });

  it('7. a replay resolution signals the caller must not reserve additional budget (same isReplay check)', () => {
    const result = resolveIdempotentRequest(record({ status: 'PROCESSING' }), {
      key: 'idem-key-1',
      payloadFingerprint: 'fp-a',
    });
    expect(isReplay(result)).toBe(true);
    expect(result.kind).not.toBe('NEW_REQUEST');
  });

  it('8. an expired-content resolution carries no answer text or citations at all', () => {
    const result = resolveIdempotentRequest(record({ content: null }), { key: 'idem-key-1', payloadFingerprint: 'fp-a' });
    expect(result.kind).toBe('REPLAY_CONTENT_EXPIRED');
    expect('content' in result).toBe(false);
    expect('answer' in result).toBe(false);
    expect('citations' in result).toBe(false);
  });

  it('a request still ACCEPTED (not yet PROCESSING) is also IN_FLIGHT, not re-processed', () => {
    const result = resolveIdempotentRequest(record({ status: 'ACCEPTED', content: null }), {
      key: 'idem-key-1',
      payloadFingerprint: 'fp-a',
    });
    expect(result).toEqual({ kind: 'IN_FLIGHT' });
  });

  it('a REFUSED original replays its stored refusal reason verbatim, never a fresh one', () => {
    const existing = record({ status: 'REFUSED', content: null, refusalReason: "I can't find a clear answer to this." });
    const result = resolveIdempotentRequest(existing, { key: existing.key, payloadFingerprint: existing.payloadFingerprint });
    expect(result).toEqual({ kind: 'REPLAY_REFUSED', reason: "I can't find a clear answer to this." });
  });

  it('a FAILED original never silently becomes eligible for regeneration on replay', () => {
    const existing = record({ status: 'FAILED', content: null });
    const result = resolveIdempotentRequest(existing, { key: existing.key, payloadFingerprint: existing.payloadFingerprint });
    expect(result).toEqual({ kind: 'REPLAY_FAILED' });
    expect(isReplay(result)).toBe(true);
  });

  it('answerNoLongerAvailableMessage refuses to be called for any non-expired resolution', () => {
    const answered = resolveIdempotentRequest(record(), { key: 'idem-key-1', payloadFingerprint: 'fp-a' });
    expect(() => answerNoLongerAvailableMessage(answered)).toThrow();
    const fresh = resolveIdempotentRequest(undefined, { key: 'idem-key-1', payloadFingerprint: 'fp-a' });
    expect(() => answerNoLongerAvailableMessage(fresh)).toThrow();
  });
});

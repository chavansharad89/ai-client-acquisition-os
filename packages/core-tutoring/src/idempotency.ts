import type { Citation } from './generation';

// Component — Stage 3 Task 1 (idempotency and replay policy), authorized
// under CMS-PO-018-STAGE3-AUTH-001. Pure domain logic only: this module
// holds no state of its own and performs no I/O. Every function is a
// deterministic function of its explicit inputs. The caller is
// responsible for looking up any existing record (from whatever
// persistence mechanism Gate A eventually selects — not decided here)
// and for performing the actual usage-count/budget-reservation/inference
// side effects this module's result tells it whether or not to perform.
//
// Governance this module implements, without revisiting it:
// `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`
// (Option 1 replay behavior; permanent idempotency protection alongside
// audit metadata; the four-category retention separation between audit,
// idempotency, answer content, and financial records) and ED-3's
// idempotency state machine (ACCEPTED -> PROCESSING -> COMPLETED |
// REFUSED | FAILED).
// -----------------------------------------------------------------------

export type IdempotentRequestStatus = 'ACCEPTED' | 'PROCESSING' | 'COMPLETED' | 'REFUSED' | 'FAILED';

/**
 * The generated-answer content of a terminal, non-refused request —
 * independently removable under the approved 30-day answer-content
 * retention policy without touching the record's permanent audit/
 * idempotency fields in {@link IdempotentRequestRecord}.
 */
export interface RetainedAnswerContent {
  readonly disposition: 'ANSWER' | 'PARTIAL_ANSWER';
  readonly answer: string;
  readonly citations: readonly Citation[];
}

/**
 * The permanent audit/idempotency record for a previously-accepted
 * request, as the caller's (not-yet-built, not in scope here) persistence
 * layer would supply it. `content` is independently nullable from
 * `status`: a COMPLETED request's `content` becomes `null` once answer-
 * content retention has removed it, while the record itself — and this
 * field's permanent *absence* thereafter — is never deleted. This
 * independence is the type-level expression of the approved four-category
 * retention separation (audit + idempotency permanent; answer content
 * expirable; financial records out of this module's scope entirely).
 */
export interface IdempotentRequestRecord {
  readonly key: string;
  readonly payloadFingerprint: string;
  readonly status: IdempotentRequestStatus;
  readonly content: RetainedAnswerContent | null;
  readonly refusalReason: string | null;
}

export interface IncomingIdempotentRequest {
  readonly key: string;
  readonly payloadFingerprint: string;
}

export type IdempotencyResolution =
  | { readonly kind: 'NEW_REQUEST' }
  | { readonly kind: 'PAYLOAD_CONFLICT' }
  | { readonly kind: 'IN_FLIGHT' }
  | { readonly kind: 'REPLAY_ANSWER'; readonly content: RetainedAnswerContent }
  | { readonly kind: 'REPLAY_REFUSED'; readonly reason: string }
  | { readonly kind: 'REPLAY_CONTENT_EXPIRED' }
  | { readonly kind: 'REPLAY_FAILED' };

export const ANSWER_NO_LONGER_AVAILABLE_MESSAGE = 'Answer no longer available.';

/**
 * Resolves what the caller should do with an incoming request, given the
 * existing record for its idempotency key (or `undefined` if the key has
 * never been seen). Performs no side effects and triggers nothing itself:
 * the caller alone decides, from this result, whether to count a
 * question, reserve budget, or invoke inference — this function only
 * ever tells it not to, for every result except `NEW_REQUEST` (see
 * {@link isReplay}).
 *
 * `existing` must be looked up by `incoming.key` alone (never by payload)
 * — this function trusts the caller did that, and compares payloads only
 * to distinguish a genuine replay from a conflicting reuse of the same
 * key, per the approved same-key/different-payload rejection design.
 */
export function resolveIdempotentRequest(
  existing: IdempotentRequestRecord | undefined,
  incoming: IncomingIdempotentRequest,
): IdempotencyResolution {
  if (existing === undefined) {
    return { kind: 'NEW_REQUEST' };
  }

  if (existing.payloadFingerprint !== incoming.payloadFingerprint) {
    return { kind: 'PAYLOAD_CONFLICT' };
  }

  switch (existing.status) {
    case 'ACCEPTED':
    case 'PROCESSING':
      return { kind: 'IN_FLIGHT' };
    case 'FAILED':
      return { kind: 'REPLAY_FAILED' };
    case 'REFUSED':
      return { kind: 'REPLAY_REFUSED', reason: existing.refusalReason ?? '' };
    case 'COMPLETED':
      return existing.content === null
        ? { kind: 'REPLAY_CONTENT_EXPIRED' }
        : { kind: 'REPLAY_ANSWER', content: existing.content };
    default: {
      const exhaustiveCheck: never = existing.status;
      return exhaustiveCheck;
    }
  }
}

/**
 * True for every resolution kind except `NEW_REQUEST` — the caller's
 * single authoritative "is this a replay" check. Whenever this is true,
 * the caller must not count a question, reserve budget, or invoke
 * inference for this call; it must act on the resolution's own kind
 * instead (e.g. returning the retained content, the stable "answer no
 * longer available" response, a conflict rejection, or an in-flight
 * status), never by re-running normal acceptance.
 */
export function isReplay(resolution: IdempotencyResolution): boolean {
  return resolution.kind !== 'NEW_REQUEST';
}

/**
 * Formats a resolution's `REPLAY_CONTENT_EXPIRED` case as the stable,
 * non-content response the retention decision requires. Throws if called
 * for any other resolution kind, since silently returning this message
 * for e.g. `REPLAY_ANSWER` would discard real, still-retained content —
 * a caller must never reach for this helper without checking the kind
 * first.
 */
export function answerNoLongerAvailableMessage(resolution: IdempotencyResolution): string {
  if (resolution.kind !== 'REPLAY_CONTENT_EXPIRED') {
    throw new Error('answerNoLongerAvailableMessage() called for a non-expired resolution');
  }
  return ANSWER_NO_LONGER_AVAILABLE_MESSAGE;
}

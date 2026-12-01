import { randomUUID } from 'node:crypto';

import {
  candidateDigestsForLookup,
  computeIdempotencyKeyDigest,
  computePayloadFingerprint,
  type HmacKeyVersions,
} from './idempotencyDigest';
import {
  resolveIdempotentRequest,
  type IdempotencyResolution,
  type IdempotentRequestRecord,
  type RetainedAnswerContent,
} from './idempotency';
import type { PersistedCitation, PersistedTutoringRequest, SqlClient } from './accountingRepository';

// Stage 3, Task 4, Phases 3-4 (CMS-PO-018-STAGE3-AUTH-001): the atomic
// accept/replay-classify/count/reserve transaction (Phase 3) and the
// reconciliation/provider-failure transactions (Phase 4), implementing
// the revised Gate A transaction design
// (`requirement/CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md`, Decision D,
// approved 2026-11-22) on top of migration 0072's schema and the
// independently-reviewed `idempotency.ts` (Task 1, GO).
//
// `isReplay()`/`resolveIdempotentRequest()` are called, never duplicated.
// The single structural guarantee this file provides — the one Task 1's
// own independent review flagged as depending entirely on a future
// caller's discipline — is that every path through `acceptTutoringRequest`
// which finds an existing record (by direct lookup, OR by losing the
// insert-conflict race) returns BEFORE reaching the daily-counter or
// budget-reservation statements. There is no code path in this file that
// reaches those statements without first having run a successful,
// *newly-inserted* row through this same function body.
// -----------------------------------------------------------------------

/** CMS-PO-017-DEC-003, approved 2026-11-20 (amended §12). Not configurable by any caller of this module. */
export const DAILY_QUESTION_LIMIT = 20;
/** CMS-PO-017-DEC-004, approved 2026-11-20 (amended §12). ₹500, in paise. Not configurable by any caller of this module. */
export const MONTHLY_BUDGET_CEILING_PAISE = 50_000;

/** A pool that can hand out one pinned connection for a transaction — mirrors `packages/core-payments/src/webhookPgStore.ts`'s `SqlPool` exactly, redeclared locally per this repository's own per-package-interface convention (see `accountingRepository.ts`'s own header note). */
export interface SqlPool extends SqlClient {
  connect(): Promise<SqlClient & { release: () => void }>;
}

const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** 'YYYY-MM-DD', the Asia/Kolkata calendar date `date` falls on — the sole, server-side-only timezone authority for the daily reset (CMS-PO-017-DEC-003 §12), never derived from a client-supplied timestamp. */
export function istDateString(date: Date): string {
  return IST_DATE_FORMATTER.format(date);
}

/** 'YYYY-MM', the Asia/Kolkata calendar month `date` falls on — the acceptance-month a request's cost belongs to (Stage 3 Architecture Decision 2), fixed at acceptance and never recomputed from "now" during later reconciliation. */
export function istMonthString(date: Date): string {
  return istDateString(date).slice(0, 7);
}

export interface AcceptTutoringRequestInput {
  readonly userId: string;
  readonly rawIdempotencyKey: string;
  readonly productId: string;
  readonly topicId: string;
  readonly questionText: string;
  readonly estimatedCostPaise: number;
  readonly now: Date;
}

/**
 * The outcome of one `acceptTutoringRequest` call. `ACCEPTED` is the only
 * kind under which a caller may proceed to inference — every other kind
 * is terminal for this call: no further count, reservation, or inference
 * may follow it. This flattens `IdempotencyResolution`'s replay kinds
 * (everything except `NEW_REQUEST`, which `ACCEPTED`/`DAILY_LIMIT_REACHED`/
 * `BUDGET_EXHAUSTED` replace with their own, more specific outcomes) into
 * one exhaustive union a caller can switch over without re-deriving
 * `isReplay()` itself.
 */
export type AcceptanceOutcome =
  | { readonly kind: 'ACCEPTED'; readonly requestId: string }
  | { readonly kind: 'DAILY_LIMIT_REACHED' }
  | { readonly kind: 'BUDGET_EXHAUSTED' }
  | { readonly kind: 'PAYLOAD_CONFLICT' }
  | { readonly kind: 'IN_FLIGHT' }
  | { readonly kind: 'REPLAY_ANSWER'; readonly content: RetainedAnswerContent }
  | { readonly kind: 'REPLAY_REFUSED'; readonly reason: string }
  | { readonly kind: 'REPLAY_CONTENT_EXPIRED' }
  | { readonly kind: 'REPLAY_FAILED' };

const REQUEST_COLUMNS = `id, idempotency_key_digest, key_version, user_id, product_id, topic_id,
       accepted_at, accepted_date_ist, accepted_month_ist, status, payload_fingerprint,
       disposition, answer_text, citations, refusal_reason, estimated_cost_paise,
       actual_cost_paise, reconciled_at, content_redacted_at, created_at, updated_at`;

interface RawTutoringRequestRow {
  id: string;
  idempotency_key_digest: string;
  key_version: number;
  user_id: string;
  product_id: string;
  topic_id: string;
  accepted_at: Date;
  accepted_date_ist: Date | string;
  accepted_month_ist: string;
  status: string;
  payload_fingerprint: string;
  disposition: string | null;
  answer_text: string | null;
  citations: unknown;
  refusal_reason: string | null;
  estimated_cost_paise: number;
  actual_cost_paise: number | null;
  reconciled_at: Date | null;
  content_redacted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function mapRequestRow(row: RawTutoringRequestRow): PersistedTutoringRequest {
  return {
    id: row.id,
    idempotencyKeyDigest: row.idempotency_key_digest,
    keyVersion: Number(row.key_version),
    userId: row.user_id,
    productId: row.product_id,
    topicId: row.topic_id,
    acceptedAt: row.accepted_at,
    acceptedDateIst:
      row.accepted_date_ist instanceof Date
        ? row.accepted_date_ist.toISOString().slice(0, 10)
        : row.accepted_date_ist,
    acceptedMonthIst: row.accepted_month_ist,
    status: row.status as PersistedTutoringRequest['status'],
    payloadFingerprint: row.payload_fingerprint,
    disposition: row.disposition as PersistedTutoringRequest['disposition'],
    answerText: row.answer_text,
    citations: row.citations === null ? null : (row.citations as readonly PersistedCitation[]),
    refusalReason: row.refusal_reason,
    estimatedCostPaise: Number(row.estimated_cost_paise),
    actualCostPaise: row.actual_cost_paise === null ? null : Number(row.actual_cost_paise),
    reconciledAt: row.reconciled_at,
    contentRedactedAt: row.content_redacted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Builds the pure-domain `IdempotentRequestRecord` Task 1's
 * `resolveIdempotentRequest()` expects, from a persisted row. `content`
 * is populated only for a `COMPLETED` row with still-retained answer
 * text (per the approved 30-day narrowing design — a `COMPLETED` row
 * whose `answerText` has been narrowed to `null` correctly maps to
 * `content: null`, which `resolveIdempotentRequest` turns into
 * `REPLAY_CONTENT_EXPIRED`); for every other status, `content` is never
 * read by `resolveIdempotentRequest`, so its value here is immaterial.
 */
function toIdempotentRequestRecord(row: PersistedTutoringRequest): IdempotentRequestRecord {
  const content: RetainedAnswerContent | null =
    row.status === 'COMPLETED' && row.answerText !== null && row.disposition !== 'REFUSE' && row.disposition !== null
      ? { disposition: row.disposition, answer: row.answerText, citations: row.citations ?? [] }
      : null;
  return {
    key: row.idempotencyKeyDigest,
    payloadFingerprint: row.payloadFingerprint,
    status: row.status,
    content,
    refusalReason: row.refusalReason,
  };
}

function resolutionToOutcome(resolution: IdempotencyResolution): AcceptanceOutcome {
  switch (resolution.kind) {
    case 'NEW_REQUEST':
      // Unreachable from this file's own call sites: every call into
      // resolveIdempotentRequest here passes an `existing` record that
      // is, by construction, non-undefined (either found by direct
      // lookup, or re-read after losing the insert-conflict race) — so
      // resolveIdempotentRequest can never return NEW_REQUEST here. Kept
      // as an explicit, fail-closed branch rather than a non-null
      // assertion, consistent with this module's posture everywhere else.
      throw new Error('resolutionToOutcome: unexpected NEW_REQUEST for an existing record');
    case 'PAYLOAD_CONFLICT':
      return { kind: 'PAYLOAD_CONFLICT' };
    case 'IN_FLIGHT':
      return { kind: 'IN_FLIGHT' };
    case 'REPLAY_ANSWER':
      return { kind: 'REPLAY_ANSWER', content: resolution.content };
    case 'REPLAY_REFUSED':
      return { kind: 'REPLAY_REFUSED', reason: resolution.reason };
    case 'REPLAY_CONTENT_EXPIRED':
      return { kind: 'REPLAY_CONTENT_EXPIRED' };
    case 'REPLAY_FAILED':
      return { kind: 'REPLAY_FAILED' };
    default: {
      const exhaustiveCheck: never = resolution;
      return exhaustiveCheck;
    }
  }
}

/**
 * The one PostgreSQL transaction that accepts a new tutoring request, or
 * classifies an incoming call as a replay/conflict/in-flight and returns
 * without ever reaching the daily-counter or budget-reservation
 * statements. See `isReplay()`'s own doc comment (`idempotency.ts`) for
 * why that gating matters; this function is what actually enforces it in
 * a persisted system, by construction of its own control flow rather
 * than by a caller remembering to check a boolean afterward.
 *
 * Exactly one PostgreSQL transaction, one pinned connection throughout
 * (mirrors `webhookPgStore.ts`'s `createWebhookTransactionRunner` shape).
 */
export async function acceptTutoringRequest(
  pool: SqlPool,
  keys: HmacKeyVersions,
  input: AcceptTutoringRequestInput,
): Promise<AcceptanceOutcome> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const incomingFingerprint = computePayloadFingerprint({
      productId: input.productId,
      topicId: input.topicId,
      questionText: input.questionText,
    });

    // Step 1: direct lookup across every configured key-version candidate
    // (current version first, then the one permitted historical version,
    // if any — idempotencyDigest.ts's own rotation-overlap mechanism).
    let existingRow: PersistedTutoringRequest | null = null;
    for (const candidate of candidateDigestsForLookup(input.rawIdempotencyKey, keys)) {
      const { rows } = await client.query(
        `SELECT ${REQUEST_COLUMNS} FROM tutoring_requests WHERE user_id = $1 AND idempotency_key_digest = $2`,
        [input.userId, candidate.digest],
      );
      if (rows[0]) {
        existingRow = mapRequestRow(rows[0] as RawTutoringRequestRow);
        break;
      }
    }

    if (existingRow) {
      const resolution = resolveIdempotentRequest(toIdempotentRequestRecord(existingRow), {
        key: existingRow.idempotencyKeyDigest,
        payloadFingerprint: incomingFingerprint,
      });
      await client.query('ROLLBACK');
      return resolutionToOutcome(resolution);
    }

    // Step 2: no existing row as far as THIS transaction can tell yet.
    // Attempt the insert. A concurrent transaction may win the race
    // between this SELECT and this INSERT -- that is exactly what the
    // ON CONFLICT DO NOTHING + 0-row branch below exists to catch.
    const { digest, keyVersion } = computeIdempotencyKeyDigest(input.rawIdempotencyKey, keys);
    const requestId = randomUUID();
    const acceptedDateIst = istDateString(input.now);
    const acceptedMonthIst = istMonthString(input.now);

    const insertResult = await client.query(
      `INSERT INTO tutoring_requests
         (id, idempotency_key_digest, key_version, user_id, product_id, topic_id,
          accepted_at, accepted_date_ist, accepted_month_ist, status, payload_fingerprint,
          estimated_cost_paise)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'ACCEPTED', $10, $11)
       ON CONFLICT (user_id, idempotency_key_digest) DO NOTHING
       RETURNING id`,
      [
        requestId,
        digest,
        keyVersion,
        input.userId,
        input.productId,
        input.topicId,
        input.now,
        acceptedDateIst,
        acceptedMonthIst,
        incomingFingerprint,
        input.estimatedCostPaise,
      ],
    );

    if (insertResult.rowCount === 0) {
      // Lost the race (GATE-A-REV-1): a concurrent transaction committed
      // its own row for this exact (user_id, idempotency_key_digest)
      // between our SELECT above and this INSERT. Re-read the row that
      // must now exist and re-classify against IT -- never act on the
      // pre-insert "nothing existed" assumption, and never retry the
      // insert (that would just loop on the same conflict).
      const { rows } = await client.query(
        `SELECT ${REQUEST_COLUMNS} FROM tutoring_requests WHERE user_id = $1 AND idempotency_key_digest = $2`,
        [input.userId, digest],
      );
      await client.query('ROLLBACK');
      if (!rows[0]) {
        // Unreachable under normal operation: a 0-row ON CONFLICT DO
        // NOTHING is only possible when a conflicting row exists. Fail
        // closed rather than silently falling through to "treat as new."
        throw new Error('acceptTutoringRequest: insert conflicted but no row was found on re-read');
      }
      const winningRow = mapRequestRow(rows[0] as RawTutoringRequestRow);
      const resolution = resolveIdempotentRequest(toIdempotentRequestRecord(winningRow), {
        key: winningRow.idempotencyKeyDigest,
        payloadFingerprint: incomingFingerprint,
      });
      return resolutionToOutcome(resolution);
    }

    // Step 3: daily usage cap (CMS-PO-017-DEC-003), as one conditional
    // upsert -- the check and the write are the same statement, so there
    // is no window between "read the count" and "write the increment"
    // for a concurrent request to land in.
    const counterResult = await client.query(
      `INSERT INTO daily_question_counts (user_id, date_ist, accepted_count)
       VALUES ($1, $2, 1)
       ON CONFLICT (user_id, date_ist) DO UPDATE
         SET accepted_count = daily_question_counts.accepted_count + 1,
             updated_at = CURRENT_TIMESTAMP
         WHERE daily_question_counts.accepted_count < $3
       RETURNING accepted_count`,
      [input.userId, acceptedDateIst, DAILY_QUESTION_LIMIT],
    );
    if (counterResult.rowCount === 0) {
      // Cap already reached -- roll back everything, including the
      // tutoring_requests insert above: a rejected request must not
      // survive as an ACCEPTED row (CMS-PO-017-DEC-003's own "a request
      // rejected before/at acceptance must not consume a question").
      await client.query('ROLLBACK');
      return { kind: 'DAILY_LIMIT_REACHED' };
    }

    // Step 4: monthly budget ceiling (CMS-PO-017-DEC-004), same
    // check-is-the-write pattern. The ledger row for this month may not
    // exist yet; ensure it does (harmless if a concurrent request's own
    // ensure-step already created it -- see GATE-A-REV-3's fix) before
    // the conditional reservation.
    await client.query(
      `INSERT INTO monthly_budget_ledger (month_ist, ceiling_paise)
       VALUES ($1, $2)
       ON CONFLICT (month_ist) DO NOTHING`,
      [acceptedMonthIst, MONTHLY_BUDGET_CEILING_PAISE],
    );
    const reservationResult = await client.query(
      `UPDATE monthly_budget_ledger
          SET reserved_paise = reserved_paise + $1,
              updated_at = CURRENT_TIMESTAMP
        WHERE month_ist = $2 AND (reserved_paise + $1) <= ceiling_paise
        RETURNING reserved_paise`,
      [input.estimatedCostPaise, acceptedMonthIst],
    );
    if (reservationResult.rowCount === 0) {
      // Budget exhausted -- roll back the request acceptance and the
      // daily-count increment too (ED-4's "a request cannot be accepted
      // without a successful reservation").
      await client.query('ROLLBACK');
      return { kind: 'BUDGET_EXHAUSTED' };
    }

    await client.query('COMMIT');
    return { kind: 'ACCEPTED', requestId };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export type ReconciliationRequestOutcome =
  | { readonly disposition: 'ANSWER' | 'PARTIAL_ANSWER'; readonly answer: string; readonly citations: readonly PersistedCitation[] }
  | { readonly disposition: 'REFUSE'; readonly reason: string };

export interface ReconcileTutoringRequestInput {
  readonly requestId: string;
  readonly actualCostPaise: number;
  /**
   * The pipeline's own outcome for this request. A `REFUSE` is persisted
   * as `status='REFUSED'` with `refusal_reason` set — a DIFFERENT
   * terminal status from `COMPLETED`, per `idempotency.ts`'s own status
   * enum (`ACCEPTED | PROCESSING | COMPLETED | REFUSED | FAILED`) and
   * its `resolveIdempotentRequest()` switch, which maps `REFUSED` to
   * `REPLAY_REFUSED` and `COMPLETED` (with null content) to
   * `REPLAY_CONTENT_EXPIRED` — collapsing a REFUSE into `COMPLETED`
   * with no answer would make a replay of it indistinguishable from an
   * answer whose content had expired, which is wrong: a refusal was
   * never "available" content to begin with.
   */
  readonly outcome: ReconciliationRequestOutcome;
}

export type ReconciliationOutcome = { readonly kind: 'RECONCILED' } | { readonly kind: 'ALREADY_RECONCILED' };

/**
 * Moves a request from `PROCESSING` to its terminal status (`COMPLETED`
 * for an answer, `REFUSED` for a refusal — see {@link ReconcileTutoringRequestInput}),
 * records its actual cost, and adjusts the ACCEPTANCE month's ledger row
 * (never "the current month" -- `accepted_month_ist` is read back from
 * the request row itself, which is what makes acceptance-month
 * accounting, Stage 3 Architecture Decision 2, hold even when
 * reconciliation happens in a later calendar month). Idempotent: a
 * duplicate reconciliation attempt (e.g. two workers, or a retried
 * provider callback) finds 0 rows on the fenced UPDATE and is a safe
 * no-op, never double-adjusting the ledger.
 *
 * Assumes the caller (Phase 5's route/pipeline integration) has already
 * transitioned the row to `PROCESSING` via {@link markTutoringRequestProcessing}
 * before invoking a provider.
 */
export async function reconcileTutoringRequest(
  pool: SqlPool,
  input: ReconcileTutoringRequestInput,
): Promise<ReconciliationOutcome> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const isRefusal = input.outcome.disposition === 'REFUSE';
    const updateResult = await client.query(
      `UPDATE tutoring_requests
          SET status = $1,
              disposition = $2,
              answer_text = $3,
              citations = $4,
              refusal_reason = $5,
              actual_cost_paise = $6,
              reconciled_at = CURRENT_TIMESTAMP,
              updated_at = CURRENT_TIMESTAMP
        WHERE id = $7 AND status = 'PROCESSING' AND reconciled_at IS NULL
        RETURNING estimated_cost_paise, accepted_month_ist`,
      [
        isRefusal ? 'REFUSED' : 'COMPLETED',
        input.outcome.disposition,
        isRefusal ? null : input.outcome.answer,
        isRefusal ? null : JSON.stringify(input.outcome.citations),
        isRefusal ? input.outcome.reason : null,
        input.actualCostPaise,
        input.requestId,
      ],
    );

    if (updateResult.rowCount === 0) {
      // Already reconciled (duplicate callback, or a second worker won
      // this exact race) -- idempotent no-op, never a second ledger
      // adjustment.
      await client.query('ROLLBACK');
      return { kind: 'ALREADY_RECONCILED' };
    }

    const row = updateResult.rows[0] as { estimated_cost_paise: number; accepted_month_ist: string };
    await client.query(
      `UPDATE monthly_budget_ledger
          SET reserved_paise = reserved_paise - $1,
              reconciled_paise = reconciled_paise + $2,
              updated_at = CURRENT_TIMESTAMP
        WHERE month_ist = $3`,
      [Number(row.estimated_cost_paise), input.actualCostPaise, row.accepted_month_ist],
    );

    await client.query('COMMIT');
    return { kind: 'RECONCILED' };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export interface RecoverStaleProcessingRequestsInput {
  readonly now: Date;
  /**
   * How long a row may sit in `PROCESSING` before it is considered
   * abandoned (e.g. the worker that accepted it crashed before
   * reconciling). An engineering default, not a governed PO figure —
   * no real latency data exists yet for how long an actual provider
   * round-trip takes (Gate A's own open items), so callers must supply
   * this explicitly rather than this module hard-coding a guess.
   */
  readonly staleAfterMs: number;
}

export interface RecoverStaleProcessingRequestsResult {
  readonly recoveredRequestIds: readonly string[];
}

/**
 * Finds `PROCESSING` rows whose `updated_at` is older than
 * `staleAfterMs` and marks each `FAILED`, reusing
 * {@link markTutoringRequestFailed}'s own fenced update rather than
 * duplicating it — so the "never release the reservation" invariant
 * holds here exactly as it does for an explicit provider-failure call.
 * This is the recovery TRANSACTION only: wiring it into a recurring
 * worker/poll-loop (mirroring `apps/worker/src/reconciliation/pollLoop.ts`'s
 * existing shape) is operational wiring left to a later task, not built
 * here.
 */
export async function recoverStaleProcessingRequests(
  pool: SqlPool,
  input: RecoverStaleProcessingRequestsInput,
): Promise<RecoverStaleProcessingRequestsResult> {
  const cutoff = new Date(input.now.getTime() - input.staleAfterMs);
  const { rows } = await pool.query(
    `SELECT id FROM tutoring_requests WHERE status = 'PROCESSING' AND updated_at < $1`,
    [cutoff],
  );
  const recoveredRequestIds: string[] = [];
  for (const row of rows as ReadonlyArray<{ id: string }>) {
    const outcome = await markTutoringRequestFailed(pool, row.id);
    if (outcome.kind === 'MARKED_FAILED') recoveredRequestIds.push(row.id);
  }
  return { recoveredRequestIds };
}

export type MarkProcessingOutcome = { readonly kind: 'MARKED_PROCESSING' } | { readonly kind: 'NOT_ACCEPTED' };

/**
 * Transitions a freshly-`ACCEPTED` request to `PROCESSING`, immediately
 * before the caller actually invokes a provider/pipeline for it. Fenced
 * on `status = 'ACCEPTED'`: calling this twice for the same request, or
 * for one already `PROCESSING`/terminal, is a safe no-op rather than a
 * second transition. {@link reconcileTutoringRequest} and
 * {@link markTutoringRequestFailed} both require `PROCESSING` as their
 * own fence, so skipping this call means neither of them can ever match
 * — by design, not by accident: a request that never actually started
 * processing should never be reconciled or marked failed as if it had.
 */
export async function markTutoringRequestProcessing(pool: SqlPool, requestId: string): Promise<MarkProcessingOutcome> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE tutoring_requests SET status = 'PROCESSING', updated_at = CURRENT_TIMESTAMP
        WHERE id = $1 AND status = 'ACCEPTED'`,
      [requestId],
    );
    await client.query('COMMIT');
    return { kind: (result.rowCount ?? 0) > 0 ? 'MARKED_PROCESSING' : 'NOT_ACCEPTED' };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export type MarkRequestFailedOutcome = { readonly kind: 'MARKED_FAILED' } | { readonly kind: 'NOT_IN_PROCESSING' };

/**
 * Marks a request `FAILED` after a provider failure. Deliberately never
 * releases or adjusts the budget reservation made at acceptance: "an
 * uncertain reservation cannot be silently released" (ED-4's own
 * invariant, already established) -- the reservation remains an open
 * liability until a deliberate, separately-authorized reconciliation or
 * write-off process resolves it. This is intentional, not a missing
 * feature.
 */
export async function markTutoringRequestFailed(
  pool: SqlPool,
  requestId: string,
): Promise<MarkRequestFailedOutcome> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE tutoring_requests SET status = 'FAILED', updated_at = CURRENT_TIMESTAMP
        WHERE id = $1 AND status = 'PROCESSING'`,
      [requestId],
    );
    await client.query('COMMIT');
    return { kind: (result.rowCount ?? 0) > 0 ? 'MARKED_FAILED' : 'NOT_IN_PROCESSING' };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

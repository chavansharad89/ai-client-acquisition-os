// Answer-content retention and redaction for tutoring_requests.
// -----------------------------------------------------------------------
// Stage 3, WS-1 (CMS-PO-018-STAGE3-AUTH-001 §2 item 5/6; policy:
// `requirement/CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`;
// storage design: `requirement/CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md`).
//
// WHAT THIS NARROWS. `tutoring_requests.answer_text` and `.citations` are
// the only columns this job ever clears, per migration 0072's own header
// comment and `accountingRepository.ts`'s `PersistedTutoringRequest` doc
// comment ("the ONLY part of this row ever narrowed"). Every other
// column -- identity, idempotency digest, user, product/topic, timing,
// status, cost, reconciliation -- is the permanent audit/idempotency/
// financial record and this job must never touch it.
//
// WHY THIS IS NOT `webhookRetention.ts` WITH A DIFFERENT TABLE NAME.
// Webhook retention narrows a JSONB blob to an allowlisted subset --
// there is always a "safe part" left behind. Answer retention has no
// such concept: the approved policy is that zero answer content survives
// past 30 days, so this job nulls the columns outright rather than
// rebuilding them from an allowlist. Webhook rows also have no concurrent
// writer once inserted; `tutoring_requests` rows are actively written by
// `reconcileTutoringRequest`/`markTutoringRequestFailed` while a request
// is in flight, so the store implementation (`answerRetentionPgStore.ts`)
// must only ever touch rows already in a terminal `COMPLETED` state with
// content still present -- never `ACCEPTED`/`PROCESSING` (in flight) or
// `FAILED`/`REFUSED` (never had content, or already nulled by
// `reconcileTutoringRequest`'s own refusal path).
//
// CUTOFF BASIS. The governing PO decision says content is retained "for
// up to 30 days after creation" without pinning whether that is
// `accepted_at` or `reconciled_at`. This job uses `accepted_at` --
// flagged as an engineering recommendation, not a Product-Owner-settled
// question, in `requirement/CMS_PO_018_STAGE3_WS1_RETENTION_IMPLEMENTATION_PLAN.md`
// §4. `accepted_at` is never null for a `COMPLETED` row.
//
// CORRECTION (independent security review, 2026-11-23): an earlier
// version of this comment claimed `tutoring_requests_user_date_idx`
// already supports this cutoff. It does not -- that index is on
// `(user_id, accepted_date_ist)`, and this query has no `user_id`
// predicate and filters/sorts on `accepted_at`, not the IST date string.
// Every batch is currently a sequential scan plus sort. This has no
// correctness impact (the guard is still exact), but a dedicated partial
// index (e.g. `(accepted_at) WHERE status='COMPLETED' AND answer_text IS
// NOT NULL`) would need its own separately-approved migration if volume
// ever makes the scan cost matter -- not proposed here without that
// approval.
//
// NOT CONFIGURABLE. Unlike `webhookRetention.ts`'s `DEFAULT_RETENTION_DAYS`
// (a tunable default with documented bounds), 30 days here IS the
// approved figure, not a convenient default -- so there is no
// `retentionDays` option to override it.
// -----------------------------------------------------------------------

/** Fixed by the governing retention decision. Not configurable by any caller of this module. */
export const RETENTION_DAYS = 30;

export interface AnswerRedactionStore {
  /**
   * Redacts at most `limit` rows accepted at or before `cutoff` that are
   * `COMPLETED` with answer content still present and not yet redacted,
   * and reports how many it changed.
   *
   * Bounded on purpose, same rationale as `webhookRetention.ts`'s
   * `RedactionStore`: an unbounded UPDATE on a table nobody has pruned in
   * a month is a long lock on the path every request acceptance takes.
   */
  redactBatch(cutoff: Date, limit: number, now: Date): Promise<number>;
}

export interface AnswerRetentionRunOptions {
  /** Rows per statement. */
  batchSize?: number;
  /** Ceiling on statements, so one run cannot loop forever. */
  maxBatches?: number;
  signal?: AbortSignal;
}

export interface AnswerRetentionRunResult {
  redacted: number;
  batches: number;
  cutoff: Date;
  /** True when the ceiling (or an abort) stopped the run with rows still due. */
  incomplete: boolean;
}

export const DEFAULT_BATCH_SIZE = 500;
export const DEFAULT_MAX_BATCHES = 200;

/** The instant at or before which an answer is due for redaction. */
export function retentionCutoff(now: Date): Date {
  return new Date(now.getTime() - RETENTION_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Runs redaction until nothing is due, the ceiling is reached, or the
 * caller aborts. Same bounded batch-loop shape as
 * `webhookRetention.ts`'s `redactExpiredPayloads` -- safe to run at any
 * cadence and safe to run twice, since the store's own `WHERE` clause
 * (`content_redacted_at IS NULL`) makes a second pass over the same rows
 * select none of them.
 */
export async function redactExpiredAnswers(
  store: AnswerRedactionStore,
  now: Date = new Date(),
  options: AnswerRetentionRunOptions = {},
): Promise<AnswerRetentionRunResult> {
  const cutoff = retentionCutoff(now);
  const batchSize = Math.max(1, Math.trunc(options.batchSize ?? DEFAULT_BATCH_SIZE));
  const maxBatches = Math.max(1, Math.trunc(options.maxBatches ?? DEFAULT_MAX_BATCHES));

  let redacted = 0;
  let batches = 0;

  while (batches < maxBatches) {
    if (options.signal?.aborted) break;
    const changed = await store.redactBatch(cutoff, batchSize, now);
    batches += 1;
    redacted += changed;
    // A short batch means the backlog is drained. Asking again would
    // cost a statement to learn the same thing.
    if (changed < batchSize) {
      return { redacted, batches, cutoff, incomplete: false };
    }
  }

  return { redacted, batches, cutoff, incomplete: true };
}

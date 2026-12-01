# CMS-PO-018 Stage 3, WS-1 — Retention/Redaction Implementation Plan

**Document type:** Engineering implementation plan (planning only — no code, migration, or test was written to produce this document; nothing in `packages/` was modified).
**Authorization basis:** `CMS-PO-018-STAGE3-AUTH-001` §2 item 5 ("Retention and idempotency") and item 6 ("Testing and operational recovery"), subject to Gate B (real-PostgreSQL concurrency/retention evidence) and Gate D (independent security review before learner-facing exposure). Gate A (storage technology) is already resolved — `CMS-PO-018-STAGE3-GATE-A-001` Decisions A–D.
**Governing policy:** `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`.
**Status:** Plan only. Not yet authorized to execute in this run per the governing programme prompt's Section 11; execution requires an explicit go-ahead in a follow-up turn.

---

## 1. What already exists (verified directly against source)

| Component | File | State |
|---|---|---|
| Expiry column | `packages/db/prisma/migrations/0072_tutoring_accounting/migration.sql` | `content_redacted_at TIMESTAMP(3)` nullable column exists on `tutoring_requests`, unused by any code today |
| Answer/citation columns | same | `answer_text TEXT`, `citations JSONB`, both nullable — these are "the ONLY part of this row ever narrowed," per the migration's own header comment |
| Replay classification | `packages/core-tutoring/src/idempotency.ts` | `resolveIdempotentRequest()` already maps a `COMPLETED` row with `content === null` to `REPLAY_CONTENT_EXPIRED`; `answerNoLongerAvailableMessage()` returns the stable `"Answer no longer available."` text. Unit-tested (`idempotency.test.ts`). |
| Route wiring | `apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts:296` | `case 'REPLAY_CONTENT_EXPIRED':` already handled |
| Precedent pattern | `packages/core-payments/src/webhookRetention.ts` | A working, tested allowlist-redaction job with a `RedactionStore` interface, a bounded batch-loop runner (`redactExpiredPayloads`), and a parallel SQL function for non-application callers |

**What does not exist:** any code that performs the actual narrowing (setting `answer_text = NULL, citations = NULL, content_redacted_at = NOW()`). Confirmed by grep across `packages/core-tutoring` — zero matches for any retention/redaction job logic.

This means the plan below is scoped narrowly: **write the job, its store implementation, and its tests.** No new column, no new table, no change to the replay-classification logic (already correct).

---

## 2. Why `webhookRetention.ts` is a precedent, not a template

| Dimension | Webhook retention | Tutoring answer retention |
|---|---|---|
| Narrowing shape | Allowlist rebuild of a JSONB blob (keep a safe subset) | Full nulling of two columns (zero content survives — no "safe subset" concept applies) |
| Concurrent writers after terminal state | None — nothing updates a `webhook_events` row after insert except redaction | `tutoring_requests` rows are actively written by `reconcileTutoringRequest` and `markTutoringRequestFailed` while `status` is non-terminal; the job must never race an in-flight transition |
| Cutoff column | `received_at` (unambiguous — set once, at insert) | **Ambiguous in the governing decision.** "After creation" could mean `accepted_at` (set at acceptance) or `reconciled_at` (set when the answer was actually produced). See §4. |
| SQL-function twin | Yes (migration 0011, asserted equal to the TS version in an integration test) | Not required by the governing decision for tutoring; optional, flagged as an open consistency question, not proposed here |

The job's *shape* (bounded batch loop, `AbortSignal`, idempotent re-run, a narrow `RedactionStore`-style interface) should mirror `webhookRetention.ts` for consistency with this repository's existing convention. The job's *logic* cannot be copied — it nulls columns under a concurrency-sensitive guard, not an allowlist rebuild.

---

## 3. Proposed scope (new files only — nothing existing is modified except as noted)

1. **`packages/core-tutoring/src/answerRetention.ts`** (new) — pure domain logic, modeled on `webhookRetention.ts`'s shape:
   - `AnswerRedactionStore` interface: `redactBatch(cutoff: Date, limit: number, now: Date): Promise<number>`.
   - `redactExpiredAnswers(store, now, options)`: same bounded batch-loop shape as `redactExpiredPayloads`.
   - `DEFAULT_RETENTION_DAYS = 30` (fixed by the governing PO decision — not configurable the way webhook retention's 180-day default is, since 30 days is itself the approved figure, not a tunable default with bounds).
2. **`packages/core-payments/src/webhookPgStore.ts`-equivalent for tutoring** (new, exact name TBD at implementation time, e.g. `tutoringAnswerRetentionPgStore.ts` in `packages/core-tutoring/src`) — the `AnswerRedactionStore` implementation. Its `redactBatch` SQL must:
   - `UPDATE tutoring_requests SET answer_text = NULL, citations = NULL, content_redacted_at = $now WHERE status = 'COMPLETED' AND content_redacted_at IS NULL AND answer_text IS NOT NULL AND <cutoff column> <= $cutoff LIMIT $limit` (exact Postgres batching idiom to be finalized against this repo's existing batched-UPDATE patterns — `webhookPgStore.ts` should be read in full at implementation time for its exact idiom).
   - Guard explicitly on `status = 'COMPLETED'` — never touch `ACCEPTED`/`PROCESSING` (in flight) or `FAILED` (never had content) rows. `REFUSED` rows already have `answer_text`/`citations` nulled by `reconcileTutoringRequest`, so they will simply not match `answer_text IS NOT NULL` and need no special case.
   - Be naturally idempotent (second pass matches nothing, same as webhook retention) and safe under concurrent execution (two retention runs racing each other each `UPDATE` a disjoint, shrinking set of rows matching the same `WHERE`; no lost-update risk since neither run reads-then-writes a value derived from the row).
3. **Integration tests** (new, real Postgres — per the governing programme prompt's Section 3 testing requirements and Gate B's explicit requirement for retention-and-deletion evidence against real PostgreSQL, not mocks):
   - Answer younger than 30 days — untouched.
   - Answer exactly at the boundary (cutoff column = cutoff instant) — decide inclusive/exclusive explicitly (recommend `<=`, i.e. redact on or after the 30-day mark, since the decision says "retained for **no longer than** 30 days").
   - Answer older than 30 days — redacted.
   - Repeated execution — second run redacts 0 additional rows.
   - Concurrent execution — two simultaneous runs, no corruption, total redacted rows = exactly the eligible set, no double-counting.
   - Partial failure / abort mid-batch — a batch that errors or is aborted leaves already-committed batches redacted and the rest untouched (not half-updated single rows, since each batch is one statement).
   - Replay after expiry — a redacted row, replayed through `acceptTutoringRequest`, produces `REPLAY_CONTENT_EXPIRED` (already covered by existing unit tests at the domain-logic level; this adds an end-to-end real-Postgres check that the actual row state after the job runs produces that outcome).
   - Idempotency after expiry — a replay of a redacted row does not increment `daily_question_counts` or `monthly_budget_ledger.reserved_paise` (verify no budget/usage side effect fires on the replay path post-redaction).
   - Audit metadata preserved — every other column (`id`, `idempotency_key_digest`, `user_id`, `accepted_at`, `status`, `estimated_cost_paise`, `actual_cost_paise`, `reconciled_at`) is byte-for-byte unchanged by redaction except `answer_text`, `citations`, `content_redacted_at`, `updated_at`.
   - Financial record preservation — `monthly_budget_ledger` and `actual_cost_paise`/`reconciled_at` are untouched by redaction (redaction only ever touches `tutoring_requests` content columns).
   - Active/in-flight safety — a row in `ACCEPTED` or `PROCESSING` status older than 30 days (a stuck/abandoned request) is never touched by the retention job, even though it is past the cutoff, because it never reached `COMPLETED`.

No unit test for `answerRetention.ts`'s pure loop logic is strictly new work — `redactExpiredPayloads`'s own test suite already proves that shape works; the new unit tests only need to cover the 30-day-fixed-default difference and the `AnswerRedactionStore` interface shape.

---

## 4. Open question (not blocking, but should be settled before or during implementation)

**Cutoff column: `accepted_at` or `reconciled_at`?** The governing PO decision (`CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`) says answer content is "retained for up to 30 days after creation." Two readings:
- **`accepted_at`** — the clock starts when the request was accepted, regardless of how long generation/reconciliation took. Simpler, and never null for a `COMPLETED` row.
- **`reconciled_at`** — the clock starts when the answer was actually produced, since that's when there was content to retain in the first place. More defensible as "30 days of the content actually existing," but `reconciled_at` is nullable (null for `FAILED`/in-flight rows) and has no index today.

**Recommendation to flag to the Product Owner, not to decide unilaterally:** `accepted_at`, because (a) it's never null for a `COMPLETED` row, and (b) the gap between acceptance and reconciliation is operationally small (seconds to low minutes), making the practical difference between the two readings negligible. This is an engineering recommendation only — it does not become authoritative without Product Owner sign-off, consistent with CLAUDE.md §4 (existing decisions are respected; this fills a genuine gap the decision left open, it does not reinterpret anything the decision already fixed).

**Correction (independent security review, 2026-11-23):** an earlier version of this recommendation claimed `accepted_at` "already has a supporting index." Verified false — `tutoring_requests_user_date_idx` is on `(user_id, accepted_date_ist)`; the retention query has no `user_id` predicate and filters/sorts on `accepted_at` directly, so this index does not serve it, and the job currently runs a sequential scan plus sort per batch. This has no correctness impact (the guard is still exact) and is not itself a reason to prefer `reconciled_at` instead — a `reconciled_at`-based cutoff would need a new index just as much. If retention-job query cost ever matters at scale, a dedicated partial index (e.g. `(accepted_at) WHERE status='COMPLETED' AND answer_text IS NOT NULL`) would need its own separately-approved migration.

---

## 5. Gate status this plan must still satisfy before Stage 3 can be called complete

- **Gate B** (real-PostgreSQL concurrency verification, retention-and-deletion interactions specifically) — satisfied by §3's integration tests, once written and run.
- **Gate D** (independent security review) — required before any *learner-facing* exposure, not before internal engineering per AUTH-001's own text ("Independent security review is required before any learner-facing exposure"). However, per this project's CLAUDE.md §3.4, a retention/redaction job is a **security-sensitive change** (it touches "personal data and contact identifiers" and "data integrity" risk areas) regardless of its small size, and therefore requires independent review before this workstream can be marked COMPLETE — not merely before learner exposure. This plan flags that review as required; it has not been requested or run.
- **CLAUDE.md §4.2 authorization boundary:** implementation authorization for this specific workstream is already established (§1 above). What is *not* separately authorized by anything found this run is: committing the result, or treating "Stage 3 WS-1 complete" as authorization for WS-5/WS-6 — both remain gated exactly as the tracker states.

---

## 6. Gaps relative to the 12 retention requirements in the governing programme prompt

1. No narrowing code exists — this plan's entire purpose.
2. Cutoff basis ambiguous (§4 above) — flagged, not resolved.
3. No batching/ceiling pattern yet for tutoring specifically (to be built, modeled on §3).
4. No SQL-function twin — optional, not required by the PO decision for tutoring; not proposed unless asked.
5. No job-failure/observability wiring precedent located anywhere in the codebase for either retention job — this plan proposes the job return a structured result (`{ redacted, batches, cutoff, incomplete }`, mirroring `RedactionRunResult`) that a caller logs; no alerting mechanism exists to wire into, and none is proposed without a separate decision on where operational alerts for this project are expected to land.
6. No existing concurrency guard for "retention job racing an in-flight reconciliation" — addressed by the `status = 'COMPLETED'` guard in §3.2.
7. Scheduling/invocation: no cron/worker runner was found wired up for `webhookRetention.ts` either (per investigation, only a comment in `acceptanceTransaction.ts` pointing at `apps/worker/src/reconciliation/pollLoop.ts` as a shape to mirror). **This plan does not propose wiring either job into a scheduler** — that is a separate, currently-unauthorized "operational deployment" concern (standing up or modifying a worker/cron process is infrastructure, arguably within AUTH-001's authorized "testing and operational recovery" scope for *testing* the job, but actually scheduling it in any running environment should be confirmed explicitly before doing it, since AUTH-001 §6 states "No commit, push or deployment is implied by this authorization.").

---

## 7. What this plan is not

This plan does not write code, run migrations, or execute tests. It does not resolve the `accepted_at`/`reconciled_at` question. It does not propose scheduling the job anywhere. It does not claim Gate B or Gate D are satisfied. All of those require either an explicit go-ahead to proceed to implementation, or a Product Owner answer to the one open question in §4.

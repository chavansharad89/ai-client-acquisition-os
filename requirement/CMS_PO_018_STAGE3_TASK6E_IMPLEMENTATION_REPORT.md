# CMS-PO-018 — Task 6E Implementation Report: Internal Retrieval Integration

## Implementation and Verification Record

**Authorizing decision ID:** `CMS-PO-018-STAGE3-TASK6E-AUTH-001`.
**Architecture decision ID:** `CMS-PO-018-STAGE3-TASK6E-INTEGRATION-001`.
**Status:** INTERNAL IMPLEMENTATION COMPLETE (2026-11-23). **This report does NOT authorize, imply authorization for, or constitute approval of learner-facing exposure, external inference, provider integration, production deployment, or rollout.** A separate, explicit Product Owner decision is required before any subsequent stage, per the authorization's own §9 stop condition.
**Scope:** Phases 6E-1 through 6E-5, exactly as bounded by `CMS-PO-018-STAGE3-TASK6E-AUTH-001` §4.1.

---

## 1. Authorizing Decision IDs

- `CMS-PO-018-STAGE3-TASK6E-AUTH-001` (the controlling implementation authorization).
- `CMS-PO-018-STAGE3-TASK6E-INTEGRATION-001` (the architecture decision selecting the asynchronous retrieval adapter approach).
- Both recorded in `requirement/CMS_PO_018_STAGE3_TASK6E_INTEGRATION_DECISIONS.md`.

---

## 2. Initial Branch, HEAD and Working-Tree Baseline

- **Branch:** `feature/client-intent-discovery-complete`.
- **HEAD at start:** `3750d8e6c2d534a43fb848ffce62aebe9f517481` (`3750d8e`) — unchanged throughout this task; no commit was made at any point.
- **Baseline working-tree scope:** 20 lines (confirmed at preflight), consisting of the pre-existing Learning Progress work-in-progress, agent-memory tooling state, the PDF-parser experiment, the separate CMS-PO-017 research line, and the two Task 6E governance records (investigation + decisions) already present from the prior turns in this session. Confirmed present and matching before any implementation began.

---

## 3. Implementation Summary by Phase

- **Phase 6E-1 — Asynchronous retrieval adapter.** Built `PostgresDocumentRetriever` (`packages/core-tutoring/src/postgresDocumentRetriever.ts`), a pure translation layer from Task 6C-B's `retrieveRelevantChunks()` to the `DocumentChunk[]` shape `askAboutTopic` requires. Widened `DocumentRetriever.retrieve()`'s return type to allow async (`retrieval.ts`); `pipeline.ts`'s one call site now `await`s it. Fails closed on a thrown retrieval error (propagates unchanged) and on structurally invalid chunk metadata (`InvalidRetrievedChunkError`); maps `EMPTY_QUERY`/`QUERY_TOO_LONG` to an empty, non-error result. Never falls back to a stale or empty corpus. 8 new unit tests.
- **Phase 6E-2 — Ask-route integration.** `apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts` now constructs a `PostgresDocumentRetriever` per request (it needs that request's own `pool`/CMS deps) instead of the permanently-empty `LexicalDocumentRetriever`/`CORPUS` wiring. `PIPELINE_DEPS`'s `retriever` field moved out of the module-level singleton; everything else in the route (auth, rate limiting, idempotency, accounting, response shape) is unchanged. A `__setRetrieveRelevantChunksFnForTests` seam, mirroring the file's own `__resetHmacKeysForTests` precedent, lets route tests inject a test-double retrieval function rather than attempting real SQL against this file's hand-rolled in-memory fake pool. 2 new route tests, 1 corrected-premise regression test.
- **Phase 6E-3 — Real-PostgreSQL concurrency and accounting validation.** New integration suite `tests/integration/tutoring-ask-integration.integration.test.ts` (10 tests, real Postgres) covering the 12-item authorization checklist — items 1-3/7-8 reused existing `tutoring-accounting.integration.test.ts` coverage (unaffected by Task 6E, not duplicated); items 4-6, 9-12 are new, including a genuine finding (§12 below).
- **Phase 6E-4 — Regression and security preparation.** Ran and independently re-confirmed all relevant regression suites; verified every listed security property directly against current source; closed two real gaps found in the process (a multi-document partial-archive test in `scope.test.ts`; extending Phase 8's prompt-injection static-check file list to cover `postgresDocumentRetriever.ts`).
- **Phase 6E-5 — Independent security review.** A separate reviewer fork adversarially re-traced the full deliverable. Verdict: **GO**, no Critical/Important findings, two Informational items disclosed as non-blocking (§12 below).

---

## 4. Exact Files Created and Modified

**Created:**
- `packages/core-tutoring/src/postgresDocumentRetriever.ts`
- `packages/core-tutoring/src/postgresDocumentRetriever.test.ts`
- `tests/integration/tutoring-ask-integration.integration.test.ts`

**Modified:**
- `packages/core-tutoring/src/retrieval.ts` (interface widening only)
- `packages/core-tutoring/src/pipeline.ts` (one `await` added)
- `packages/core-tutoring/src/index.ts` (new exports)
- `packages/core-tutoring/src/scope.test.ts` (+1 test, Phase 6E-4)
- `packages/core-tutoring/src/promptInjection.test.ts` (+1 file to the static-check list, Phase 6E-4)
- `apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts` (retriever/corpus wiring)
- `apps/web/app/api/learn/[productId]/[topicId]/ask/route.test.ts` (+2 tests, 1 corrected-premise test)

No migration, schema, authentication, entitlement, payment, or unrelated-CMS file was touched.

---

## 5. Retrieval Adapter Design and Type Mapping

`PostgresDocumentRetriever implements DocumentRetriever`. Constructor takes `(deps: RetrieveRelevantChunksDeps, pool: SqlClient, retrieveFn = retrieveRelevantChunks)` — the injectable third parameter is the test seam. `retrieve(scope, question, _corpus)` calls `retrieveFn(deps, pool, scope, question)` and maps each `RetrievedChunk` to `DocumentChunk`:

| `RetrievedChunk` field | → | `DocumentChunk` field | Mapping |
|---|---|---|---|
| `contentItemId` | → | `documentId` | renamed, same value |
| `sourceVersion: Date` | → | `sourceVersion: string` | `.toISOString()` — matches every other `DocumentChunk.sourceVersion` producer in this codebase |
| `chunkIndex` | → | `chunkIndex` | unchanged |
| `headingPath` | → | `headingPath` | unchanged |
| `text` | → | `text` | unchanged |

Validation before mapping: empty/missing `documentId`, non-Date or `NaN` `sourceVersion`, or non-integer/negative `chunkIndex` throws `InvalidRetrievedChunkError` for the whole batch (fail loud, not a silent per-chunk filter). `EMPTY_QUERY`/`QUERY_TOO_LONG` outcomes map to `[]`, not an error. The `corpus` parameter is accepted (interface compatibility with `LexicalDocumentRetriever`) but never read — proven by a dedicated Proxy-based test.

---

## 6. Ask-Route Integration Flow

Unchanged: authentication, Content-Type/Origin checks, rate limiting, question validation, `resolveTopicDocumentScope` pre-check, idempotency key handling, `acceptTutoringRequest`, the nine-outcome acceptance switch, `markTutoringRequestProcessing`, `reconcileTutoringRequest`, response shape.

Changed: inside the handler, after `markTutoringRequestProcessing`, a `PostgresDocumentRetriever` is constructed with this request's own `{ subscriptionPeriods, contentItems }` and `pool`, then spread into the `askAboutTopic` call alongside the unchanged `PIPELINE_DEPS` singleton (sufficiency classifier, generator, verifier, ledger, and the now-genuinely-inert `INERT_CORPUS_PLACEHOLDER`). The existing `try/catch` around `askAboutTopic` — `markTutoringRequestFailed` on any thrown error, then rethrow — required no change; it already correctly handles a retrieval-layer failure identically to a generation-layer one.

---

## 7. Authorization and Lifecycle Enforcement Evidence

- `assertChunksWithinScope` (chunk-authorization boundary) still runs at both `pipeline.ts` call sites (candidate filtering, citation re-check) — confirmed unmodified (zero diff since `3750d8e`).
- `retrieveRelevantChunks()` itself — confirmed unmodified (zero diff since `3750d8e`): live CMS-version comparison and full ancestor-lifecycle validation via `getPublishedContentItemForPlans` remain exactly as independently reviewed under Task 6C-B.
- `PostgresDocumentRetriever` performs no scope-membership check of its own; it relies on `retrieveRelevantChunks()`'s internal filtering plus `pipeline.ts`'s downstream `assertChunksWithinScope` — the independent security review confirmed this is the same defense-in-depth pattern `LexicalDocumentRetriever` already used, not a weakening.
- A new test (`scope.test.ts`, Phase 6E-4) confirms a multi-document topic with one document archived correctly drops only that document from `scope.allowedDocumentIds`, not the whole scope.
- A real-Postgres test (`tutoring-ask-integration.integration.test.ts` item 9b) found and correctly handles a genuine architectural detail: archiving a topic's *sole* document mid-request causes `resolveTopicDocumentScope` to throw `ScopeResolutionError('empty-allow-list')` from inside `askAboutTopic`'s own first step — a stricter, earlier fail-closed point than retrieval-level filtering. `route.ts`'s nested catch/rethrow correctly propagates this unwrapped to the outer catch's `instanceof ScopeResolutionError` check (independently re-traced and confirmed in the security review and by me directly).

---

## 8. PostgreSQL Concurrency and Idempotency Test Results

Real-PostgreSQL integration tests (`tests/integration/tutoring-ask-integration.integration.test.ts`), run against a live PostgreSQL server (not mocked): **10/10 passed**, independently re-run by me and confirmed. Covers: duplicate-while-PROCESSING → `IN_FLIGHT` (item 4, disclosed as before/after sequencing, not a true simultaneous race); retry-after-FAILED → `REPLAY_FAILED`, reservation never released (item 5); replay-never-reinvokes-retrieval via call-count instrumentation, no duplicate accounting (items 6/12); retrieval-failure and the sole-document-archived case both fail closed against real rows (item 9); generation-failure and verification-rejection both correctly reconcile as `FAILED`/`REFUSED` (item 10); real citation round-trip through a genuine `askAboutTopic` call (item 11). Items 1-3/7-8 (accept-time concurrency races) are already proven by the existing `tutoring-accounting.integration.test.ts` and are unaffected by Task 6E (acceptance's transaction completes strictly before the longer `PROCESSING` window begins — confirmed directly by both the security review and my own reading of `acceptanceTransaction.ts`), so not duplicated.

All four tutoring integration test files run together: **51/51 passed**, no cross-test interference.

---

## 9. Accounting and Reconciliation Test Results

Confirmed via the same real-Postgres suite: `acceptTutoringRequest`'s single transaction (row insert, daily-count increment, budget reservation) commits in full before `markTutoringRequestProcessing` is ever called — independently traced in `acceptanceTransaction.ts` by both the security reviewer and myself. `markTutoringRequestFailed` is one generic, failure-cause-agnostic function (confirmed by direct reading) — no divergence between a retrieval failure's and a generation failure's accounting treatment. `reconcileTutoringRequest`'s citation persistence was proven end-to-end with a real, non-fixture `askAboutTopic` answer (item 11 above), not just the repository-level round-trip Task 6D-B's own Phase 10 regression test already proved.

---

## 10. Regression Test Results

All re-run and independently confirmed by me from the terminal, not taken from any fork's self-report:

| Suite | Result |
|---|---|
| `core-tutoring` unit suite | **210/210** passed (23 files) |
| `core-cms` unit suite | **193/193** passed (13 files) — unaffected, confirmed by actually running it |
| `apps/web` full suite | **896/896** passed (78 files) |
| `apps/web` ask-route suite (isolated) | **19/19** passed |
| Real-Postgres tutoring integration (4 files together) | **51/51** passed |

No existing test was weakened or had an assertion removed to obtain a passing result.

---

## 11. TypeScript/Build Verification Results

- `core-tutoring`: `tsc --noEmit` clean (exit 0).
- `apps/web`: `tsc --noEmit` clean (exit 0).
- `tests` package: **5 pre-existing error lines across 4 files** (`cms-content-item-progress.integration.test.ts` ×2, `cms-publish-replacement-route.integration.test.ts`, `phase18-e2e.integration.test.ts`, `search-worker.integration.test.ts`) — confirmed via direct `tsc --noEmit` run; none touch any Task 6E file, none introduced by this task.

---

## 12. Independent Security Review Verdict and Findings

**Reviewer:** a separate fork, independent of every implementer fork in this task (per CLAUDE.md §3.4 and this engagement's established implementer-≠-reviewer discipline).

**Verdict: GO.** No Critical or Important findings. Twelve review areas covered (authentication/entitlement ordering, user/topic isolation, CMS lifecycle/live-version enforcement, retrieval-adapter correctness, evidence-context construction, prompt-injection protections, citation integrity/verification, idempotency/concurrent-PROCESSING-window race analysis, accounting/reconciliation parity, nested-catch error propagation, sensitive-data exposure, test-seam attack surface) — all cleared, each with a specific trace or probe, not a restated assumption.

**Two Informational items, explicitly not blocking:**
1. `route.ts` sits outside Phase 8's same-package static prompt-injection check — assessed as cosmetic, not a real gap, since `route.ts` contains no string-concatenation or prompt-construction logic at all (grep-confirmed by the reviewer and independently by me).
2. No prompt-injection test exercises the real `PostgresDocumentRetriever` against real seeded Postgres data (only hand-built fixtures) — assessed as a coverage gap, not a weakness, since `buildGenerationContext`'s structural separation is retriever-agnostic by construction (confirmed via the zero-diff check on `generationContext.ts`).

I independently re-verified the review's most load-bearing claims directly against source before accepting this verdict: zero-diff checks on `retrieveRelevantChunks.ts`/`generationContext.ts`/`generation.ts`/`verification.ts` since commit `3750d8e`; `acceptTutoringRequest`'s transaction boundary (single `BEGIN`...`COMMIT` committing all accounting mutation before `markTutoringRequestProcessing` runs); `markTutoringRequestFailed`'s generic, cause-agnostic `UPDATE`; and the test-seam guard discipline (`__setRateLimiterForTests`/`__setPoolForTests` precedents carry no runtime guard either — "safe because never called in production," not a lock, confirmed by reading `rateLimit.ts` directly).

---

## 13. Security Fixes and Re-Verification Evidence

**None required.** The independent review returned GO with zero Critical/Important findings; no fix cycle was needed. The two Informational items (§12) are recorded as recommended-but-non-blocking future work, not resolved here, per the review's own explicit statement that neither needs closing before Task 6E's internal implementation can be declared complete.

---

## 14. Outstanding Limitations and Unresolved Requirements

Carried forward unresolved, exactly as recorded in `CMS_PO_018_STAGE3_TASK6E_INTEGRATION_DECISIONS.md` §6 — none silently waived by completing this implementation:

1. The operational 30-day content-retention/redaction job remains unimplemented (schema column only).
2. No LLM provider or model has been selected or authorized.
3. `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` remains `DRAFT — PENDING FORMAL REVIEW` (not re-checked again in this implementation phase; last confirmed in Task 6E-B).
4. Numeric evaluation acceptance thresholds remain deferred under Task 6D-B's Decision 12.
5. Independent security review for Task 6E's own internal scope is now complete (GO) — but this does **not** satisfy Gate D's "before any learner-facing exposure" requirement, which concerns a future, separate exposure decision this report does not make.
6. Completing Task 6E's internal implementation does **not** imply learner-facing release approval.

Additionally, newly surfaced by this implementation: the two Informational security-review items in §12 (route.ts's static-check exclusion; real-retriever prompt-injection test coverage) remain open, recommended for future closure but not blocking.

---

## 15. Explicit Exclusions Confirmed Not Implemented

Confirmed, by direct inspection of the final diff, that none of the following were touched: LLM provider or model selection; provider SDKs or credentials; external inference or third-party processing; real learner data or personal learner history; learner-facing AI tutoring UI or public exposure; production deployment, release, or rollout; Task 6F; PDF parsing, OCR, video transcription, embeddings, or vector databases; authentication, entitlement, payment, or unrelated CMS architecture; approved usage limits, monthly budget limits, privacy decisions, or retention policy; any commit, push, merge, or deployment.

---

## 16. Final Branch, HEAD and Working-Tree Status

- **Branch:** `feature/client-intent-discovery-complete`.
- **HEAD:** `3750d8e6c2d534a43fb848ffce62aebe9f517481` (`3750d8e`) — unchanged; no commit was made at any point in this task.
- **Working-tree status:** `git status --short` = **31 lines** (the 20-line baseline this task started from, plus the 11 files listed in §4, minus nothing removed) — all confirmed by direct inspection, not assumed. The pre-existing, unrelated Learning Progress work-in-progress, agent-memory tooling state, PDF-parser experiment, and CMS-PO-017 research files remain untouched throughout.

---

## Final Stop Condition Confirmation

Per the authorization's §9: the asynchronous retrieval adapter is implemented (Phase 6E-1); the ask route uses the PostgreSQL-backed retriever (Phase 6E-2); existing authorization and accounting boundaries are preserved (confirmed throughout §7-9); required regression and real-PostgreSQL concurrency tests pass (§10, §8); independent security review is completed with GO (§12); no Critical or Important findings exist to resolve (§13); this completion report is written. **Task 6E's internal implementation is complete. STOPPING here — no Task 6F, provider integration, learner-facing exposure, production deployment, or rollout is begun. This completion is not learner-release authorization; a separate Product Owner decision is required before any subsequent stage.**

---

## Preservation Verification

- **No existing governance record's content was modified.** This is the only file this action created.
- **No migration, schema, authentication, entitlement, or payment file was created or modified.**
- **No commits, pushes, merges, or deployment actions were performed.**

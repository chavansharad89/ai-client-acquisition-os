# CMS-PO-018 Stage 3 — Programme Completion Tracker

**Document type:** Programme-level status record (not itself a Product Owner decision).
**Covers:** Retention/redaction (WS-1), third-party privacy decision (WS-2), provider evaluation (WS-3), numeric evaluation thresholds (WS-4), provider-specific and learner-facing security validation (WS-5), learner-release decision (WS-6).
**As of:** 2026-11-23. Branch `feature/client-intent-discovery-complete`, HEAD `3750d8e6c2d534a43fb848ffce62aebe9f517481`. No commits, pushes, migrations, or deployments were made producing or updating this tracker.
**Method:** Every fact below was verified directly against the named source document or source file in this run (not inferred, not assumed, not carried over from a prior session's summary without re-check).

---

## WS-1 — 30-day retention/redaction

| Field | Value |
|---|---|
| Authoritative decision IDs | `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md` (policy: what retention must do) + `CMS-PO-018-STAGE3-AUTH-001` §2 item 5/6 (implementation authorization) + `CMS-PO-018-STAGE3-GATE-A-001` Decisions A–D (storage/schema design, approved 2026-11-22) |
| Dependencies | None outstanding — policy, storage design, and implementation authorization are all already approved |
| Current status | **IMPLEMENTED, TESTED, INDEPENDENTLY REVIEWED (CONDITIONAL GO) — not committed, not scheduled, not released** |
| Implementation scope | Built exactly as planned: `packages/core-tutoring/src/answerRetention.ts` (pure batch-loop logic) + `answerRetentionPgStore.ts` (the `UPDATE ... FOR UPDATE SKIP LOCKED` statement, guarded to `status='COMPLETED' AND answer_text IS NOT NULL`). No new tables, no new PO decision needed. |
| Test evidence | 8 new unit tests + 17 real-Postgres integration tests (up from 12 — 5 added in response to independent review, see below), all passing. `core-tutoring`'s full suite: 218/218. Typecheck clean. Covers the 30-day boundary, full narrowing + audit/financial-column preservation, the `COMPLETED`-only guard proven against rows that are forced to carry content on a non-`COMPLETED` status (not just rows with null content), a deterministic lock-based concurrency proof (not merely two parallel calls that might not overlap), a retention-vs-in-flight-reconciliation race proof, idempotent re-run, backlog draining, and an end-to-end replay through the real `acceptTutoringRequest` path. |
| Independent review status | **Done.** Requested via `octo:droids:octo-security-auditor`; the review's own self-report identifies as `octo:personas:security-auditor` — noting that discrepancy plainly rather than asserting either name was definitely what ran. Verdict: **CONDITIONAL GO**. Zero Critical findings. 4 Important findings (I-1 through I-4), all resolved this run (test coverage added for I-1/I-2, a factually-incorrect index claim corrected in both code and this programme's WS-1 plan for I-4; I-3 — nothing schedules the job — is a release-gate condition, not a defect, and is deliberately still open). 6 Informational findings (N-1 through N-6), not resolved — optional hardening or deployment-time conditions (e.g. N-1, pinning the retention process's timezone), left for a future task per CLAUDE.md §4.3 (task boundaries: do not expand scope unasked). Two of the review's most consequential claims (the index-coverage claim, and the prior-art citation for the timezone-serialization finding) were independently re-verified against source by the dispatching session before being written into this record. |
| Outstanding findings | I-3 (no scheduler/observability wiring — deferred to before learner-facing exposure, per AUTH-001's own exclusions) and all 6 Informational findings (N-1 timezone pinning, N-2 guard hardening, N-3 partial-progress error reporting, N-4 boundary-moment replay — accepted as within policy, N-5 physical-deletion-vs-backup-retention disclosure, N-6 minor test-assertion gaps). None are blocking for the engineering scope AUTH-001 actually authorized. |
| PO decisions required | **None required for what's built.** Still open: whether the 30-day cutoff clock is `accepted_at` or `reconciled_at` (non-blocking); and, separately, the backup/PITR retention window that bounds what "deleted" actually means operationally (N-5) — a disclosure item for the eventual learner-release decision (WS-6), not a blocker now. |
| Authorization status | Implementation was within AUTH-001 §2.5/§2.6's already-granted scope. Gate B (real-Postgres retention/deletion evidence) is now satisfied with deterministic, not merely probabilistic, concurrency evidence. Gate D (independent security review) is satisfied **for this component only** — the reviewer's own scope note is explicit that it does not cover the rest of the learner-facing surface. |
| Completion evidence | This run's test output (17/17 integration, 218/218 unit, clean typecheck) plus the independent review's CONDITIONAL GO. Scheduling, deployment, and learner exposure remain separately gated and unauthorized. |

**Key finding this run:** A prior message in this session flagged what looked like a conflict — the retention *policy* decision says "Implementation authorization: NOT GRANTED." Verified directly: that line is accurate only as a statement about *that specific record*. `CMS-PO-018-STAGE3-AUTH-001` (approved one day later, 2026-11-22) is the actual authorization vehicle and explicitly grants implementation of workstream 5 ("Retention and idempotency") and workstream 6 ("Testing and operational recovery"), subject to its five hard gates. **There is no real conflict** — this is the documented pattern used throughout this decision chain (see AUTH-001 §1, which states every prior record explicitly withheld authorization and this one is "the first... to grant" it). The schema already built (migration `0072_tutoring_accounting`, HMAC-SHA256 idempotency digest, `ON DELETE RESTRICT`, insert-conflict recovery transaction) matches Gate A Decisions A–D exactly. **What genuinely does not exist is the redaction job itself** — confirmed by grep: zero job/cron/batch logic anywhere under `packages/core-tutoring`.

---

## WS-2 — Third-party AI data privacy decision

| Field | Value |
|---|---|
| Authoritative decision ID | `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` |
| Dependencies | None (this is the first gate in the dependency chain) |
| Current status | **AWAITING PO DECISION** — confirmed DRAFT, PENDING PRODUCT OWNER REVIEW (re-read in full this run, §10) |
| Implementation scope | N/A (decision only) |
| Test evidence | N/A |
| Independent review status | N/A at this stage |
| Outstanding findings | Provider verification matrix (§5) is incomplete for all three researched providers (Google Gemini, Anthropic, OpenAI) — "research observations, not contractual approval." OpenAI's assessment is explicitly blocked ("research source inaccessible"). |
| PO decisions required | Formal approval (or revision) of Option B — Restricted External Processing — via the review package produced this run (see below) |
| Authorization status | **NOT GRANTED** (self-declared, §10: "Implementation authorization: Not granted," "Additional inference authorization: Not granted," "Learner-data processing authorization: Not granted") |
| Completion evidence | N/A |

---

## WS-3 — Provider evaluation and selection

| Field | Value |
|---|---|
| Dependencies | WS-2 formal approval (hard gate — this prompt and CLAUDE.md §4.2 both require it) |
| Current status | **BLOCKED** (on WS-2) |
| PO decisions required | Provider selection, after WS-2 closes and a synthetic benchmark is run |
| Authorization status | Not authorized to begin |

---

## WS-4 — Numeric evaluation thresholds

| Field | Value |
|---|---|
| Authoritative decision ID | `CMS_PO_018_STAGE3_TASK6D_ANSWER_GENERATION_ARCHITECTURE_DECISIONS.md` §2, Decision 12 — approved *measurement* of 9 metric categories (evidence sufficiency accuracy, grounded claim rate, citation correctness, unsupported claim rate, no-answer precision/recall, verification false acceptance, latency, cost per accepted question, failure rate), with numeric acceptance thresholds "explicitly deferred until a synthetic evaluation baseline exists" |
| Dependencies | A synthetic evaluation baseline (practically tied to WS-3's benchmark) |
| Current status | **DEFERRED** (by the governing decision's own terms) |
| Outstanding findings | `CMS_PO_018_STAGE3_RELEASE_READINESS_ASSESSMENT.md` offers illustrative, non-approved threshold options in a table — explicitly not an approval |
| PO decisions required | Formal numeric threshold approval, once a baseline exists |
| Authorization status | Not authorized; no threshold is currently authoritative |

---

## WS-5 — Provider-specific and learner-facing security validation

| Field | Value |
|---|---|
| Dependencies | WS-2 approved, provider selected (WS-3), thresholds approved (WS-4), external inference explicitly authorized |
| Current status | **BLOCKED** (all four dependencies outstanding) |
| Outstanding findings | Gate D (`CMS-PO-018-STAGE3-AUTH-001` §3) is **PARTIALLY SATISFIED only** — Task 6E's internal security review (GO) covers authentication/entitlement/isolation/fail-closed properties, but against an internal integration path, not a real learner-facing one. Gate E is "satisfied vacuously" only because no external inference exists yet. |
| Authorization status | Not authorized to begin |

---

## WS-6 — Learner-release decision

| Field | Value |
|---|---|
| Dependencies | All of WS-1 through WS-5 complete with evidence |
| Current status | **BLOCKED** |
| Authorization status | Release/rollout is explicitly excluded by `CMS-PO-018-STAGE3-AUTH-001` §5 items 5–7 regardless of technical completion |

---

## Cross-cutting notes

- `CMS_PO_018_STAGE3_RELEASE_READINESS_ASSESSMENT.md` is an assessment, not a decision (it says so itself). Its two most load-bearing claims — that no redaction job exists, and that the replay-after-expiry path does exist — were independently re-verified this run directly against source code and confirmed accurate. No discrepancy found between it and the Task 6E acceptance/implementation-report records.
- No governance record was found, created, or implied to exist that isn't real. Two filenames in the governing prompt (`CMS_PO_018_STAGE3_TASK6D_ACCEPTANCE.md`, `CMS-PO-018-STAGE3-AUTH-001` as a bare ID) resolved to real files under slightly different/exact names; all were located, none invented.
- One process note: a background investigation agent used in this run briefly wrote a stray file (an earlier, lower-quality draft of this tracker) outside its read-only brief, then self-corrected and deleted it before reporting back. Verified via `git status --short` that no trace remains. This tracker is authored directly by the main session from verified source material, not by that agent.

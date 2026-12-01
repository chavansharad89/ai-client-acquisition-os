# CMS-PO-018-STAGE3-GATE-A-001 — Gate A Production Usage-Accounting Storage Decision
## Product Owner Decision Record

**Decision ID:** CMS-PO-018-STAGE3-GATE-A-001 (a new, distinct numbered-decision series under the CMS-PO-018 line — not a reuse of `CMS-PO-018-STAGE3-AUTH-001`, which is the separate bounded-implementation-authorization record this decision operates underneath).
**Status:** APPROVED BY PRODUCT OWNER (2026-11-22). Decisions A, B, C and D below are approved exactly as drafted in v0.1; no changes were requested.
**Scope:** Resolution of Stage 3 Gate A (`CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md` §3, Gate A — "The production accounting mechanism's storage technology remains unresolved... must be explicitly resolved and recorded before its production persistence implementation proceeds").
**Implementation authorization:** NOT GRANTED by this record's approval. Approving Decisions A-D authorizes the storage/design choice only — it does not itself authorize writing a migration, installing a dependency, or implementing persistence. That remains separately gated by `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`'s own terms and by Gate B's unexecuted real-PostgreSQL concurrency verification.
**Approval date:** 2026-11-22.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** searched `requirement/` for any existing "Gate A" or storage-decision record — none exists. `CMS-PO-018-STAGE3-AUTH-001` and `CMS-PO-018-STAGE3-GATE-A-001` are confirmed distinct, non-colliding decision IDs. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D**, **Retrieval Technology Option C**, the three Stage 3 Architecture Decisions' own "Option A" selections, or the Idempotency Replay and Retention Decision's "Option 1"/"permanent retention" selections — none is reinterpreted, reopened, or superseded here. This record's own "Decision A/B/C/D" proposals are a further, independent structure, never to be conflated with any system above.

---

## 1. Context

Three prior read-only engineering tasks produced the material this record presents for approval: a Gate A technical proposal (PostgreSQL-backed usage/idempotency/budget accounting, composed from existing repository patterns — `pgLimiter.ts`, `webhookPgStore.ts`, `core-search/pgRepository.ts`'s `consumeAiEscalationUnit`); an independent adversarial review of that proposal, which returned **NO-GO** on two Critical findings (GATE-A-REV-1: an unspecified, and incorrectly-reasoned-safe, concurrent-first-submission idempotency race; GATE-A-REV-2: permanent storage of the raw idempotency key, conflicting with `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`'s Decision 2) and one Minor finding (GATE-A-REV-6: an undocumented user-foreign-key deletion-policy deviation); and a revision that resolved all three findings (an explicit insert-conflict loser-recovery/reclassification transaction step; an HMAC-SHA256 keyed digest replacing raw-key storage; a documented `ON DELETE RESTRICT` rationale). This record presented the resulting four decisions for explicit Product Owner approval. All four were approved on 2026-11-22, exactly as drafted — see §6's revision history.

---

## 2. Proposed Decisions

### Decision A — Production accounting storage
**Status: APPROVED.**
**Proposed selection:** PostgreSQL.
**Rationale (as the Product Owner's own task text frames it):** existing PostgreSQL infrastructure; existing atomic-counter and conditional-update patterns (`packages/rate-limit/src/pgLimiter.ts`); existing idempotent-insert patterns (`packages/core-payments/src/webhookPgStore.ts`); existing transaction and worker-locking conventions (`packages/core-cms/src/contentReplacementTransaction.ts`, `packages/core-search/src/pgRepository.ts`); no additional Redis or distributed-lock infrastructure required.
**Alternatives considered (from the original technical proposal):** Redis/an external cache-counter service — rejected because a conditional compare-and-set (needed for the ₹500 ceiling check) is not a single plain Redis command either, so it does not avoid the same atomicity scrutiny, while introducing a new operational dependency this repository's own `packages/rate-limit/src/limiter.ts` already rejected for a smaller, structurally similar problem ("a new failure mode... nobody has decided the answer to"). A distributed lock service layered on Postgres — rejected as solving a problem Postgres's own row-level locking already solves for every scenario examined, for no added capability.
**Trade-off being accepted:** every accounting write becomes a synchronous Postgres round-trip on the request path, in exchange for zero new infrastructure and reuse of three already-proven patterns.
**Does not resolve:** the exact `estimated_cost_paise` figure (depends on an unselected LLM provider, CMS-PO-017 §13 item 1); Gate B's real-PostgreSQL concurrency-test execution, which remains entirely separate and unexecuted.

### Decision B — Permanent idempotency representation
**Status: APPROVED.**
**Proposed selection:** HMAC-SHA256 digest of the client-supplied idempotency key, with a `key_version` column for rotation tracking. The raw key is never persisted, not even transiently.
**Requirements this must satisfy (restated from the task, all addressed by the proposed design):** raw idempotency keys never persisted; permanent uniqueness/replay protection maintained (`UNIQUE (user_id, idempotency_key_digest)`, behaviorally identical to a raw-value unique constraint since HMAC-SHA256 is deterministic and collision-resistant); same-key/different-payload requests still conflict (unaffected by hashing — the payload-fingerprint comparison is a separate check); payload fingerprints must themselves be privacy-conscious (a digest of a normalized, minimal request shape, never raw question text); key rotation must preserve recognition of historical keys (via `key_version`, checked at lookup, with a bounded dual-check overlap window after rotation).
**Alternatives considered:** an unkeyed SHA-256 digest (`packages/core-entitlements/src/accessToken.ts`'s pattern) — rejected as the default because that pattern is only safe for a server-minted, guaranteed-high-entropy token, and this design cannot guarantee client-supplied key entropy without adding its own format validation. A server-minted opaque token returned to the client — rejected because a client that loses that token before persisting it (e.g. a crash) cannot retry using its *original* key, defeating the purpose of idempotency for exactly the failure case it exists to cover.
**This decision does not automatically resolve every key-management concern — explicitly stated per the task's own instruction:** it does **not** resolve where the HMAC secret itself is provisioned/stored (a secrets-management question, out of scope here, same as every other secret in this repository); it does **not** resolve the exact key-rotation overlap-window duration (no figure is proposed or invented); it does **not** resolve the exact normalized shape fed into the payload fingerprint beyond "minimal, never raw question text." Each remains open, requiring its own engineering follow-through.

### Decision C — User foreign-key deletion policy
**Status: APPROVED.**
**Proposed selection:** `ON DELETE RESTRICT ON UPDATE CASCADE` on `tutoring_requests.user_id` → `users.id`.
**Rationale:** preserves the already-approved permanent audit/financial accounting requirement (`CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` Decision 3 requirement 5; `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md` Decision 2) by making user-row deletion an explicit, visible failure while a dependent permanent record exists, rather than a silent cascade that would destroy that record; aligns with an existing repository precedent (`packages/db/prisma/migrations/0014_searches/migration.sql`'s `service_profile_id` FK, which already uses `RESTRICT` for a referenced row that must not silently vanish), rather than mechanically following the universal `ON DELETE CASCADE` convention used by every *other* user FK in this repository.
**Explicitly distinguished, per the task's instruction:** user-account deletion (an identity/auth lifecycle event) is a different concern from answer-content retention (governed separately, 30-day narrowing) and from financial-record retention (governed separately, permanent) — `RESTRICT` addresses only the first, by preventing it from silently colliding with the other two; it does not itself define what a future account-deletion/erasure workflow should *do* when it encounters a `RESTRICT`-blocked row (anonymize the record, require a separate resolution step, or something else) — that remains a genuinely open, unresolved product/legal question this decision does not answer.

### Decision D — Atomic transaction design (insert-conflict recovery and reclassification)
**Status: APPROVED.**
**Proposed selection:** the revised transaction design — on an `INSERT ... ON CONFLICT (user_id, idempotency_key_digest) DO NOTHING` returning 0 rows (the insert-conflict "loser" of two simultaneous first submissions of the same key), the loser must re-`SELECT` the now-committed winning row and re-run the already-independently-reviewed `resolveIdempotentRequest()`/`isReplay()` classification (`packages/core-tutoring/src/idempotency.ts`, Task 1, GO verdict) against that row — never act on its own pre-insert `NEW_REQUEST` guess.
**Requirements this must satisfy (restated from the task, all addressed):** handles simultaneous first submissions for the same key (the scenario GATE-A-REV-1 found unspecified); the loser re-reads the winning record and re-classifies via the approved idempotency logic; the loser must not increment usage, reserve budget, or trigger inference (enforced because the daily-counter/budget-ledger statements are now reachable only from the confirmed-insert-winner branch, never the provisional pre-insert classification); same-key/different-payload requests still conflict (unchanged `PAYLOAD_CONFLICT` behavior from Task 1); replays create no additional usage/budget reservation (unchanged `isReplay()` gating); daily/monthly enforcement remains concurrency-safe (the underlying conditional `UPDATE ... WHERE accepted_count < 20` / `WHERE (reserved_paise + $n) <= ceiling_paise` statements are unchanged from the original proposal — only their reachability was corrected).
**Evidence referenced:** the revised Gate A proposal's full transaction pseudocode for this scenario, and the independent adversarial review's GATE-A-REV-1 finding that identified the original proposal's safety claim as factually incorrect for a not-yet-existing row.
**Does not resolve:** Gate B's actual execution of this design against a real, concurrently-loaded PostgreSQL instance — this remains design-level reasoning, not executed verification, exactly as both prior reports already disclosed.

---

## 3. Binding Approved Policy Values — Unchanged by This Record

The following remain exactly as previously approved, restated here only for completeness, not reopened:

| Value | Approved in |
|---|---|
| 20 accepted questions per user per day | `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §2/§12 (DEC-003) |
| `Asia/Kolkata` midnight reset | same, §12 |
| ₹500 aggregate monthly spend ceiling | same, §2/§12 (DEC-004) |
| Reserve estimated cost before inference; reconcile actual cost; release unused reservations only after reliable reconciliation | `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` Decision 2 |
| Fail closed if accounting/budget enforcement is unreliable | same, Decision 2 & 3 |
| Answer text and citations retained for up to 30 days | `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md` §3 |
| Permanent minimal audit/idempotency metadata | same, Decision 2 & §3 |
| Replay after content deletion returns the stable non-content response; no replay-triggered inference or new usage/budget reservation | same, Decision 1 |

**Privacy Option B** (`CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`) remains unchanged and unaffected by anything in this record.

---

## 4. What Approving This Record Does NOT Resolve

Approval of Decisions A-D does **not** automatically approve or resolve:
- The HMAC secret-management mechanism (where the key lives, how it is provisioned/rotated operationally) — Decision B's own explicit carve-out.
- The exact key-rotation overlap-window duration — no figure is proposed.
- The exact `estimated_cost_paise` figure — blocked on LLM provider selection (CMS-PO-017 §13 item 1).
- Gate B (real-PostgreSQL concurrency-test execution) — remains entirely separate, unexecuted, and required before any implementation is considered complete.
- Gate C (PDF parser final approval) — untouched by this record.
- Any future account-deletion/erasure workflow's handling of a `RESTRICT`-blocked `tutoring_requests` row — an open product/legal question Decision C does not answer.
- Any actual migration, schema file, dependency installation, or code change — all remain separately gated by `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`'s own terms, untouched by this record.

---

## 5. Explicit Authorization Boundary

This record records approved governance decisions only. It does not authorize: PostgreSQL persistence implementation; migrations or schema files; application-code changes; dependency changes; secret/key-management configuration; database queries; Redis or other new infrastructure; any modification to an existing approved PO decision; PDF ingestion or worker implementation; external provider calls; real learner-data processing; commits, pushes, or deployment. **Gate A's storage/design decision is now resolved by this approval** — Decisions A-D are approved — **but PostgreSQL implementation itself remains unauthorized**, separately gated by `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`'s own terms and by Gate B's unexecuted real-PostgreSQL concurrency verification.

---

## 6. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v0.1 (DRAFT) | 2026-11-22 | Initial draft created, presenting Decisions A (PostgreSQL storage), B (HMAC-SHA256 digest with key versioning), C (`ON DELETE RESTRICT ON UPDATE CASCADE`), and D (insert-conflict recovery/reclassification transaction design) for Product Owner approval, with rationale, alternatives, and explicit non-resolutions for each. No decision approved by this version. |
| v1.0 | 2026-11-22 | Approved by Product Owner via direct chat confirmation ("Approve A-D"), following the dispatching session's independent verification that the v0.1 draft marked no decision approved. Decisions A, B, C, and D approved exactly as drafted in v0.1 — no wording changes requested or made to any decision's rationale, alternatives, or "does not resolve" text. |

---

## Preservation Verification

- **All four decisions (A, B, C, D) are now marked APPROVED**, exactly as drafted in v0.1 — the Product Owner approved them as presented, with no wording changes requested or made to any decision's rationale, alternatives, or "does not resolve" text.
- **No existing governance record's content was rewritten.** `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` and `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` each received one minimal, incremental cross-reference pointer (see their own revision/traceability context) noting this record's approval — marking Gate A's storage/design decision resolved at the design level, while leaving each file's own prior content and verbatim-preserved PO text untouched and each file's existing implementation-authorization boundary unaffected.
- **No code, schema, migration, dependency, or configuration file was created or modified.** `packages/core-tutoring/` was not touched.
- **No commits or pushes were made.**

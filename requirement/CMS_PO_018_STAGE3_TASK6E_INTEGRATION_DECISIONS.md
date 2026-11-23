# CMS-PO-018 — Task 6E-B Product Owner Decisions and Bounded Internal Integration Authorization

## Product Owner Decision and Implementation Authorization Record

**Decision ID:** `CMS-PO-018-STAGE3-TASK6E-INTEGRATION-001` (a new, distinct decision under the CMS-PO-018 line — not a reuse of any prior `CMS-PO-018-STAGE3-*` decision ID, and distinct from `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001` and `CMS-PO-018-STAGE3-TASK6D-GENERATION-001`).
**Authorization ID:** `CMS-PO-018-STAGE3-TASK6E-AUTH-001` — "Task 6E — Internal Retrieval Integration" (a new, distinct authorization, separate from `CMS-PO-018-STAGE3-AUTH-001`, the Stage 3 bounded implementation authorization, and separate from Task 6D-B's own implementation authorization).
**Status:** APPROVED BY PRODUCT OWNER (2026-11-23), via direct task text: "Task 6E-B — Product Owner Decisions and Bounded Internal Integration Authorization."
**Scope:** Resolves the three unresolved questions Task 6E-A's investigation (`CMS_PO_018_STAGE3_TASK6E_ASK_ROUTE_INTEGRATION_INVESTIGATION.md`, §E "New Product Owner decisions required") raised, and separately authorizes a bounded internal engineering integration scope. **This authorization covers internal engineering implementation and validation only. It does NOT authorize learner-facing exposure, external inference, provider integration, production deployment, or rollout.**
**Approval date:** 2026-11-23.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** `requirement/` contains no existing file named `CMS_PO_018_STAGE3_TASK6E_INTEGRATION_DECISIONS.md`, and no existing decision or authorization ID matches `CMS-PO-018-STAGE3-TASK6E-INTEGRATION-001` or `CMS-PO-018-STAGE3-TASK6E-AUTH-001`. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D**, **Retrieval Technology Option C**, the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, Gates A–E of `CMS-PO-018-STAGE3-AUTH-001`, the Text-Asset Option D Decision, the Raw-Object Read Boundary Decision, `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`, `CMS-PO-018-STAGE3-TASK6D-GENERATION-001`, or the Task 6D-B acceptance record — none is reinterpreted, reopened, or superseded here. This record's own Decisions 1–3 and its authorization are a further, independent structure layered on top of all of the above, never conflated with them.

---

## 1. Context

Task 6E-A's read-only investigation (`CMS_PO_018_STAGE3_TASK6E_ASK_ROUTE_INTEGRATION_INVESTIGATION.md`) found that the `/ask` route already wires Task 6D-B's full pipeline end-to-end but with a permanently-empty, hard-coded in-memory corpus, and surfaced three questions requiring explicit Product Owner input: (1) whether Task 6E's scope is already covered by the existing Stage 3 bounded authorization, (2) whether Gate D's independent-security-review requirement applies at Task 6E's route-wiring phase, and (3) the current status of `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`. This record is the Product Owner's resolution of all three, plus a separate, explicit, bounded authorization for internal Task 6E retrieval-integration implementation.

---

## 2. Product Owner Decisions (Recorded Exactly as Provided)

> ## Decision 1 — Separate Task 6E authorization
>
> **Selected option: Require explicit Task 6E authorization.**
>
> The existing Stage 3 bounded authorization and Task 6D-B authorization must not be interpreted as automatic authorization for Task 6E implementation.
>
> This decision record explicitly authorizes only the bounded internal integration scope defined in Phase 3 below.
>
> It does not authorize any excluded activity.
>
> ## Decision 2 — Gate D independent security review
>
> **Selected option: Mandatory independent security review before any learner-facing exposure.**
>
> Requirements:
>
> - Internal implementation and isolated testing may proceed before the review.
> - The reviewer must be independent of the implementer.
> - Review must cover authorization, user/topic isolation, lifecycle enforcement, stale-source protection, retrieval boundaries, prompt injection, citation integrity, accounting/idempotency, failure handling, and sensitive-data exposure.
> - Any Critical or Important findings must be resolved and independently re-verified before learner-facing exposure.
> - A successful internal test suite does not replace the independent security review.
> - No learner-facing exposure is authorized by this decision.
>
> ## Decision 3 — Retrieval integration approach
>
> **Selected option: Asynchronous retrieval adapter.**
>
> Implement a tutoring-owned asynchronous adapter between the existing `DocumentRetriever` abstraction and Task 6C-B's `retrieveRelevantChunks()` implementation.
>
> Requirements:
>
> - Preserve the existing ask-route orchestration and accounting boundaries.
> - Do not introduce synchronous workarounds, blocking behavior, or unbounded parallelism.
> - Map retrieval results explicitly into the pipeline's expected evidence/chunk representation.
> - Preserve authoritative document ID, source version, chunk ID/index, and heading metadata wherever available.
> - Handle the `Date` versus ISO timestamp difference explicitly and deterministically.
> - Preserve scope and authorization checks.
> - Do not weaken or duplicate Task 6C-B's canonical lifecycle and live-version validation.
> - Fail closed on retrieval errors, invalid metadata, missing source versions, or scope mismatches.
> - Do not fall back to the empty in-memory corpus or stale chunks.
>
> This is an engineering approach decision, not permission to change the retrieval architecture or CMS source of truth.

---

## 3. Traceability and Resolution of Open Items

- **Resolves** Task 6E-A §E, New-PO-Decision-Required item 1 (whether the existing Stage 3 bounded authorization already covers Task 6E) — Decision 1 answers explicitly: no, it does not; a separate, explicit Task 6E authorization (§4/§5 below) is required and is what this record provides.
- **Resolves** Task 6E-A §E, item 2 (whether Gate D's review requirement applies at Task 6E's route-wiring phase) — Decision 2 answers explicitly: yes, mandatory, with the specific coverage areas and the "internal testing may proceed first, review required before learner-facing exposure" sequencing Task 6E-A's own §F, Phase 2/4 proposal anticipated.
- **Resolves** the engineering-approach question Task 6E-A §C left open between its two options — Decision 3 selects "Option 1" from that investigation (an async `DocumentRetriever` interface, not a route-level pre-fetch bypassing it), with the explicit constraints listed above.
- **Confirms** Task 6E-A §E, item 3: `requirement/CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` was re-read directly for this record. Its status lines remain `DRAFT — PENDING PRODUCT OWNER REVIEW` (line 4) and `DRAFT — PENDING FORMAL REVIEW` (line 137) as of this record's preparation — unchanged since Task 6E-A's own investigation. This record does not resolve, finalize, or alter that decision's draft status; it remains a dependency on the critical path for any future work that selects a real provider, not a Task 6E blocker.
- **Does not alter** Privacy Option B, Architecture Option B, Integration Strategy Option D, Retrieval Technology Option C, the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, any of Gates A–E of `CMS-PO-018-STAGE3-AUTH-001`, the Text-Asset Option D Decision, the Raw-Object Read Boundary Decision, `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`, `CMS-PO-018-STAGE3-TASK6D-GENERATION-001`, or the Task 6D-B acceptance record. None is reopened, reinterpreted, or superseded.
- **Does not resolve** `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`'s own open draft status, the still-unselected LLM provider/model decision (CMS-PO-017 §13 item 1), or the still-unimplemented 30-day retention/redaction job — all remain outstanding, per §6 below.

---

## 4. Explicit Implementation Authorization — `CMS-PO-018-STAGE3-TASK6E-AUTH-001`

**Title:** Task 6E — Internal Retrieval Integration.

### 4.1 Authorized scope

Only the following activities are authorized:

1. Implement the asynchronous retrieval adapter (Decision 3).
2. Integrate Task 6C-B's PostgreSQL-backed `retrieveRelevantChunks()` into the existing ask-route pipeline.
3. Remove the hard-coded empty in-memory corpus as the active retrieval implementation, without deleting unrelated test utilities unless necessary and justified.
4. Map retrieval results into the existing pipeline evidence representation (`DocumentChunk`).
5. Preserve existing authentication, entitlement, topic scope, CMS lifecycle, source-version, idempotency, usage-limit, budget-reservation, reconciliation, and answer-persistence behavior.
6. Add focused unit, route, and integration tests.
7. Run real PostgreSQL integration tests for concurrency and the `PROCESSING` window.
8. Validate duplicate requests, same-key/different-payload conflicts, retries, concurrent acceptance, and replay behavior.
9. Validate that retrieval and generation failures follow the existing accounting and refusal/error rules.
10. Produce implementation and verification reports.
11. Conduct independent security review before any subsequent learner-facing exposure.

### 4.2 Mandatory technical constraints

- Authentication and entitlement checks must occur before retrieval or generation.
- Topic and document authorization must be enforced server-side.
- Only documents authorized for the resolved topic and user scope may enter retrieval context.
- CMS remains authoritative for document identity and lifecycle.
- Every ancestor must remain PUBLISHED.
- Live source-version comparison must be preserved.
- Never use `MAX(source_version)` as a stale-content fallback.
- Never use stale chunks after replacement or archival.
- Prompt-injection protections from Task 6D-B remain mandatory.
- Citation and verification failures must continue to fail closed.
- Existing daily and monthly accounting decisions remain unchanged.
- Idempotency classification must occur before any duplicate accounting or inference.
- Preserve the existing accepted-request and reservation semantics.
- No real learner content or personal information may be sent to an external provider.
- No external inference is permitted.

### 4.3 Strict exclusions

This authorization does **NOT** permit:

- Selecting or integrating an LLM provider.
- Installing provider SDKs or adding credentials.
- External inference or third-party processing.
- Real learner data or personal learner history.
- Learner-facing AI tutoring or public exposure.
- Production deployment, release, or rollout.
- Task 6F implementation or release validation.
- PDF parsing, OCR, video transcription, embeddings, or vector databases.
- Changes to authentication, entitlement, payment, or unrelated CMS architecture.
- Changes to approved usage limits, monthly budget limits, privacy decisions, or retention policy.
- Committing, pushing, merging, or deploying without separate authorization.

---

## 5. Implementation Sequencing (recorded, not itself an authorization to begin)

| Phase | Scope | Required outcome |
|---|---|---|
| 6E-1 | Async retrieval adapter | Type-safe, fail-closed adapter with focused tests |
| 6E-2 | Ask-route integration | Existing pipeline uses PostgreSQL-backed retrieval |
| 6E-3 | Accounting and concurrency validation | Real PostgreSQL tests for acceptance, processing, retry and replay |
| 6E-4 | Regression and security preparation | Full regression suite and evidence package |
| 6E-5 | Independent security review | Separate reviewer; findings resolved and re-verified |

This sequencing is recorded for planning purposes. **It is not, by itself, permission for learner-facing exposure at any phase** — exposure remains gated on Decision 2's independent-security-review requirement being satisfied, and on a separate, future, explicit authorization that this record does not grant.

---

## 6. Outstanding Requirements and Release Boundaries (explicitly unresolved, not waived)

1. **The operational 30-day content-retention/redaction job remains unimplemented.** Only the `content_redacted_at` schema column (migration 0072) and documentation comments exist; no job logic exists anywhere in the codebase. This record does not claim the schema column alone satisfies the retention requirement.
2. **No LLM provider or model has been selected or authorized** (CMS-PO-017 §13 item 1 remains open).
3. **`CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` remains `DRAFT — PENDING PRODUCT OWNER REVIEW` / `DRAFT — PENDING FORMAL REVIEW`**, re-confirmed directly for this record (§3 above) — not yet a final, approved record.
4. **Numeric evaluation acceptance thresholds remain deferred**, per Task 6D-B's Decision 12 — unaffected and unresolved by this record.
5. **Independent security review is required before learner-facing exposure** (Decision 2) — not satisfied by this record, and not satisfied merely by a passing internal test suite once Task 6E implementation proceeds.
6. **Internal integration completion does not imply learner-facing release approval.** Completing the Task 6E-1 through 6E-5 sequence (§5) authorizes nothing beyond itself; a learner-facing rollout requires its own, separate, future Product Owner authorization that this record does not grant and does not anticipate granting automatically.

None of the above is silently resolved, waived, or narrowed by anything in this record.

---

## 7. Decision Record Validation

- Every decision above was checked directly against Task 6E-A's own findings (§3) — no decision contradicts or is unsupported by that investigation.
- The authorization boundary (§4) was checked against Gates A–E of `CMS-PO-018-STAGE3-AUTH-001` (re-read in full for this record) and against `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`/`CMS-PO-018-STAGE3-TASK6D-GENERATION-001`: no conflict found. Gate D's "independent security review... before any learner-facing exposure" and Gate E's "Privacy Option B... External inference remains excluded" are restated, not altered, by Decisions 2 and this authorization's exclusions respectively.
- No existing decision, authorization, or governance record was amended. This is the only file this action created or modified.
- All exclusions and outstanding requirements are stated explicitly in §4.3 and §6, not left implicit.
- This record distinguishes Product Owner decisions (§2, recorded verbatim) from this record's own traceability/validation prose (§3, §7) and from the engineering-sequencing table (§5), which is recorded planning information, not itself a new decision.
- **No conflict was found between this record and any existing CMS-PO-017 or CMS-PO-018 decision.** Nothing in this record claims a release gate has passed, nor invents an approval not actually given.

---

## 8. Explicit Authorization Boundary

Restated from §0/§4 above: this record authorizes only the bounded internal engineering integration scope in §4.1, subject to the constraints in §4.2 and the exclusions in §4.3. It does not authorize learner-facing exposure, external inference, provider integration, production deployment, rollout, or Task 6F. A separate, explicit, future Product Owner authorization is required before learner-facing exposure, independent of whether Task 6E's internal implementation (§5) is complete.

---

## Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-23 | Initial record. Resolves Task 6E-A's three open Product Owner questions (Decisions 1–3, recorded verbatim) and separately authorizes bounded internal Task 6E retrieval integration (`CMS-PO-018-STAGE3-TASK6E-AUTH-001`), with explicit technical constraints, exclusions, implementation sequencing, and outstanding-requirements disclosure. Does not authorize learner-facing exposure. |

---

## Preservation Verification

- **Verbatim fidelity:** §2 above is the Product Owner's decision text exactly as supplied, reproduced without paraphrase, reordering, or omission.
- **No existing governance record's content was modified.** This is the only file this action created.
- **No application code, test fixture, schema, migration, dependency, or configuration file was created or modified.**
- **No commits, pushes, merges, or deployment actions were performed.**

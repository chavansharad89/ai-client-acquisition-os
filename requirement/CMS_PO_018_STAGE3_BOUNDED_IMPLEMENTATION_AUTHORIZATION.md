# CMS-PO-018-STAGE3-AUTH-001 — Stage 3 Bounded Implementation Authorization
## Product Owner Decision Record

**Decision ID:** CMS-PO-018-STAGE3-AUTH-001 (the Product Owner's own decision ID, preserved exactly; a new ID, not a reuse or renumbering of any prior decision ID in this research line).
**Status:** APPROVED BY PRODUCT OWNER — PENDING FORMAL GOVERNANCE RECORD (the Product Owner's own status line, below; this document performs that formal record).
**Scope:** Stage 3 bounded implementation.
**Implementation commencement:** Subject to the gates defined in §2 below (the Product Owner's own text).
**Approval date:** 2026-11-22.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file records this decision. `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` is the still-relevant engineering-design proposal this authorization now bounds and gates (it is not duplicated or superseded as a document — see §3 below); `CMS_PO_018_STAGE2_IMPLEMENTATION_AUTHORIZATION.md` and `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md` are Stage 2's own, separate, already-executed authorizations and are not renamed, reused, or touched by this new Stage 3 filename. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B** (Third-Party AI Data Privacy — reaffirmed unchanged by this record's own Gate E), **Architecture Option B** (CMS-PO-018 §12/§12a), **Integration Strategy Option D** (CMS-PO-017 §3), **Retrieval Technology Option C** (CMS-PO-017), the three Stage 3 Architecture Decisions' own "Option A" selections, or the Idempotency Replay and Retention Decision's "Option 1"/"permanent retention" selections — none of these is reinterpreted, reopened, or superseded here. This record's own workstreams (§2, numbered 1-6) and gates (§3, lettered A-E) are a further, independent structure, never to be conflated with any of the systems above.

**This record is materially different in kind from every prior record in this chain, and that difference is stated plainly, not minimized:** every governance record in this research line to date — the MVP scope decision, the architecture evolution decision, the retrieval/privacy/usage-limit decisions, the Stage 3 Architecture Decisions record, and the Idempotency Replay and Retention Decision — explicitly did **not** authorize Stage 3 implementation. This record does, for the first time in this engagement, grant implementation authorization for Stage 3 — boundedly, subject to five mandatory hard gates and a list of explicit exclusions, both reproduced verbatim in §2 below. This is a real, disclosed change in authorization status, not a continuation of the prior "proposal only" posture.

---

## 1. Context

`CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` (still DRAFT as a document) laid out the proposed Stage 3 engineering design across five areas (§A ingestion, §B retrieval, §C usage/cost controls, §D provider/privacy, §E security/release validation) and explicitly stated Stage 3 implementation was NOT authorized, pending Product Owner approval. Since that proposal was written, three further governance records resolved specific open questions it and the usage-limits decision had flagged: `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` (document-chunks ownership, cross-month accounting, budget-exhaustion behavior), `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md` (replay behavior, idempotency permanence, the 30-day answer-content retention window), and a chain of read-only engineering reviews (ED-1 through ED-7, the five-outstanding-decisions review, a closure review, and a final blocker-resolution review) that produced detailed, evidence-grounded designs and explicitly flagged remaining gaps (a lease/fencing vs. document-version race, since fixed in the final blocker review's proposed publish-transaction design; the `pdfjs-dist` CVE-2026-16633 finding; the still-unresolved production accounting storage technology). This record is the Product Owner's decision, following that chain of review, to grant bounded implementation authorization for Stage 3 — subject to the gates and exclusions stated verbatim in §2.

---

## 2. Product Owner Decision Text (Verbatim — Preserved Precisely, Not Paraphrased or Reconstructed)

> DRAFT — CMS-PO-018 Stage 3 Bounded Implementation Authorization
> Decision ID: CMS-PO-018-STAGE3-AUTH-001
> Status: APPROVED BY PRODUCT OWNER — PENDING FORMAL GOVERNANCE RECORD
> Scope: Stage 3 bounded implementation
> Implementation commencement: Subject to the gates defined below.
>
> ## 1. Product Owner decision
>
> The Product Owner approves bounded implementation of Stage 3 of the ACOS AI Tutoring initiative.
> This authorization permits engineering work only within the approved Stage 3 architecture, previously approved Product Owner decisions, Engineering Decisions ED-1 through ED-7, and the additional governance decisions referenced in this record.
> This is not unrestricted authorization to build or deploy the complete AI tutoring product.
> No previously approved decision is superseded or silently modified.
>
> ## 2. Authorized implementation scope
>
> The following workstreams are authorized within their approved engineering boundaries:
>
> 1. Persistent usage accounting
>    * PostgreSQL-backed usage acceptance and accounting, subject to the unresolved production accounting storage-technology decision.
>    * Atomic request acceptance.
>    * Daily per-user usage enforcement.
>    * Idempotent request handling.
> 2. Budget reservation and reconciliation
>    * Monthly aggregate ₹500 hard spend ceiling.
>    * Atomic budget reservation.
>    * Actual-cost reconciliation.
>    * Safe handling of outstanding reservations and cross-month liabilities.
>    * Fail-closed behaviour when reliable accounting is unavailable.
> 3. Document ingestion and derived chunks
>    * Worker-based PDF ingestion.
>    * Versioned document chunks.
>    * Transactional chunk replacement.
>    * CMS/R2 remains the authoritative source of original documents.
>    * Derived chunks must never become an independent source of truth.
> 4. Ingestion concurrency and lifecycle safety
>    * Lease claiming, fencing and recovery.
>    * Protection against duplicate workers.
>    * CMS document-version and lifecycle validation during publication.
>    * Publication transaction must lock and revalidate the authoritative CMS row before committing chunk replacement.
>    * Stale workers must never publish obsolete chunks.
> 5. Retention and idempotency
>    * Answer text and citations retained for up to 30 days after creation, then deleted.
>    * Audit metadata retained permanently, subject to data minimization.
>    * Idempotency protection retained permanently alongside audit metadata.
>    * Financial records retained independently according to reconciliation and applicable obligations.
>    * Replay after answer-content deletion returns a stable "answer no longer available" response.
>    * Replay never regenerates an answer or initiates another inference call.
> 6. Testing and operational recovery
>    * PostgreSQL concurrency and transaction testing.
>    * Worker lease-loss and recovery testing.
>    * Document replacement/archive race testing.
>    * Retention and idempotency replay testing.
>    * Observability and operational failure handling within the approved architecture.
>
> ## 3. Mandatory hard gates
>
> The following gates remain binding. Authorization to implement a workstream does not mean that its acceptance or release gate has been satisfied.
>
> Gate A — Production accounting design
> The production accounting mechanism's storage technology remains unresolved.
> No implementation may silently select or commit to a storage technology for this unresolved decision.
> The relevant design must be explicitly resolved and recorded before its production persistence implementation proceeds.
>
> Gate B — PostgreSQL concurrency verification
> Reviews A, B and C must be executed against real PostgreSQL.
> Required evidence includes:
> * Concurrent request acceptance.
> * Duplicate idempotency submissions.
> * Concurrent budget reservations.
> * Reservation/reconciliation races.
> * Cross-month outstanding liabilities.
> * Worker lease contention and expiry.
> * Stale-worker publication prevention.
> * Document replacement and archival during ingestion.
> * Retention and deletion interactions.
> Mocks and in-memory tests alone do not satisfy this gate.
>
> Gate C — PDF parser approval
> No PDF parser is automatically approved by this authorization.
> The selected candidate must:
> * Have an explicitly pinned, security-reviewed version.
> * Have no unresolved applicable critical security advisory.
> * Pass the agreed PDF corpus.
> * Demonstrate acceptable page extraction accuracy, completeness, reading order, memory usage and processing performance.
> * Handle malformed, encrypted, scanned and unusual documents safely.
> The previously identified `pdfjs-dist` vulnerability must be considered during dependency selection.
>
> Gate D — Security and isolation
> All approved security requirements remain mandatory:
> * ACOS authentication remains authoritative.
> * ACOS Plus entitlement remains authoritative.
> * CMS ancestor lifecycle inheritance remains authoritative.
> * Strict server-side topic/document allow-list enforcement.
> * Unauthorized chunks must never reach retrieval or inference.
> * Cross-topic and cross-user isolation.
> * Private retrieval/ingestion service access.
> * Fail-closed behaviour for authentication, authorization, retrieval and verification.
> Independent security review is required before any learner-facing exposure.
>
> Gate E — Privacy and external inference
> Privacy Option B — Restricted External Processing — remains unchanged.
> Only synthetic and explicitly approved non-personal content may be sent to external providers.
> No real learner questions, personal data, real learner conversation history or unapproved Plus PDF excerpts may be sent to external providers.
> External inference remains excluded from this authorization.
>
> ## 4. Binding usage and financial controls
>
> The following approved decisions must be implemented without reinterpretation:
> * 20 accepted questions per user per day.
> * Asia/Kolkata timezone.
> * Daily reset at 00:00 IST.
> * Count once on acceptance.
> * Retries of the same accepted request do not count again.
> * Concurrent requests cannot exceed the daily limit.
> * ₹500 aggregate monthly spend ceiling across the entire tutoring service.
> * Reserve estimated cost before inference.
> * Reconcile actual cost and release unused reservations only after reliable reconciliation.
> * Fail closed when reliable accounting or budget enforcement is unavailable.
> * Outstanding liabilities must not be transferred or ignored across monthly boundaries.
> No provider pricing or token-cost assumptions may be fabricated.
>
> ## 5. Explicit exclusions
>
> This authorization does not permit:
> 1. Stage 4 implementation.
> 2. External provider inference or provider integration.
> 3. Processing real learner data.
> 4. Real learner conversation-history processing.
> 5. Learner-facing AI tutoring access.
> 6. Internal learner pilots or wider rollout.
> 7. Production deployment or public exposure.
> 8. Changes to ACOS authentication, entitlements or payment behaviour outside the approved Stage 3 boundaries.
> 9. Adoption of DeepTutor's authentication, frontend or unrelated features.
> 10. Introducing an embedding provider or vector database without separate approval.
> 11. Unapproved schema, infrastructure or dependency decisions.
>
> ## 6. Governance and repository protections
>
> Engineering must:
> * Preserve all approved PO decisions and ED-1 through ED-7.
> * Preserve the existing repository baseline and unrelated modified/untracked files.
> * Use the approved implementation boundaries and acceptance criteria.
> * Record implementation evidence and test results.
> * Obtain independent review for security-sensitive changes.
> * Stop and escalate any conflict with an approved decision.
> * Obtain separate authorization for any work outside this scope.
> No commit, push or deployment is implied by this authorization.
>
> ## 7. Completion criteria
>
> Stage 3 may be reported complete only when:
> * Authorized components are implemented.
> * Required schema and migration reviews are complete.
> * PostgreSQL concurrency tests pass with retained evidence.
> * PDF parser validation and security review pass.
> * Ingestion lifecycle and stale-publication protections pass.
> * Usage and spend enforcement are verified.
> * Retention and idempotency acceptance criteria pass.
> * Independent security review reports no unresolved Critical or Important findings.
> * All known limitations and remaining release gates are documented.
> Completion of Stage 3 does not automatically authorize Stage 4 or learner rollout.
>
> ## 8. Final authorization statement
>
> The Product Owner approves bounded Stage 3 implementation under this record.
> All previously approved governance decisions remain binding. Unresolved decisions remain unresolved until separately approved. Hard gates cannot be bypassed by implementation progress.
> Stage 3 implementation authorization is limited to the scope and conditions defined above.
> Stage 4, external inference, real learner-data processing, learner-facing pilots and production rollout remain NOT AUTHORIZED.

---

## 3. Traceability and Relationship to Existing Records

- **Grants, for the first time in this engagement, bounded Stage 3 implementation authorization.** `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` remains the engineering-design basis for the authorized workstreams (its §A-§E content is not duplicated or rewritten here) — this record bounds and gates that design's implementation; it does not replace the design itself. That proposal's own document status line and Authorization Boundaries section are amended (see cross-reference below) to disclose this grant, not left silently stale.
- **Does not supersede or reinterpret** `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` (document-chunks ownership, cross-month accounting, budget-exhaustion behavior) or `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md` (replay behavior, idempotency permanence, 30-day retention) — both remain fully in force exactly as recorded; this record's §4 binding controls restate, not alter, the figures and behaviors those two records already fixed.
- **Does not resolve** the production accounting mechanism's storage technology (Gate A, explicit) or final PDF-parser approval (Gate C, explicit) — both remain open, exactly as every prior engineering review already disclosed; this record's own gates are the mechanism by which those remain open notwithstanding the implementation authorization.
- **Does not authorize** Stage 4, external inference, real learner-data processing, learner pilots, production deployment, or any of the other ten items in its own §5 — all restated verbatim in §4 below.
- **This record itself does not constitute implementation.** No code, schema, migration, dependency, or configuration file was created or modified by the task that produced this governance record; nothing was committed or pushed.

---

## 4. Explicit Authorization Boundary

Restated verbatim from §2 above: this authorization is limited to the six workstreams in §2's "Authorized implementation scope," subject to the five mandatory hard gates (A-E) and the binding usage/financial controls, and does **not** permit Stage 4 implementation, external provider inference or integration, real learner-data processing, real learner conversation-history processing, learner-facing AI tutoring access, internal learner pilots or wider rollout, production deployment or public exposure, changes to ACOS authentication/entitlements/payment behavior outside the approved Stage 3 boundaries, adoption of DeepTutor's authentication/frontend/unrelated features, an unapproved embedding provider or vector database, or unapproved schema/infrastructure/dependency decisions. No commit, push, or deployment is implied by this authorization. Completion of Stage 3 does not automatically authorize Stage 4 or learner rollout.

---

## 5. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-22 | Initial record created, preserving verbatim the Product Owner's grant of bounded Stage 3 implementation authorization (Decision ID CMS-PO-018-STAGE3-AUTH-001): the six authorized workstreams, the five mandatory hard gates (A-E), the binding usage/financial controls, the eleven explicit exclusions, the governance/repository protections, the completion criteria, and the final authorization statement — all exactly as provided, with no paraphrase or reconstruction. Cross-referenced from `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` (status line, §A, Authorization Boundaries, acceptance-gate table, and Unresolved Product Owner Decisions item 9) and `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` (§11 status line). |

---

## Preservation Verification

- **Verbatim fidelity:** §2 above is the Product Owner's decision text exactly as supplied, reproduced without paraphrase, reordering, or omission.
- **No code, configuration, dependency, or database-migration change is made by this record**, notwithstanding the implementation authorization it grants for future, separately-executed work.
- **`packages/core-tutoring/`, the Stage 2 API route, and all `apps/` files** were not read, created, or modified by this task.
- **`CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` and `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md`** were read in full for cross-reference confirmation and received minimal, incremental amendments disclosing this grant (see their own revision context) — no existing content was rewritten or removed.
- **`CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`, `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`, and `CMS_PO_018_STAGE2_GATE1_COMPLETION_RECORD.md`** were read for consistency checking; each contains its own historical, self-referential "Stage 3 NOT GRANTED by this record" statement, which remains narrowly accurate as a statement about that specific prior record and was deliberately left unedited (not rewritten), consistent with this engagement's practice of not retroactively editing historical decision text — the dispatching session may add forward-pointing addenda to these if desired; this task did not do so unilaterally.
- **No commits or pushes** were made.

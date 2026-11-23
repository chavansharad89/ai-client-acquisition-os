# CMS-PO-018 — Stage 3 Idempotency Replay and Retention Decision
## Product Owner Decision Record

**Decision ID:** CMS-PO-018 (Stage 3 Idempotency Replay and Retention Decision — recorded under the existing CMS-PO-018 decision line, consistent with the in-place-amendment/new-record convention already used for `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`; no new decision-ID series invented).
**Status:** SELECTED BY PRODUCT OWNER — PENDING FORMAL GOVERNANCE RECORD UPDATE (the Product Owner's own status line, below; this document performs that formal update).
**Decision scope:** CMS-PO-017 / CMS-PO-018 Stage 3 (spans both prefixes, as the Product Owner's own text states — this record is filed under the `CMS_PO_018_STAGE3_` naming series because it continues that series' chain of Stage 3 engineering-closure decisions, not because it supersedes anything specific to CMS-PO-017).
**Implementation authorization:** NOT GRANTED.
**Approval date:** 2026-11-20.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file records this decision. This is a new document, following the exact filename convention of `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B** (Third-Party AI Data Privacy), **Architecture Option B** (CMS-PO-018 §12/§12a), **Integration Strategy Option D** (CMS-PO-017 §3), **Retrieval Technology Option C** (CMS-PO-017), or the Stage 3 Architecture Decisions' own Decision-1/2/3 "Option A" selections — none of these is reinterpreted, reopened, or superseded here. This record's "Option 1" (replay behavior) and "permanent retention" selections are a further, independent choice, never to be conflated with any of the systems above.

---

## 1. Context

A background engineering review of this engagement ("Stage 3 — Final Blocker Resolution Review") identified an unresolved tension between the idempotency-replay design (ED-3) and the four-category data-retention model (audit / idempotency / answer content / financial reconciliation), and presented the Product Owner with three options for what a replay should return once answer content has been removed under retention, explicitly declining to select one. A follow-up analysis (delivered directly in this session, not persisted to any file) evaluated those three options against the Product Owner's separately-stated selection of a 30-day answer-content retention window and flagged one additional open question: whether "idempotency protection governed by its own retention and expiry policy" meant permanent retention (tied to audit) or a genuinely separate, shorter expiry carrying a real double-count/double-spend risk. This record is the Product Owner's resolution of both: the replay-behavior question (Option 1 selected) and the idempotency-permanence question (permanent, with a privacy-conscious refinement on the identifier itself). Neither of the two antecedent documents (the final blocker review or the options analysis) was ever written to a governance file — both were delivered as chat/background-task reports only, per their own task instructions not to create report files. This record is accordingly the first persisted trace of that resolution.

---

## 2. Product Owner Decision Text (Verbatim — Preserved Precisely, Not Paraphrased or Reconstructed)

> # DRAFT — AI Tutoring Idempotency Replay and Retention Decision
>
> **Decision scope:** CMS-PO-017 / CMS-PO-018 Stage 3
> **Status:** SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD UPDATE
> **Implementation authorization:** NOT GRANTED
>
> ## 1. Decision 1 — Replay after answer-content deletion
>
> **Selected option: Option 1 — Stable "Answer No Longer Available" Response**
>
> When a client replays an already-accepted request using the same idempotency key after its answer content has been deleted under the approved 30-day answer-content retention policy, the system must return a stable, non-content response indicating that the original answer is no longer available.
>
> The system must:
>
> - Never reconstruct or regenerate the deleted answer.
> - Never initiate another inference/provider call for the original accepted request.
> - Never consume another daily usage count or budget reservation for the replay.
> - Preserve the original request's audit and financial records independently of answer-content deletion.
> - Require the learner to submit a genuinely new request with a new idempotency key if a fresh answer is desired.
> - Treat that new request as an ordinary accepted request, subject to current authentication, entitlement, usage-limit and budget controls.
>
> The replay response must not expose deleted answer text, citations or other narrowed content.
>
> ## 2. Decision 2 — Permanent idempotency protection
>
> **Selected option: Permanent retention alongside audit metadata**
>
> The idempotency protection record for an accepted request must be retained permanently alongside its corresponding audit record.
>
> The `(user_id, idempotency_key)` uniqueness protection must not independently expire or be deleted merely because answer content has reached its retention cutoff.
>
> The purpose is to ensure that an old accepted request can never silently become eligible for fresh processing, usage counting, budget reservation or inference because its idempotency protection record has expired.
>
> Permanent idempotency protection does not require permanent retention of the raw idempotency key. Engineering must assess a privacy-preserving identifier representation, including cryptographic protection, key management, uniqueness guarantees and operational recovery, before implementation.
>
> ## 3. Data-retention separation
>
> The following categories remain independently governed:
>
> | Data category | Approved treatment |
> |---|---|
> | Audit metadata | Permanent retention, limited to necessary non-content metadata |
> | Idempotency protection | Permanent retention alongside audit metadata |
> | Answer text and citations | Retained for up to 30 days after creation, then deleted |
> | Financial reservation and reconciliation records | Retained independently until reconciliation and applicable obligations are satisfied |
>
> Retention of audit or idempotency metadata must never be used to reconstruct deleted answer content.
>
> ## 4. Interaction with existing decisions
>
> This decision must remain consistent with:
>
> - CMS-PO-017-DEC-003: usage counted once on acceptance.
> - CMS-PO-017-DEC-004: aggregate monthly spend ceiling and reservation/reconciliation controls.
> - ED-2: atomic acceptance and usage counting.
> - ED-3: idempotency state and payload-mismatch handling.
> - ED-4: budget reservation and duplicate-reservation prevention.
> - The approved 30-day answer-content retention policy.
> - The four-category data-retention architecture.
>
> No existing approved decision is superseded by this record.
>
> ## 5. Acceptance criteria for future implementation
>
> 1. Replaying an accepted request before answer-content expiry returns the original retained response, subject to current authentication and entitlement checks.
> 2. Replaying an accepted request after answer-content deletion returns the stable "answer no longer available" response.
> 3. Replay after deletion causes zero additional usage counts.
> 4. Replay after deletion causes zero additional budget reservations.
> 5. Replay after deletion causes zero additional inference/provider calls.
> 6. The original idempotency protection remains effective after answer-content deletion.
> 7. Reusing the same idempotency key with a different payload is rejected as a conflict.
> 8. A new idempotency key creates a genuinely new request subject to normal acceptance controls.
> 9. Audit and financial records remain independently available according to their retention policies.
> 10. Deleted answer content cannot be reconstructed from audit or idempotency metadata.
>
> ## 6. Authorization boundary
>
> This decision records Product Owner policy choices only.
>
> It does not authorize:
>
> - Stage 3 implementation.
> - Database migrations or schema changes.
> - Worker or API implementation.
> - Changes to existing usage, billing or idempotency code.
> - Stage 4 implementation.
> - External inference or provider integration.
> - Real learner-data processing.
> - Internal learner pilots or wider rollout.
>
> Separate implementation authorization and applicable release gates remain mandatory.

---

## 3. Traceability and Resolution of Open Items

- **Resolves** the "Stage 3 Final Blocker Resolution Review"'s Blocker B decision question ("what should the system return when a client replays an already-accepted idempotency key after that request's answer content has been narrowed, expired or deleted?") — Decision 1 above selects that review's Option 1 (stable "no longer available" response), not Option 2 or Option 3 standalone.
- **Resolves** the follow-up options-analysis's second flagged question (whether "idempotency protection... its own retention and expiry policy" meant permanent-tied-to-audit or a genuinely separate shorter expiry) — Decision 2 above selects permanent retention, explicitly ruling out independent/shorter expiry of the `(user_id, idempotency_key)` protection record.
- **Resolves** the content-retention cutoff duration that both the Stage 3 closure review and the Final Blocker Resolution Review left open (no external constraint existed to derive one from) — now fixed at 30 days for answer text and citations, per §3 of the verbatim text above.
- **Refines, not merely adopts,** the prior engineering recommendation that idempotency protection be "permanently co-located with audit metadata" (from the Stage 3 closure review's four-category retention matrix) — Decision 2 adds a privacy-conscious qualification not present in that earlier recommendation: permanent protection does not require permanent retention of the *raw* idempotency key, and engineering must separately assess a privacy-preserving identifier representation before implementation. This is a narrowing of scope on the engineering side, not a reversal of the "permanent protection" principle.
- **Does not resolve** the production, persistent accounting mechanism's exact storage technology — `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §9/§12.4 already declined to select a database, Redis, or distributed-lock mechanism, and this record's own §4 explicitly states no existing approved decision is superseded; the privacy-preserving identifier representation Decision 2 calls for is itself a new, not-yet-resolved engineering task, not invented here.
- **Does not alter** Privacy Option B, Architecture Option B, Integration Strategy Option D, Retrieval Technology Option C, the three Stage 3 Architecture Decisions, or the five approved usage-policy figures — all remain exactly as previously recorded.

---

## 4. Explicit Authorization Boundary

Restated verbatim from §2 above: this decision records Product Owner policy choices only. It does **not** authorize Stage 3 implementation, database migrations or schema changes, worker or API implementation, changes to existing usage/billing/idempotency code, Stage 4 implementation, external inference or provider integration, real learner-data processing, or internal pilots/wider rollout. Separate implementation authorization and applicable release gates remain mandatory.

This does not loosen `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md`'s own, separately-stated Authorization Boundaries section, which remains unchanged and in force: **Stage 3 remains NOT GRANTED** by this record.

---

## 5. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-20 | Initial record created, preserving verbatim the Product Owner's selection of Decision 1 (replay-after-deletion returns a stable "answer no longer available" response, never regenerates, never double-counts or double-bills) and Decision 2 (idempotency protection retained permanently alongside audit metadata, with a privacy-preserving identifier representation to be separately assessed by engineering before implementation), the four-category data-retention separation table, the interaction/non-supersession statement, the 10 acceptance criteria, and the authorization boundary — all exactly as provided, with no paraphrase or reconstruction. Cross-referenced from `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §9 and `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` §C. |

---

## Preservation Verification

- **Verbatim fidelity:** §2 above is the Product Owner's decision text exactly as supplied, reproduced without paraphrase, reordering, or omission.
- **No code, configuration, dependency, or database-migration change** is made by this record.
- **`packages/core-tutoring/`, the Stage 2 API route, and all prior engineering reports (ED-1..ED-7, the five-decisions report, the closure review, the final blocker review)** were not read or touched by this task beyond the context already established in this engagement.
- **`CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`, `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md`, and `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md`** were read in full for cross-reference confirmation; the latter two received minimal, incremental amendments (see their own revision context) — no existing content was rewritten or removed.
- **No commits or pushes** were made.

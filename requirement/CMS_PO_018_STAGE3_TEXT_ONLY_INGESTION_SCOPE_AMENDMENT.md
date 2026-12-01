# CMS-PO-018-STAGE3-SCOPE-001 — Text-Only Ingestion Scope Amendment
## Product Owner Decision Record

**Decision ID:** CMS-PO-018-STAGE3-SCOPE-001 (a new, distinct decision under the CMS-PO-018 line — not a reuse of `CMS-PO-018-STAGE3-AUTH-001` or `CMS-PO-018-STAGE3-GATE-A-001`).
**Status:** APPROVED BY PRODUCT OWNER (2026-11-22), via direct chat confirmation ("Approve") responding to the dispatching session's explicit approval request. The proposed scope amendment in §3 below is approved exactly as drafted in v0.1 — no changes requested. This document was originally a drafted proposal responding to "Stage 3, Task 6"'s own instruction to prepare a scope-change governance draft before implementation — it was not a verbatim decision the Product Owner had already made and was being recorded after the fact; the Product Owner's approval, recorded here, is what formally closes that proposal.
**Scope:** Whether the first Stage 3 document-ingestion increment may be text-only CMS lessons, with PDF ingestion deferred to a later, separately-authorized increment.
**Implementation authorization:** GRANTED for Task 6's text-only ingestion workstream as described in §3, subject to every other unchanged Stage 3 constraint (§5). PDF ingestion, OCR, and video transcription remain unauthorized under this amendment — they are deferred, not approved-for-later-without-their-own-gate.
**Approval date:** 2026-11-22.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** searched `requirement/` for an existing text-only-ingestion or scope-amendment record for this topic — none exists (`NINETY_NINE_KIT_DELIVERABLE_SCOPE_AMENDMENT_PRODUCT_OWNER_DECISION.md` is an unrelated product's scope amendment, not this one). Also checked for `CMS_PO_018_STAGE3_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`, the duplicated-prefix filename Task 6's own text names as a fallback-check — it does not exist; the correct, existing file is `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`, used throughout this record. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D**, **Retrieval Technology Option C**, the three Stage 3 Architecture Decisions' own "Option A" selections, the Idempotency Replay and Retention Decision's selections, or Gate A's Decisions A-D — none is reinterpreted, reopened, or superseded here. This record's own scope-narrowing proposal is a further, independent item, never to be conflated with any system above.

---

## 1. Context

Task 5 (Gate C PDF parser security assessment) returned **CONDITIONAL GO**: a parser candidate (`pdfjs-dist >=6.2.108`) was identified and security-assessed with live-verified CVE/version evidence, but no executed extraction-quality validation existed, since installing the dependency was out of that task's scope. A follow-up task, 5.1, began an isolated installation-and-validation experiment (confined to a self-contained `experiments/pdf-parser-gate-c/` directory, never wired into production) but was stopped by the user before completion. **That experiment remains incomplete, not resolved, and not abandoned-and-fine** — its orphaned directory still exists outside any production code path and is untouched by this record.

Task 6 proposes implementing Stage 3's document-ingestion workstream for text-based CMS lessons only, deferring PDF (and OCR, scanned documents, and video transcription) to a later increment. Per Task 6's own §2 instruction, this record is the governance draft prepared *before* any such implementation begins, to establish whether that narrowing is acceptable as the first increment or requires treating differently.

---

## 2. A Material Finding This Record Surfaces, Not Glosses Over

**`CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`'s own verbatim §2 (the Product Owner's own text, Decision ID `CMS-PO-018-STAGE3-AUTH-001`, approved 2026-11-22) names workstream 3 as:**

> 3. Document ingestion and derived chunks
>    * Worker-based PDF ingestion.
>    * Versioned document chunks.
>    * Transactional chunk replacement.
>    * CMS/R2 remains the authoritative source of original documents.
>    * Derived chunks must never become an independent source of truth.

This is **PDF-specific**, not a generic "document ingestion" formulation a text-only first slice could straightforwardly be read as satisfying. `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md`'s own §A is likewise titled **"Real PDF Ingestion and Synchronization"** throughout, with every design element (page mapping, R2-backed PDF storage, `chunking.ts`'s page-aware chunker) framed around PDF specifically.

**This means substituting text-only CMS-lesson ingestion for the first increment is a genuine scope deviation from what was literally authorized, not a same-thing-narrower reading of it.** This is precisely why Task 6's own §2 instruction to pause for explicit approval is the correct call, and why this record does not proceed past drafting. The underlying *principles* those two records establish — CMS/R2 (or CMS's own content store) as the authoritative source, tutoring owning only derived/versioned chunks, transactional chunk replacement, never an independent source of truth — are formulated in a way that applies equally to a text source, and nothing here suggests the Product Owner would object to that substitution; only that the existing verbatim text does not already cover it, so it is presented for explicit confirmation rather than assumed.

---

## 3. Approved Scope Amendment

The following applies to Stage 3's first document-ingestion increment only:

1. **Initial AI Tutoring ingestion MVP supports published text-based CMS lessons only.**
2. **PDF parsing and extraction are deferred** to a later, separately-authorized increment — not cancelled. Task 5's CONDITIONAL GO stands exactly as it was recorded; Task 5.1's installation/validation experiment remains incomplete and unresolved, orphaned in `experiments/pdf-parser-gate-c/` pending whenever the PDF workstream is next picked up.
3. **OCR, scanned documents, video transcription, and other non-text formats are excluded** from this MVP entirely (not merely deferred — these were never part of any prior Stage 3 authorization and this record does not newly introduce them).
4. **CMS remains the authoritative source of original lesson content** — this restates, and does not alter, `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` Decision 1 (CMS-owned lifecycle, tutoring-owned derived chunks), applied here to a text source rather than a PDF source.
5. **Tutoring owns only derived, normalized, versioned document chunks** — same restatement, same record, same principle.
6. **Existing topic authorization, lifecycle, retention, security, and privacy requirements remain unchanged:** topic/document allow-list enforcement and ancestor-lifecycle checks (Stage 2 Gate 1, `CMS_PO_018_STAGE2_GATE1_COMPLETION_RECORD.md`); the approved retention/idempotency model (`CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`); Privacy Option B (`CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`) — none of these is reproduced or altered here, only cross-referenced as unaffected.
7. **PDF Gate C is explicitly deferred — not passed, not waived.** This record does not claim Gate C is satisfied, does not close Task 5.1's incomplete thread, and does not authorize resuming Task 5.1 or any PDF implementation under this amendment.

---

## 4. Explicit Non-Alteration of Approved Decisions

**Approved governance records remain authoritative; this record does not infer approval from any implementation proposal** — restated directly from Task 6's own §1 instruction, as a discipline check on this record itself.

No existing CMS-PO-017 or CMS-PO-018 decision is silently changed by this draft. Specifically:
- `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`'s Decisions 1-3, `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`'s Decisions 1-2, and `CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md`'s Decisions A-D are all unaffected and unaltered.
- `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`'s own six workstreams, five gates, and explicit exclusions remain exactly as approved — this record proposes narrowing *which document source* workstream 3's first increment targets, not changing the gates or exclusions themselves.
- §2 above is this record's own honest account of the one place the existing verbatim text is PDF-specific rather than source-agnostic; approval of this amendment would be the mechanism by which that specific gap is closed for a text-only first increment, not a reinterpretation of what the existing text already said.

---

## 5. Authorization Boundary

This record authorizes only the scope narrowing described in §3 — it does not itself authorize Task 6's full implementation scope beyond that narrowing (Task 6's own hard gates, exclusions, and testing/independent-review requirements all remain fully in force and are not loosened by this amendment). This amendment also remains subject to every other unchanged Stage 3 constraint: Stage 4, external inference, real learner-data processing, learner pilots, and production rollout remain NOT authorized regardless of this record. PDF ingestion, OCR, and video transcription remain unauthorized under this amendment specifically — they are deferred, not approved-for-later-without-their-own-gate.

---

## 6. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v0.1 (DRAFT) | 2026-11-22 | Initial draft prepared per Task 6 §2's "scope-change governance — first stop" instruction, proposing a text-only first ingestion increment with PDF/OCR/video deferred, and surfacing that the existing Bounded Implementation Authorization's workstream 3 is PDF-specific rather than source-agnostic. No decision approved by this version. |
| v1.0 | 2026-11-22 | Approved by Product Owner via direct chat confirmation ("Approve"), following the dispatching session's independent verification of the material finding in §2 and its explicit approval request. The scope amendment in §3 is approved exactly as drafted in v0.1 — no wording changes requested or made. |

---

## Preservation Verification

- **This record's scope amendment (§3) is approved, exactly as drafted.** The status line records the Product Owner's direct chat approval.
- **No existing governance record's content was modified.** This is the only file this task created.
- **No code, schema, migration, dependency, or configuration file was created or modified.** `packages/core-tutoring/`, `packages/db/prisma/migrations/`, and the orphaned `experiments/pdf-parser-gate-c/` were not read or touched by this task.
- **No commits or pushes were made.**

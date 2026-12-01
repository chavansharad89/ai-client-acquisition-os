# CMS-PO-018 — Stage 3 Architecture Decisions
## Product Owner Decision Record

**Decision ID:** CMS-PO-018 (Stage 3 Architecture Decisions — recorded under the existing CMS-PO-018 decision line; no new decision-ID series invented, consistent with the in-place-amendment convention already used elsewhere in this research line, e.g. CMS-PO-017-DEC-003/004's §12 amendment).
**Status:** SELECTED BY PRODUCT OWNER — PENDING FORMAL GOVERNANCE RECORD UPDATE (the Product Owner's own status line, below; this document performs that formal update).
**Decision scope:** Stage 3 AI Tutoring Architecture.
**Approval date:** 2026-11-20.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file records these three Stage 3 architecture decisions. `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` is a still-DRAFT proposal document that identified these as open questions (its §A and §C) — this record resolves them and is cross-referenced from that document (§4 below), not a duplicate of it. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B** (Third-Party AI Data Privacy), **Architecture Option B** (CMS-PO-018 §12/§12a, LLM-grounded generation), **Integration Strategy Option D** (CMS-PO-017 §3, selective reuse), or **Retrieval Technology Option C** (CMS-PO-017) — each is explicitly reaffirmed unchanged in the Product Owner's own text in §2 below. This record's own "Decision 1 / Decision 2 / Decision 3 — Option A" selections are a fifth, independent label set, each always referred to by its decision number (e.g. "Decision 1's Option A") to avoid any ambiguity with the four systems above.

---

## 1. Context

`CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` §A and §C identified three architecture-level questions requiring Product Owner resolution before the Stage 3 PDF-ingestion and usage-accounting workstreams could proceed past design: how CMS-owned document identity relates to tutoring-owned derived chunks (§A), how a cost reservation spanning a calendar-month boundary is reconciled, and what happens to the service when the ₹500/month ceiling is reached (both flagged as open in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §9, "the exact cross-month reservation-reconciliation procedure" and "recovery/communication behavior once a limit is reached"). This record closes all three with the Product Owner's selections below, preserved verbatim per the Product Owner's own explicit instruction not to paraphrase or reconstruct the text.

---

## 2. Product Owner Decision Text (Verbatim — Preserved Precisely, Not Paraphrased or Reconstructed)

> CMS-PO-018 — Stage 3 Architecture Decisions
> Status: SELECTED BY PRODUCT OWNER — PENDING FORMAL GOVERNANCE RECORD UPDATE
> Decision scope: Stage 3 AI Tutoring Architecture
>
> Decision 1 — Derived document chunks ownership
> Selected option: Option A — CMS-owned lifecycle, tutoring-owned derived chunks.
> Decision
> CMS remains the authoritative source for document identity, publication status, permissions and lifecycle.
> Cloudflare R2 retains the original PDF files.
> The tutoring subsystem owns PDF extraction, chunking, indexing and derived document_chunks storage.
> Mandatory requirements
> 1. Chunks must reference their source document and document version.
> 2. Derived chunks must never become an independent source of truth.
> 3. Document replacement must invalidate the previous version.
> 4. Archived, unpublished or otherwise inaccessible documents must not be retrievable.
> 5. Retrieval must validate current CMS authorization and lifecycle.
> 6. Failed or delayed ingestion must never cause fallback to stale or unauthorized chunks.
>
> Decision 2 — Cross-month reservation and reconciliation
> Selected option: Option A — Acceptance-month accounting.
> Decision
> AI request reservations and actual provider costs belong to the calendar month in which the question is accepted.
> Mandatory requirements
> 1. Reserve estimated request cost against the acceptance month.
> 2. Reconcile actual provider cost against the same month.
> 3. Release unused reservations after reliable reconciliation.
> 4. Preserve unresolved reservations and liabilities.
> 5. Never transfer outstanding reservations into the next month's available budget.
> 6. Do not allow the new month to treat unresolved previous-month liabilities as available spending capacity.
> 7. Maintain the ₹500 aggregate monthly service-wide hard ceiling.
>
> Decision 3 — Budget exhaustion behavior
> Selected option: Option A — Graceful suspension.
> Decision
> When the aggregate monthly AI tutoring budget is exhausted, new AI tutoring requests must be temporarily suspended.
> Ordinary Plus learning functionality must remain available.
> Mandatory requirements
> 1. Block new AI tutoring requests when the monthly ceiling is reached.
> 2. Preserve existing conversations in read-only mode.
> 3. Keep lessons, roadmaps, learning materials and progress accessible.
> 4. Display a clear and non-misleading learner-facing message.
> 5. Preserve usage and financial audit records.
> 6. Do not bypass outstanding reservations or unresolved costs.
> 7. Resume automatically at the next calendar month only when budget availability and accounting enforcement are reliable.
> 8. Fail closed if accounting or budget enforcement cannot guarantee compliance.
>
> Existing approved constraints
> These decisions do not change:
> - Privacy Option B — Restricted External Processing.
> - Architecture Option B — LLM-grounded generation with conditions.
> - Integration Strategy Option D — Selective reuse.
> - Retrieval Technology Option C — Deferred final selection, lightweight lexical retrieval as initial default.
>
> The approved usage policies also remain unchanged:
> - 20 questions per user per day.
> - Asia/Kolkata midnight reset.
> - Count once upon acceptance.
> - Deduplicate retries.
> - ₹500 aggregate monthly service-wide hard ceiling.
>
> Outstanding engineering decisions
> The following remain unresolved:
> 1. Physical schema and indexes for document_chunks.
> 2. Transactional SQL implementation for daily usage accounting.
> 3. Idempotency persistence and retention.
> 4. Atomic budget reservation and reconciliation implementation.
> 5. Handling of provider usage reports that are delayed, missing or uncertain.
> 6. Ingestion poll cadence and recovery.
> 7. Budget-exhaustion status and learner-message implementation.
>
> These decisions require technical evidence and review. They are not silently selected by this PO record.
>
> Authorization boundary
> Selection of these three architecture decisions does not authorize:
> - Stage 3 implementation.
> - Stage 4 implementation.
> - External inference.
> - Real learner-data processing.
> - Provider integration.
> - Internal learner pilot.
> - Wider learner rollout.
>
> Each requires its own explicit authorization and applicable release gates.

---

## 3. Traceability and Resolution of Open Items

- **Resolves** `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` §A's open document-chunks-ownership design question — Decision 1 above (Option A: CMS-owned lifecycle, tutoring-owned derived chunks).
- **Resolves** `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §9's "exact cross-month reservation-reconciliation procedure" — Decision 2 above (Option A: acceptance-month accounting).
- **Resolves** `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §9's "recovery/communication behavior once a limit is reached" — Decision 3 above (Option A: graceful suspension).
- **Does not resolve** the production, persistent accounting mechanism's exact technology — `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §9/§12.4 already declined to select a database, Redis, distributed-lock, or other accounting architecture, and this record's Decision 2/3 mandatory requirements govern cross-month and exhaustion *behavior*, not storage technology — that remains open, now also restated as outstanding engineering decision #4 ("atomic budget reservation and reconciliation implementation") in §2 above.
- **Does not resolve** any of the 7 "Outstanding engineering decisions" listed verbatim in §2 above — these are explicitly carried forward as still open, requiring their own technical evidence and review, and are **not** silently decided by this record, per the Product Owner's own explicit instruction.
- **Does not alter** Privacy Option B, Architecture Option B (CMS-PO-018 §12/§12a), Integration Strategy Option D, Retrieval Technology Option C, or the five approved usage-policy figures (20/user/day; `Asia/Kolkata` midnight reset; count-once-on-acceptance; mandatory retry deduplication; ₹500/month aggregate ceiling) — all five restated verbatim as unchanged in §2 above.
- **Outstanding engineering decisions #2, #3 and #4 in §2's verbatim text above — RESOLVED at the design level (2026-11-22)** by `CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md` (Decision ID `CMS-PO-018-STAGE3-GATE-A-001`, Decisions A/B/D): PostgreSQL-backed transactional SQL for daily usage accounting (#2); an HMAC-SHA256 idempotency-key digest for idempotency persistence, with the raw key never stored (#3); and an atomic, concurrency-safe budget-reservation/reconciliation transaction design including explicit insert-conflict recovery (#4). The §2 verbatim text itself is unmodified — these items remain listed there exactly as the Product Owner recorded them, and this bullet only notes their subsequent resolution elsewhere. **This does not authorize implementation** — PostgreSQL persistence, migrations, and code changes remain separately gated by `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`'s own terms, and Gate B's real-PostgreSQL concurrency-test execution remains entirely separate and unexecuted. Outstanding engineering decisions #1, #5, #6 and #7 remain open, untouched by this note.

---

## 4. Explicit Authorization Boundary

Restated verbatim from §2 above: selection of these three architecture decisions does **not** authorize Stage 3 implementation, Stage 4 implementation, external inference, real learner-data processing, provider integration, internal learner pilot, or wider learner rollout. Each requires its own explicit authorization and applicable release gates.

This does not loosen `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md`'s own, separately-stated Authorization Boundaries section, which remains unchanged and in force: **Stage 3 remains NOT GRANTED** by this record. This record resolves three architecture questions that proposal's own §A/§C left open; it does not itself authorize the proposal or any part of it.

---

## 5. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-20 | Initial record created, preserving verbatim the Product Owner's selection of Decision 1 (derived document-chunks ownership, Option A — CMS-owned lifecycle, tutoring-owned derived chunks), Decision 2 (cross-month reservation and reconciliation, Option A — acceptance-month accounting), and Decision 3 (budget-exhaustion behavior, Option A — graceful suspension), their mandatory requirements, the 4 existing unaffected option decisions, the 5 unchanged usage-policy figures, the 7 outstanding engineering decisions, and the authorization boundary — all exactly as provided, with no paraphrase or reconstruction. Cross-referenced from `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` and `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §9. |

---

## Preservation Verification

- **Verbatim fidelity:** §2 above is the Product Owner's decision text exactly as supplied, reproduced without paraphrase, reordering, or omission.
- **No code, configuration, dependency, or database-migration change** is made by this record.
- **`packages/core-tutoring/` and `apps/web/app/api/learn/.../ask/route.ts`** were not read or touched by this task.
- **CMS_PO_018_AI_TUTORING_ARCHITECTURE_EVOLUTION_PO_DECISION.md, CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md, and CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md** were read only, for cross-reference confirmation; none was modified.
- **No commits or pushes** were made.

# CMS-PO-018-STAGE3-RAW-READ-001 — Raw-Object Read Boundary Decision
## Product Owner Decision Record

**Decision ID:** CMS-PO-018-STAGE3-RAW-READ-001 (a new, distinct decision under the CMS-PO-018 line — not a reuse of any prior `CMS-PO-018-STAGE3-*` decision ID).
**Status:** APPROVED BY PRODUCT OWNER (2026-11-23), via direct task text: "Recommended PO decision — CMS-PO-018 Stage 3 Raw-Object Read Boundary."
**Scope:** Resolves Task 6A.1 §4's "secure server-side reading" question, which the Task 6A.1 Phase B investigation (2026-11-22) concluded required explicit Product Owner approval before any implementation, rather than proceeding by default.
**Implementation authorization:** GRANTED for the tutoring-scoped read wrapper described below, subject to the mandatory constraints and implementation boundary stated verbatim in §2.
**Approval date:** 2026-11-23.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file records this decision. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D** (CMS-PO-017), **Retrieval Technology Option C**, the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, Gate A's Decisions A-D, or the Text-Asset Option D decision (`CMS-PO-018-STAGE3-TEXT-ASSET-001`) — none is reinterpreted, reopened, or superseded here. This record's own "tutoring-scoped read wrapper" selection is a further, independent item.

---

## 1. Context

Task 6A.1 §4 asked whether a safe extension to the `AssetStorage` interface for server-side raw-object reading could be implemented within the task's own boundary, or whether it required stopping for explicit approval. The Phase B investigation (delivered as a chat/background-task report, not previously persisted to a governance file) concluded the latter: adding a general-purpose `readObjectBytes(key)` method to the shared, authorization-agnostic `AssetStorage` interface would create a new access-control boundary that any current or future holder of that interface — including the unrelated `apps/worker/cmsCleanup` jobs — could call with any key, with safety depending entirely on caller discipline rather than the type system. The investigation proposed, as one option among the design space, scoping the capability through a tutoring-side wrapper that only ever accepts a key already resolved via `resolveTopicDocumentScope`'s verified output, rather than a bare string any caller could supply. This record is the Product Owner's selection of that option, with explicit mandatory constraints.

---

## 2. Product Owner Decision Text (Verbatim — Preserved Precisely, Not Paraphrased or Reconstructed)

> Recommended PO decision — CMS-PO-018 Stage 3 Raw-Object Read Boundary
> Selection: Tutoring-scoped read wrapper.
> Decision: Do not expose a general-purpose raw-object read method through the shared `AssetStorage` interface. Raw-object reading for tutoring must be mediated by a tutoring-scoped capability that accepts only a verified document reference resolved through `resolveTopicDocumentScope`.
> Mandatory constraints:
>
> 1. No caller-supplied arbitrary storage keys.
> 2. Revalidate document identity, topic scope and lifecycle before reading.
> 3. Enforce a strict maximum object size.
> 4. Reject unsupported asset types.
> 5. Fail closed on missing, stale, archived, unpublished or unauthorized documents.
> 6. Do not expose raw-object reading through public APIs or unrelated cleanup workers.
> 7. Add tests for cross-user access, cross-topic access, stale/replaced assets, lifecycle changes, oversized objects, invalid UTF-8 and storage failures.
> 8. Preserve Privacy Option B and all existing Stage 3 exclusions.
>
> Implementation boundary: Phase B only. No ingestion, chunking, retrieval, LLM integration or learner-facing tutoring.

---

## 3. Traceability and Resolution of Open Items

- **Resolves** Task 6A.1 §4's "secure server-side reading" stop-for-approval point — the tutoring-scoped wrapper design is selected over a general `AssetStorage` method, exactly as the Phase B investigation's own recommendation framed the choice.
- **Resolves** the specific access-control question the investigation identified as unresolved: *who may call a raw-object read, and under what guarantee* — answered here as "only a caller holding a `resolveTopicDocumentScope`-verified reference," never a bare caller-supplied key.
- **Does not authorize** Task 6B (tutoring ingestion, normalization, chunking), document-chunk creation, ingestion workers, retrieval changes, external inference, or any learner-facing tutoring — the decision text's own "Implementation boundary: Phase B only" line is restated, not loosened, by this record.
- **Does not alter** Privacy Option B, the Text-Asset Option D decision, or any other prior Stage 3 governance record — constraint 8 above restates this explicitly as the Product Owner's own instruction.

---

## 4. Explicit Authorization Boundary

Restated verbatim from §2 above: implementation is limited to the tutoring-scoped read wrapper (Phase B), subject to the 8 mandatory constraints. No ingestion, chunking, retrieval, LLM integration, or learner-facing tutoring is authorized by this record. All other unchanged Stage 3 constraints (Stage 4, external inference, real learner-data processing, learner pilots, production rollout) remain exactly as unauthorized as before.

---

## 5. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-23 | Initial record, approving the tutoring-scoped read wrapper with its 8 mandatory constraints, exactly as provided by the Product Owner, with no paraphrase or reconstruction. Resolves Task 6A.1 §4's stop-for-approval point. |

---

## Preservation Verification

- **Verbatim fidelity:** §2 above is the Product Owner's decision text exactly as supplied, reproduced without paraphrase, reordering, or omission.
- **No existing governance record's content was modified.** This is the only file this action created.
- **No code, schema, migration, dependency, or configuration file was created or modified.**
- **No commits or pushes were made.**

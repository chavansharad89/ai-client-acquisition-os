# CMS-PO-018-STAGE3-TEXT-ASSET-001 — Text-Asset Architecture Decision (Option D)
## Product Owner Decision Record

**Decision ID:** CMS-PO-018-STAGE3-TEXT-ASSET-001 (a new, distinct decision under the CMS-PO-018 line — not a reuse of `CMS-PO-018-STAGE3-AUTH-001`, `CMS-PO-018-STAGE3-GATE-A-001`, or `CMS-PO-018-STAGE3-SCOPE-001`).
**Status:** APPROVED BY PRODUCT OWNER (2026-11-22), via direct task authorization ("Claude Code — Stage 3, Task 6A.1: Implement CMS Text-Asset Support (.txt / .md)"), whose own header states "Product Owner approval: Option D — approved."
**Scope:** Selection of the CMS text-source architecture option identified by the Task 6A read-only investigation (delivered as a chat/background-task report, never persisted to a governance file — this record is the first persisted trace of that investigation's outcome).
**Implementation authorization:** GRANTED for the specific Option D workstream described below (CMS text-asset support via the existing asset pipeline), subject to Task 6A.1's own explicit exclusions and stop conditions.
**Approval date:** 2026-11-22.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file records this decision. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D** (CMS-PO-017 — a different "Option D," not to be confused with this record's own "Option D" from the Task 6A text-source investigation), **Retrieval Technology Option C**, the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, or Gate A's Decisions A-D — none is reinterpreted, reopened, or superseded here. **This record's "Option D" is the Task 6A investigation's own fourth text-source alternative (extend the existing CMS asset pipeline to accept `.txt`/`.md` files) — a completely separate label system from CMS-PO-017's "Integration Strategy Option D," which this record never references again beyond this disambiguation.**

---

## 1. Context

Task 6 (text-only lesson ingestion) was blocked at its first implementation phase: no text-bearing CMS content source existed. Task 6A (a strictly read-only architecture investigation) compared four options for establishing one — Option A (extend `content_items` directly, rejected: risks the `content_items_node_shape` CHECK constraint), Option B (a dedicated text-content satellite table, viable fallback), Option C (reuse an existing text-bearing representation, not viable: none exists), and **Option D (extend the existing ASSET upload pipeline to accept `.txt`/`.md` files, exactly like PDF/Office/image/video today)** — and recommended Option D as the smallest viable change, reusing the already-built upload-authorization, replacement, and retention machinery almost entirely as-is, at the cost of upload-based (not in-browser) authoring.

## 2. Product Owner Decision

**Selected: Option D.** `.txt` and `.md` lesson files are uploaded through the existing CMS asset pipeline (`assetValidation.ts`'s allowlist, the existing upload-authorization/complete flow, the existing replacement transaction, the existing obsolete-object retention) — the same mechanism already used for PDF/Office/image/video assets, extended to two new extensions/MIME types.

**This decision does NOT authorize:**
- A dedicated text-content table (Option B) — not selected.
- An in-browser rich-text or markdown editor — file upload remains the approved initial authoring model.
- Any change to the `content_items_node_shape` CHECK constraint or the CONTAINER/ASSET binary shape.
- Tutoring ingestion, normalization, document-chunk creation, or ingestion workers — those remain Task 6B's own, separately-authorized scope.
- PDF parsing, OCR, or transcription — Gate C remains exactly as it was (CONDITIONAL GO), not passed or waived by this record.

## 3. Relationship to Existing Decisions

- **Resolves** the Task 6A investigation's own §12 question 3 ("extend `content_items` or introduce a dedicated representation?") — neither; Option D treats text as an asset, not a schema change to `content_items`.
- **Does not alter** `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` Decision 1 (CMS/R2 remain authoritative; tutoring owns only derived chunks) — Option D is fully consistent with it, extending what "the original document" can be (now including a small text file), not who owns it.
- **Does not alter** `CMS_PO_018_STAGE3_TEXT_ONLY_INGESTION_SCOPE_AMENDMENT.md` (`CMS-PO-018-STAGE3-SCOPE-001`) — that record already approved a text-only first ingestion increment; this record is what makes a text source exist for that increment to ingest from.
- **Does not resolve** the Task 6A investigation's separately-flagged gap: `AssetStorage`'s interface has no method for reading raw object bytes server-side — Task 6A.1's own §4 treats this as a distinct capability requiring its own careful design, possibly its own stop-and-approve step, not silently bundled into this decision.

## 4. Authorization Boundary

This record authorizes only the Option D text-asset-support workstream as scoped by Task 6A.1 itself (asset-validation extension, reuse of the existing pipeline, associated tests, and the separately-gated server-side-read investigation). It does not authorize Task 6B (tutoring ingestion/normalization/chunking), Stage 4, external inference, real learner-data processing, learner pilots, or production rollout — all remain exactly as unauthorized as before this record.

---

## 5. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-22 | Initial record, approving Option D (CMS text-asset support via the existing asset pipeline) per the Product Owner's direct task authorization, cross-referencing the Task 6A investigation's options comparison and recommendation. |

---

## Preservation Verification

- **This decision is approved**, exactly as the Product Owner's task authorization states.
- **No existing governance record's content was modified.** This is the only file this action created.
- **No code, schema, migration, dependency, or configuration file was created or modified.**
- **No commits or pushes were made.**

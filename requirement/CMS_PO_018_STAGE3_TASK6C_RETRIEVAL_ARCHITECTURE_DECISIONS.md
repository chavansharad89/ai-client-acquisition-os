# CMS-PO-018 — Task 6C Retrieval Architecture Decisions
## Product Owner Decision Record

**Decision ID:** CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001 (a new, distinct decision under the CMS-PO-018 line — not a reuse of any prior `CMS-PO-018-STAGE3-*` decision ID).
**Status:** APPROVED BY PRODUCT OWNER (2026-11-23), via direct task text: "CMS-PO-018 — Task 6C Retrieval Architecture Decisions."
**Scope:** Resolves the unresolved technical and PO-level items the Task 6C-A read-only investigation (2026-11-23, background-task report, not previously persisted to a governance file) identified in its own §12 — the authoritative-current-version strategy, the ancestor-lifecycle validation approach, and the initial query/result limits.
**Implementation authorization:** This record approves the architecture decisions below for Task 6C's internal lexical retrieval only. It does **not** itself authorize Task 6C-B's implementation — per the decision text's own "Scope" section, these decisions apply to internal lexical retrieval under Task 6C, and do not authorize answer generation, LLM integration, external inference, learner-facing functionality, embeddings, vector databases, or production deployment. A separate Task 6C-B implementation task, referencing this record, is still required.
**Approval date:** 2026-11-23.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file records this decision. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D**, **Retrieval Technology Option C** (CMS-PO-017 — the earlier, still-unaffected decision to defer final retrieval-technology selection with lexical as the initial default; this record operates *within* that deferral, selecting an internal MVP lexical architecture, not superseding Option C's own "final selection deferred" posture), the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, Gate A's Decisions A-D, the Text-Asset Option D Decision, or the Raw-Object Read Boundary Decision — none is reinterpreted, reopened, or superseded here.

---

## 1. Context

The Task 6C-A investigation (read-only, delivered as a background-task report) traced the actual `document_chunks` schema and `publishDocumentChunks`'s write-time version guarantee, and found that `MAX(source_version)` alone is not safe for retrieval to trust at read time — a document whose ingestion hasn't caught up to a live CMS replacement would otherwise serve stale chunks, violating the "never fall back to an older version" requirement. It also found that its own proposed SQL's leaf-only `content_items.status = 'PUBLISHED'` check would not be equivalent to `getPublishedContentItemForPlans`'s actual ancestor-walk semantics, and proposed (without deciding) a 500-character query-length limit and a 20-chunk result limit. This record is the Product Owner's resolution of all three open items.

---

## 2. Product Owner Decision Text (Verbatim — Preserved Precisely, Not Paraphrased or Reconstructed)

> CMS-PO-018 — Task 6C Retrieval Architecture Decisions
>
> Decision 1: Authoritative current source version
> Selection: Live CMS version validation
> Retrieval must compare each candidate chunk's `source_version` against the current authoritative `content_items.updated_at`.
>
> * `MAX(source_version)` must not be treated as the authority.
> * Version mismatch means zero chunks from that document are eligible.
> * No fallback to previous versions is permitted.
> * Missing or unreliable CMS version information must fail closed.
>
> Decision 2: Ancestor lifecycle validation
> Selection: Canonical CMS lifecycle semantics
> Retrieval must enforce the same lifecycle eligibility rules as the canonical CMS function.
> A document is eligible only when its own stored status and every ancestor's stored status, up to the root, are PUBLISHED.
> Do not implement leaf-only status validation.
> Prefer efficient reuse of canonical lifecycle logic. Any alternative implementation must demonstrate equivalent correctness and receive approval before implementation.
>
> Decision 3: Initial retrieval limits
> Selection: Approved initial hard limits
>
> * Maximum query length: 500 characters.
> * Maximum returned chunks: 20.
>
> Both limits must be enforced server-side. They are initial MVP safety limits, not claims of optimized retrieval quality.
> Any subsequent increase requires evidence from testing and separate approval.
>
> Scope
> These decisions apply to internal lexical retrieval under Task 6C.
> They do not authorize answer generation, LLM integration, external inference, learner-facing functionality, embeddings, vector databases or production deployment.
> Privacy Option B remains unchanged.

---

## 3. Traceability and Resolution of Open Items

- **Resolves** Task 6C-A §12's first unresolved technical item (version-authority strategy) — Decision 1 selects direct comparison against live `content_items.updated_at`, explicitly rejecting the `MAX(source_version)` approach the investigation's own proposed SQL had used, consistent with the investigation's own recommendation to abandon `MAX()` in favor of this direct comparison.
- **Resolves** Task 6C-A §12's second unresolved technical item (ancestor-lifecycle validation approach) — Decision 2 selects canonical-semantics equivalence (full ancestor walk, matching `getPublishedContentItemForPlans`), explicitly rejecting the leaf-only status check the investigation's own illustrative SQL had used, and leaves the exact implementation mechanism (direct reuse vs. an independently-verified-equivalent alternative) to the implementation task, subject to this record's own "any alternative implementation must demonstrate equivalent correctness and receive approval" condition.
- **Resolves** Task 6C-A §12's PO-level item (query-length/result-count limits) — Decision 3 approves 500 characters and 20 chunks as initial MVP limits, explicitly stated as safety limits rather than a quality claim, with any increase requiring its own future evidence and approval.
- **Does not resolve** the implementation-mechanism choice within Decision 2 (raw SQL ancestor-walk vs. per-document canonical-function calls) — the decision text itself leaves this to implementation, bounded by its own "demonstrate equivalent correctness and receive approval" requirement, which the independent review (per Task 6C's own §6) must specifically verify.
- **Does not authorize** Task 6C-B's implementation, answer generation, LLM/external inference integration, learner-facing functionality, embeddings, vector databases, or production deployment — the decision text's own "Scope" section restates this explicitly.
- **Does not alter** Privacy Option B, Retrieval Technology Option C, or any other prior Stage 3 governance record.

---

## 4. Explicit Authorization Boundary

Restated verbatim from §2 above: these decisions apply to internal lexical retrieval under Task 6C only. They do not authorize answer generation, LLM integration, external inference, learner-facing functionality, embeddings, vector databases, or production deployment. Privacy Option B remains unchanged. A separate Task 6C-B implementation authorization, referencing this record, remains required before any retrieval code is written.

---

## 5. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-23 | Initial record, approving Decision 1 (live CMS version validation, rejecting `MAX(source_version)`), Decision 2 (canonical ancestor-lifecycle semantics, rejecting leaf-only validation), and Decision 3 (500-char query limit, 20-chunk result limit) exactly as provided by the Product Owner, with no paraphrase or reconstruction. Resolves Task 6C-A's §12 open items. |

---

## Preservation Verification

- **Verbatim fidelity:** §2 above is the Product Owner's decision text exactly as supplied, reproduced without paraphrase, reordering, or omission.
- **No existing governance record's content was modified.** This is the only file this action created.
- **No code, schema, migration, dependency, or configuration file was created or modified.**
- **No commits or pushes were made.**

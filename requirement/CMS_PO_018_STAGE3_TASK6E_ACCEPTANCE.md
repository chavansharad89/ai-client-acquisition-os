# CMS-PO-018 — Task 6E Product Owner Acceptance

## Product Owner Acceptance Record

**Task:** Task 6E — Internal Retrieval Integration.
**Authorizing decision IDs:** `CMS-PO-018-STAGE3-TASK6E-AUTH-001` (implementation authorization), `CMS-PO-018-STAGE3-TASK6E-INTEGRATION-001` (architecture decision).
**Status:** ACCEPTED BY PRODUCT OWNER (2026-11-23), via direct task text: "Task 6E — Product Owner Acceptance and Stage 3 Release-Readiness Assessment," Phase 2.
**Acceptance:** The Task 6E implementation delivered under `CMS-PO-018-STAGE3-TASK6E-AUTH-001`'s bounded scope is accepted. This is a governance/documentation record only — no application code was modified to produce it.
**Approval date:** 2026-11-23.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file records this acceptance; this is a new document. (`requirement/CMS_PO_018_STAGE3_TASK6E_ACCEPTANCE.md` did not exist before this task — confirmed at preflight.)

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D**, **Retrieval Technology Option C**, the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, Gates A–E of `CMS-PO-018-STAGE3-AUTH-001`, the Text-Asset Option D Decision, the Raw-Object Read Boundary Decision, `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`, `CMS-PO-018-STAGE3-TASK6D-GENERATION-001`, or the Task 6D-B acceptance record — none is reinterpreted, reopened, or superseded here.

---

## 1. Preflight Verification

- **Branch:** `feature/client-intent-discovery-complete` — confirmed.
- **HEAD:** `3750d8e6c2d534a43fb848ffce62aebe9f517481` (`3750d8e`) — confirmed, unchanged since Task 6E's own implementation.
- **Working-tree status at this task's start:** `git status --short` = **31 lines**, confirmed matching exactly what `CMS_PO_018_STAGE3_TASK6E_IMPLEMENTATION_REPORT.md` §16 reported as Task 6E's own final state. No discrepancy found. Nothing was reset, cleaned, stashed, checked out, restored, or overwritten.
- `requirement/CMS_PO_018_STAGE3_TASK6E_ACCEPTANCE.md` did not exist before this task, as instructed to verify rather than assume.

---

## 2. Implementation Accepted

- **Phase 6E-1** — Asynchronous PostgreSQL retrieval adapter (`PostgresDocumentRetriever`), translating Task 6C-B's `retrieveRelevantChunks()` into the pipeline's `DocumentChunk[]` evidence shape, fail-closed on retrieval errors and structurally invalid metadata.
- **Phase 6E-2** — Ask-route integration: the `/ask` route constructs the real retriever per request, replacing the permanently-empty in-memory corpus wiring; all existing authentication, entitlement, idempotency, and accounting logic preserved unmodified.
- **Phase 6E-3** — Real-PostgreSQL concurrency and accounting validation: a new integration suite covering the full 12-item authorization checklist, including a genuine architectural finding (a topic's sole document being archived mid-request surfaces as a `ScopeResolutionError` thrown from inside `askAboutTopic`'s own scope-resolution step — a stricter, earlier fail-closed point than retrieval-level filtering — correctly handled end-to-end).
- **Phase 6E-4** — Regression and security preparation: full regression sweep across all affected packages, plus two genuine gaps found and closed (a multi-document partial-archive test; extending the prompt-injection static-check file list to cover the new retrieval adapter).
- **Phase 6E-5** — Independent security review by a reviewer separate from every implementer in this task.

---

## 3. Verification Evidence (recorded as reported in the completion report, cross-checked against that report's own content — not independently re-executed by this acceptance task, which is governance/documentation only)

| Suite | Result |
|---|---|
| `core-tutoring` unit suite | 210/210 passed |
| `core-cms` unit suite | 193/193 passed (confirmed unaffected, not merely assumed) |
| `apps/web` full suite | 896/896 passed |
| Real-PostgreSQL tutoring integration (4 files) | 51/51 passed |
| `apps/web` ask-route suite (isolated) | 19/19 passed |

**TypeScript:** `core-tutoring` and `apps/web` both clean (`tsc --noEmit` exit 0). The `tests` package carries **5 pre-existing error lines across 4 unrelated files** (`cms-content-item-progress.integration.test.ts` ×2, `cms-publish-replacement-route.integration.test.ts`, `phase18-e2e.integration.test.ts`, `search-worker.integration.test.ts`) — none touching Task 6E, none newly introduced by it. **This acceptance does not describe the entire repository as type-clean**; it describes `core-tutoring` and `apps/web` as clean and the `tests` package as carrying this specific, pre-existing, disclosed exception.

**Independent security review:** Verdict **GO**. **Critical findings: zero. Important findings: zero.**

**Two Informational findings, disclosed exactly as the review itself described them, not summarized away:**
1. `route.ts` sits outside Phase 8's same-package static prompt-injection check (`pipelineSourceFiles()` in `promptInjection.test.ts`); assessed by the reviewer as cosmetic rather than a real gap, since `route.ts` contains no string-concatenation or prompt-construction logic of its own.
2. No prompt-injection test exercises the real `PostgresDocumentRetriever` against real seeded Postgres data (only hand-built fixtures in existing tests); assessed by the reviewer as a coverage gap, not a weakness, since `buildGenerationContext`'s structural field-separation is retriever-agnostic by construction.

Both items are recorded as recommended future work, not resolved by this acceptance, and not treated as blocking.

---

## 4. Acceptance Boundaries

This acceptance explicitly states:

1. **Task 6E is accepted as internally complete** — within the exact scope authorized by `CMS-PO-018-STAGE3-TASK6E-AUTH-001` and `CMS-PO-018-STAGE3-TASK6E-INTEGRATION-001`, and no further.
2. **This acceptance does not authorize learner-facing exposure.** Nothing in this record, or in Task 6E's own implementation, makes any part of this pipeline reachable by a real learner.
3. **The internal security GO does not satisfy or waive Gate D's learner-facing-exposure review requirement.** Gate D (`CMS-PO-018-STAGE3-AUTH-001`) requires independent security review "before any learner-facing exposure" — a distinct, future, not-yet-performed review of the complete learner-facing request path, separate from Task 6E's own internal-scope review. See `requirement/CMS_PO_018_STAGE3_RELEASE_READINESS_ASSESSMENT.md` §E for the detailed analysis of what remains.
4. **No provider/model selection or external inference is authorized** by this acceptance. `DeterministicFakeAnswerGenerator`/`DeterministicFakeAnswerVerifier` remain the only shipped implementations.
5. **No Task 6F implementation is authorized** by this acceptance.
6. **No deployment or rollout is authorized** by this acceptance.

**This acceptance does not claim that any outstanding requirement identified elsewhere in this engagement — the unimplemented 30-day retention/redaction job, the still-draft third-party AI privacy decision, the unselected LLM provider, the deferred numeric evaluation thresholds, or Gate D's learner-facing review — has been satisfied.** All remain exactly as outstanding as they were before this acceptance; see `requirement/CMS_PO_018_STAGE3_RELEASE_READINESS_ASSESSMENT.md` for the full assessment.

---

## 5. Explicit Authorization Boundary

This record accepts the Task 6E implementation as delivered, within the scope `CMS-PO-018-STAGE3-TASK6E-AUTH-001` and `CMS-PO-018-STAGE3-TASK6E-INTEGRATION-001` defined. It authorizes nothing beyond that scope. Any further work — Task 6F, provider selection, retention-job implementation, learner-facing exposure, or production deployment — requires its own separate, explicit Product Owner authorization, per the companion release-readiness assessment's own recommended sequencing.

---

## Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-23 | Initial record. Product Owner acceptance of the Task 6E implementation (Phases 6E-1 through 6E-5), with verification evidence cross-checked against the completion report, explicit disclosure of the two Informational security findings, and explicit acceptance boundaries — exactly as provided by the Product Owner's task text, with no paraphrase or reconstruction of its substantive content. |

---

## Preservation Verification

- **No existing governance record's content was modified.** This is the only file this action created (alongside the companion `CMS_PO_018_STAGE3_RELEASE_READINESS_ASSESSMENT.md`, a separate record).
- **No application code, test fixture, schema, migration, dependency, or configuration file was created or modified.**
- **No commits, pushes, merges, or deployment actions were performed.**

# CMS-PO-018 — Task 6D Answer Generation Architecture Decisions
## Product Owner Decision Record

**Decision ID:** CMS-PO-018-STAGE3-TASK6D-GENERATION-001 (a new, distinct decision under the CMS-PO-018 line — not a reuse of any prior `CMS-PO-018-STAGE3-*` decision ID).
**Status:** APPROVED BY PRODUCT OWNER (2026-11-23), via direct task text: "CMS-PO-018 — Task 6D Answer Generation Architecture Decisions."
**Scope:** Task 6D-B, provider-independent implementation only — resolves the Task 6D-PO decision proposals (1, 2, 3, 4A, 4B, 5, 6, 7, 11, 12) grounded in the Task 6D-A read-only investigation (both background-task reports, not previously persisted to a governance file).
**Implementation authorization:** This record does **not** independently authorize implementation. Per its own "Authorization boundary" section, a separate Task 6D-B bounded implementation authorization must reference this recorded decision before any code is written. No real learner data, external inference, provider integration, learner-facing rollout, or production deployment is authorized.
**Approval date:** 2026-11-23.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file records this decision. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D**, **Retrieval Technology Option C**, the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, Gate A's Decisions A-D, the Text-Asset Option D Decision, the Raw-Object Read Boundary Decision, or `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001` — none is reinterpreted, reopened, or superseded here. This record's own "Decision 1" through "Decision 12" (numbered per the Task 6D-PO proposal numbering, with gaps at 8/9/10/13 where the PO's own text declined to act — see §3) are a further, independent set, never to be conflated with any system above.

---

## 1. Context

Task 6D-A (read-only investigation) found that `pipeline.ts`'s existing Stage 2 Gate 1 orchestration already implements the component separation an answer-generation layer needs, that the ask-route's real PostgreSQL retrieval (Task 6C-B) is not yet wired in, that `Citation`'s page-oriented type is incompatible with text sources, and that no LLM provider/model decision exists anywhere in this engagement. Task 6D-PO converted these findings into 13 decision proposals, none approved by that document. This record is the Product Owner's resolution of nine of those proposals (1, 2, 3, 4A, 4B, 5, 6, 7, 11, 12), scoped explicitly to a provider-independent Task 6D-B implementation.

---

## 2. Product Owner Decision Text (Verbatim — Preserved Precisely, Not Paraphrased or Reconstructed)

> CMS-PO-018 — Task 6D Answer Generation Architecture Decisions
>
> Scope: Task 6D-B, provider-independent implementation.
>
> Decision 1 — Existing architecture
> Reuse the existing Stage 2 pipeline skeleton and existing approved tutoring components. Avoid introducing duplicate orchestration or unnecessary frameworks.
>
> Decision 2 — Evidence sufficiency
> Adopt deterministic-first, model-independent evidence sufficiency evaluation.
> No model-generated confidence score may independently establish evidence sufficiency.
>
> Decision 3 — Validation outcomes
> Use separate internal outcomes:
>
> * ANSWER
> * REFUSE
> * VALIDATION_ERROR
>
> Validation errors must never produce successful answers. External response handling must follow the approved refusal/error contract.
>
> Decision 4A — Text citation model
> Replace the page-oriented citation representation with a text-source citation representation using available authoritative document and chunk metadata.
> Citation references must bind to the exact source version.
>
> Decision 4B — Source offsets
> Do not add persistent character offsets for the initial MVP.
> Reconsider only when a specific citation-location or highlighting requirement justifies the change.
>
> Decision 5 — Verification
> Use deterministic citation-membership, authorization, source-version and structured-output validation.
> Do not introduce a second model-based verification call in this implementation.
> This decision does not establish semantic correctness merely through citation membership.
>
> Decision 6 — Prompt-injection protection
> Treat retrieved content as untrusted data.
> Enforce separation between privileged instructions and retrieved evidence, structured evidence delimitation, strict output validation, prohibition of privileged tool execution from retrieved instructions, and adversarial synthetic tests.
>
> Decision 7 — Provider-independent implementation
> Proceed with Task 6D-B without selecting or integrating a real LLM provider.
> Provider-independent interfaces and deterministic test adapters are permitted.
> Production external inference remains disabled. The provider/model decision remains unresolved and requires separate approval.
>
> Decision 11 — Verification and citation failure
> If citation validation or mandatory verification fails, the answer must not be returned as a degraded or partially trusted answer.
> Return REFUSE or the approved error response according to the failure classification.
>
> Decision 12 — Evaluation metrics
> Approve measurement of:
>
> * Evidence sufficiency accuracy.
> * Grounded claim rate.
> * Citation correctness.
> * Unsupported claim rate.
> * No-answer precision and recall.
> * Verification false acceptance.
> * Latency.
> * Cost per accepted question.
> * Failure rate.
>
> Numeric acceptance thresholds are deferred until a synthetic evaluation baseline exists.
>
> Existing decisions reaffirmed
> No changes to:
>
> * Privacy Option B.
> * Task 4 usage accounting and budget controls.
> * Existing idempotency guarantees.
> * Existing answer-retention and replay policy.
>
> Proposals concerning provider-specific integration and provider request/response handling are inactive while no provider is authorized.
>
> Authorization boundary
> These decisions do not independently authorize implementation.
> A separate Task 6D-B bounded implementation authorization must reference this recorded decision.
> No real learner data, external inference, provider integration, learner-facing rollout or production deployment is authorized.

---

## 3. Traceability and Resolution of Open Items

- **Resolves** Task 6D-PO's Proposal 1 (architecture reuse) — selects option (a), reusing `pipeline.ts`'s existing orchestration, exactly as that proposal's own recommendation framed it.
- **Resolves** Proposal 2 (evidence sufficiency) — selects deterministic-first, with the explicit, PO-added constraint that "no model-generated confidence score may independently establish evidence sufficiency" (a stronger, more precise statement than the proposal's own option (a) alone offered).
- **Resolves** Proposal 3 (validation outcomes) — selects a hybrid of the proposal's two options: a distinct `VALIDATION_ERROR` outcome exists (option (a)'s shape) that must never produce a successful answer (closing the gap option (b) alone would have left open).
- **Resolves** Proposal 4 (citation contract) — both sub-decisions: 4A selects option (a) (no `page` field, text-source shape, binding to exact source version); 4B selects option (a) (no offset persistence for MVP, deferred to a future, justified need).
- **Resolves** Proposal 5 (verification strategy) — selects the deterministic-membership-only option, explicitly restating (as the proposal itself flagged) that this does not establish semantic correctness, only structural integrity.
- **Resolves** Proposal 6 (prompt-injection handling) — adopts the proposal's recommended mechanism, with two additions not explicitly itemized in the proposal's own text: "prohibition of privileged tool execution from retrieved instructions" and "adversarial synthetic tests" as an explicit requirement, not left implicit.
- **Resolves** Proposal 7 (provider scoping) — selects option (a) exactly as recommended: Task 6D-B proceeds without a real provider; production external inference remains disabled; the provider/model decision (CMS-PO-017 §13 item 1) remains explicitly unresolved, requiring its own separate future approval.
- **Resolves** Proposal 11 (verification/citation failure) — selects option (a) exactly as recommended: failure maps to REFUSE or an approved error response, never a degraded answer presented as trustworthy.
- **Resolves** Proposal 12 (evaluation metrics) — approves the metric list for measurement while explicitly deferring numeric acceptance thresholds until a synthetic evaluation baseline exists, exactly as recommended.
- **Does not resolve** Proposals 8, 9 (provider data-use/privacy approval, token/retry/timeout policy) — the decision text's own "Existing decisions reaffirmed" section states these remain "inactive while no provider is authorized," consistent with their own moot status under Proposal 7(a).
- **Does not resolve, because no resolution was needed** Proposals 10, 13 (cost estimation/reconciliation, audit metadata/reproducibility) — both were already fully covered by existing, unaffected decisions (Task 4's accounting mechanism; the Idempotency Replay and Retention Decision), and this record does not revisit them.
- **Does not alter** Privacy Option B, Task 4's usage accounting and budget controls, existing idempotency guarantees, or existing answer-retention/replay policy — the decision text's own "Existing decisions reaffirmed" section restates this explicitly.
- **Does not itself authorize Task 6D-B's implementation** — the decision text's own "Authorization boundary" section requires a separate, explicit bounded implementation authorization referencing this record.

---

## 4. Explicit Authorization Boundary

Restated verbatim from §2 above: these decisions do not independently authorize implementation. A separate Task 6D-B bounded implementation authorization must reference this recorded decision. No real learner data, external inference, provider integration, learner-facing rollout, or production deployment is authorized by this record.

---

## 5. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-23 | Initial record, approving Decisions 1, 2, 3, 4A, 4B, 5, 6, 7, 11, and 12 exactly as provided by the Product Owner, with no paraphrase or reconstruction. Resolves 9 of Task 6D-PO's 13 decision proposals; Proposals 8/9 remain inactive pending provider authorization; Proposals 10/13 required no new decision. |

---

## Preservation Verification

- **Verbatim fidelity:** §2 above is the Product Owner's decision text exactly as supplied, reproduced without paraphrase, reordering, or omission.
- **No existing governance record's content was modified.** This is the only file this action created.
- **No code, schema, migration, dependency, or configuration file was created or modified.**
- **No commits or pushes were made.**

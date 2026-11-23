# CMS-PO-018 — Stage 3 Release-Readiness Assessment

## Read-Only Investigation and Recommendation Record

**Decision ID:** none assigned — this is a read-only investigation and set of recommendations, not a Product Owner decision. No decision ID is invented here.
**Status:** ASSESSMENT ONLY — NOT A DECISION. This record recommends; it does not approve, select, authorize, or waive anything.
**Scope:** What must be completed before learner-facing AI tutoring can be considered, assessed against the current repository and governance state as of 2026-11-23, HEAD `3750d8e`.
**Prepared:** 2026-11-23, via direct task text: "Task 6E — Product Owner Acceptance and Stage 3 Release-Readiness Assessment," Phase 3.

**Naming/duplication check performed first:** no existing `requirement/` file performs this cross-cutting release-readiness assessment. This is a new document.

**Label discipline:** this record does not touch, reinterpret, reopen, or supersede any decision it surveys — Privacy Option B, Architecture Option B, Integration Strategy Option D, Retrieval Technology Option C, the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, Gates A–E of `CMS-PO-018-STAGE3-AUTH-001`, CMS-PO-017-DEC-003/004, or any Task 6A–6E record. It only surveys and recommends.

---

## A. Operational Retention

**Finding:** the approved retention/replay policy (`CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`) is **partially implemented in code, but the operative narrowing job is entirely missing.**

- **Schema:** `tutoring_requests.content_redacted_at` (`TIMESTAMP(3) NULL`, migration 0072) exists and is read/written through `accountingRepository.ts`/`acceptanceTransaction.ts` — confirmed directly.
- **Replay-after-expiry response path:** **implemented.** `idempotency.ts`'s `resolveIdempotentRequest` already maps a `COMPLETED` row with `answer_text IS NULL` to `REPLAY_CONTENT_EXPIRED`; the route returns the approved stable `ANSWER_NO_LONGER_AVAILABLE_MESSAGE` ("Answer no longer available.") for that case — confirmed directly in both files.
- **Permanent idempotency protection:** **implemented as designed.** The `(user_id, idempotency_key_digest)` row is never deleted or expired independently of answer-content narrowing; confirmed by reading `acceptanceTransaction.ts`'s own schema/query logic — nothing in this codebase clears that uniqueness protection on any schedule.
- **Audit metadata / financial records independence:** **implemented as designed.** `answerText`/`citations` are the *only* columns `PersistedTutoringRequest`'s own doc comment (line 41) identifies as clearable by "the approved 30-day content-retention narrowing job" — every other column (status, disposition, cost, timestamps) is untouched by that job's design, by construction of the schema itself.
- **The actual narrowing job — does not exist.** Grepped the full `packages/` and `apps/` trees for `redact`/`narrowing`/`content_redacted_at`-mutating code: zero results beyond the schema column and its documentation comments. **No scheduled job, worker, or script anywhere in this codebase sets `content_redacted_at`, nulls `answer_text`/`citations`, or implements the 30-day cutoff.** Every answer ever completed under Task 6D-B/6E's implementation would, today, be retained forever — a direct violation of the approved policy's §3 data-retention table ("Answer text and citations: retained for up to 30 days after creation, then deleted") if this pipeline were ever exposed to real learners.
- **A directly comparable, working precedent already exists in this codebase**, which lowers the engineering risk of closing this gap: `packages/core-payments/src/webhookRetention.ts` implements exactly this pattern for webhook payloads — a pure, idempotent, batched `redactExpiredPayloads()` function with a `redactionCutoff()` helper and a `redactBatch()` store interface, driven by a `payload_redacted_at IS NULL` cursor. The tutoring-content job is new work, but it is not a novel design problem; it is an application of an already-reviewed pattern to a new table.

**Exact gap:** build and operationally schedule (e.g. via `apps/worker`, which already hosts an analogous CMS 30-day obsolete-object retention poll loop, `apps/worker/src/cmsCleanup/`) a job that nulls `answer_text`/`citations` and sets `content_redacted_at` for every `COMPLETED` `tutoring_requests` row older than 30 days, idempotently and safely re-runnable, mirroring `webhookRetention.ts`'s own design.

---

## B. Third-Party AI Privacy Decision

**Verified directly:** `requirement/CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` — **Decision status: DRAFT — PENDING PRODUCT OWNER REVIEW** (line 4); **§10 status: DRAFT — PENDING FORMAL REVIEW** (line 137). Unchanged since this was last checked during Task 6E-A/6E-B.

**Implications while it remains in this state:**
- **Provider selection:** the record's own §8 explicitly does not authorize "additional Gemini, Anthropic, OpenAI or other LLM inference calls" — selecting a provider is a separate decision (CMS-PO-017 §13 item 1) this record doesn't resolve either, but even once a provider is selected, no inference call against real content is authorized until this privacy record itself is formally approved.
- **External inference:** prohibited for anything beyond synthetic/explicitly-approved non-personal content (§2/§3) until formal approval.
- **Learner questions:** real learner questions may not be sent to any external provider (§3, first bullet) — this is the single clearest blocker to any learner-facing exposure with a real provider.
- **Personal information:** explicitly prohibited (§3) regardless of provider.
- **Learner history:** explicitly prohibited (§3, "personal information or sensitive information," "real learner records").
- **Plus lesson excerpts:** "retrieved document excerpts that have not been explicitly approved for external processing" are prohibited (§3) — this directly affects Task 6E's own retrieval output, since `DocumentChunk.text` is exactly such an excerpt. Under the current architecture (deterministic fakes, no external call), this constraint is not yet violated by anything built so far, but it becomes immediately load-bearing the moment any real provider is wired in.

This record does not change or approve the privacy decision; it remains exactly as draft as it was found.

---

## C. LLM Provider/Model Selection

**Status:** CMS-PO-017 §13 item 1 (LLM provider/model) and item 2 (embedding provider/model) remain explicitly unresolved, confirmed by direct re-read of `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md` §13.

**Decisions and authorization required before introducing a real provider** (derived from the Third-Party AI Privacy decision's own §5 "Provider requirements" list, Gate E, and this architecture's own design, not invented here):

- **Data sent to the provider:** must be scoped to exactly what Decision 6's structural separation already produces (`question`, `evidenceLabel`, `evidenceItems`) — no new field should be introduced casually at integration time.
- **Data minimization:** per the privacy decision's §6 — minimum information, no user identifiers where avoidable, no unnecessary history, restricted to the approved document allow-list (already enforced server-side by `assertChunksWithinScope`, independent of provider choice).
- **Provider retention and training policies:** must be formally verified per-provider (the privacy decision's own research table is explicitly disclosed as "research observations, not contractual approval"), and reassessed if/when a provider is actually chosen.
- **Regional processing:** data residency/international-processing terms are listed as an open verification item for every candidate provider in the privacy decision's §5 table; none is yet confirmed.
- **Credential and secret management:** no provider SDK, API key, or credential exists anywhere in this codebase today (confirmed by grep, repeatedly, across this engagement) — this is net-new infrastructure, not a wiring change.
- **Cost estimation and reconciliation:** `ESTIMATED_COST_PAISE_PLACEHOLDER = 1` in `route.ts` is an explicitly disclosed placeholder; real cost estimation requires the chosen provider's actual, current published pricing — CMS-PO-017-DEC-004's own §6 explicitly forbids inventing a pricing assumption ahead of that.
- **Failure and timeout behavior:** the existing pipeline already fails closed on any thrown error from `generate()`/`verify()` (independently reviewed under Task 6D-B) — a real provider's specific timeout/retry semantics would need to be mapped onto that same contract, not a new design.
- **Provider-specific security testing:** a new, dedicated review distinct from Task 6D-B's/Task 6E's reviews, since neither has ever exercised a real network call, real credentials, or a real provider's actual response format.

This record does not select a provider or install an SDK.

---

## D. Numeric Evaluation Thresholds

**Reviewed:** Task 6D-B Decision 12 (`CMS_PO_018_STAGE3_TASK6D_ANSWER_GENERATION_ARCHITECTURE_DECISIONS.md` §2) approved **measurement** of: evidence sufficiency accuracy, grounded claim rate, citation correctness, unsupported claim rate, no-answer precision/recall, verification false acceptance, latency, cost per accepted question, and failure rate — with **numeric acceptance thresholds explicitly deferred** "until a synthetic evaluation baseline exists."

**Recommendation only — not an approved decision, offered for Product Owner consideration:**

| Metric | Illustrative threshold option | Basis for the illustration |
|---|---|---|
| Grounded claim rate | ≥ 95% of returned claims trace verbatim to cited evidence | Already structurally enforced by `DeterministicFakeAnswerVerifier`'s citation-membership check for the deterministic fake path; a real-provider threshold would need its own empirical baseline |
| Unsupported claim rate | ≤ 5% | Mirrors the above; genuinely needs real-provider data, not inferred from the fake path |
| No-answer precision | ≥ 90% (REFUSE only when evidence genuinely insufficient) | No empirical basis yet exists in this codebase beyond `syntheticEvaluation.test.ts`'s structural boundary tests |
| No-answer recall | ≥ 80% (don't REFUSE when evidence is sufficient) | Same caveat |
| Verification false acceptance | ≤ 1% (a bad answer wrongly marked verified) | This is exactly the class of defect the Task 6D-B independent security review found and fixed (the citation/text/claim decoupling finding) — a real threshold here would benefit from a dedicated adversarial evaluation set, not just the existing unit tests |
| Latency | p95 ≤ a figure the Product Owner sets once a real provider's own latency profile is known | No real provider exists yet to measure against |
| Cost per accepted question | bounded by CMS-PO-017-DEC-004's ₹500/month ceiling divided by expected monthly volume | Depends on provider selection (§C) |
| Failure rate | ≤ 1% unhandled/500 responses | Consistent with this pipeline's existing fail-closed design, which already treats every failure path as an explicit, accounted-for outcome |

These are illustrative starting points for discussion, not derived from any measured baseline (none exists without a real provider), and are explicitly **not** approved thresholds.

---

## E. Gate D — Independent Security Review (Learner-Facing Exposure)

**Verified exact wording** (`CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`, re-read directly for this record):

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
> * Independent security review is required before any learner-facing exposure.

**Required evidence before learner-facing exposure:** independent security review covering every bullet above, against the **complete learner-facing request path** — which does not yet exist, since no learner-facing path exists today (the `/ask` route is internal-only, not linked from any navigation, per its own module header).

**Does the Task 6E internal GO review cover any part of Gate D?** **Partially, but not completely, and it does not satisfy Gate D itself.** Task 6E's review (Phase 6E-5) directly examined: authentication/entitlement ordering, cross-user/cross-topic isolation, CMS lifecycle enforcement, and fail-closed behavior for authentication/authorization/retrieval/verification — the same substantive properties Gate D lists. **However:** Task 6E's review was explicitly scoped to internal implementation (`CMS-PO-018-STAGE3-TASK6E-AUTH-001`'s own Decision 2: "No learner-facing exposure is authorized by this decision") and examined a request path with no real provider, no learner-facing UI, and no public reachability. Gate D's own text requires the review to precede "any learner-facing exposure" — meaning a review of the path **as it will actually be exposed**, which is not the path Task 6E's reviewer examined, since that exposure doesn't exist yet to examine.

**What additional review or testing remains:** a fresh independent security review, performed once (a) a real provider is wired in (if one ever is) and/or (b) a learner-facing UI/navigation path is built, covering the complete path end-to-end as a learner would actually traverse it — including whatever new attack surface a real provider integration or UI introduces that this internal-only pipeline never had (e.g., client-side request shaping, a real network call's own failure modes, a UI's own input handling).

**Must the reviewer independently examine the complete learner-facing request path?** **Yes** — per Gate D's own text ("before any learner-facing exposure," not "before any internal engineering milestone"), and this is explicitly recommended here, not yet performed.

**This record does not mark Gate D passed.** It is **PARTIALLY SATISFIED** — the underlying security properties Gate D lists are, today, independently verified true of the internal-only path (per Task 6E's review), but the gate's own trigger condition ("before any learner-facing exposure") has not yet been met because no learner-facing exposure has been designed or reviewed.

---

## F. Gate E — Privacy

**Verified exact wording:**

> Gate E — Privacy and external inference
> Privacy Option B — Restricted External Processing — remains unchanged.
> Only synthetic and explicitly approved non-personal content may be sent to external providers.
> No real learner questions, personal data, real learner conversation history or unapproved Plus PDF excerpts may be sent to external providers.
> External inference remains excluded from this authorization.

**Current status:** **SATISFIED for everything built so far** — no external provider call exists anywhere in this codebase; `DeterministicFakeAnswerGenerator`/`DeterministicFakeAnswerVerifier` remain the only shipped implementations, confirmed repeatedly throughout this engagement by direct grep for `process.env`/network primitives. Gate E's own text excludes external inference from the Stage 3 authorization entirely — it is not something Task 6E (or any task so far) has needed to satisfy against a real provider, because none has been authorized.

**Required evidence and unresolved dependencies before Gate E would need to be actively satisfied against a real integration:** the Third-Party AI Privacy decision (§B above) moving from DRAFT to formally approved; a specific, verified provider assessment (§C above); and a data-minimization implementation at the actual provider-call boundary, none of which exists yet because no such boundary exists yet.

This record does not waive or reinterpret Gate E; it remains exactly as stated, currently satisfied only because external inference has not yet been attempted.

---

## G. Learner-Facing Release Boundaries

**Already satisfied:**
- Server-side authentication, entitlement, and topic/document scope enforcement (independently reviewed, multiple times, across Stage 2 Gate 1 and Task 6C/6D/6E).
- Real, PostgreSQL-backed retrieval wired into the internal pipeline (Task 6E).
- Deterministic, provider-independent generation and verification with the post-review citation-integrity fix (Task 6D-B).
- Atomic, idempotent, fail-closed usage/budget accounting (Task 4, Stage 2 Gate 1, re-verified under Task 6E's longer `PROCESSING` window).
- Gate E (vacuously, by virtue of no external inference existing).

**Outstanding engineering work:**
- The 30-day retention/redaction job (§A).
- Whatever Gate D's future learner-facing review finds, once there is a real path to review.
- Provider integration engineering, if a provider is ever selected (§C) — net-new work, not yet started.
- A learner-facing UI/navigation path — does not exist today; Task 6E's own route remains internal-only.

**Product Owner decisions:**
- CMS-PO-017 §13 items 1/2 (provider/model, embedding provider/model).
- Numeric evaluation thresholds (§D) — currently only illustrative recommendations exist.
- Whether/how to formally approve the Third-Party AI Privacy decision (§B).
- Exact pilot course/topic IDs (§13 item 5, still unresolved and unaddressed by any task in this engagement so far).

**Security approvals:**
- Gate D's learner-facing-exposure review (§E) — not yet performed, cannot be performed against a path that doesn't exist yet.
- A provider-specific security review, if a provider is selected (§C).

**Privacy approvals:**
- Formal approval of the Third-Party AI Privacy decision, moving it out of DRAFT (§B).
- Gate E's active satisfaction once (and if) a real provider boundary is built (§F).

**Operational readiness requirements:**
- The retention/redaction job, operationally scheduled (§A).
- Whatever monitoring/alerting a real, cost-bearing external provider call would need — not yet designed, since no provider exists.

**Release authorization:** a separate, explicit Product Owner decision, not granted by this record, by Task 6E's acceptance, or by any prior record in this engagement.

**This record does not assume that completing Task 6E automatically makes the product release-ready.** It explicitly does not.

---

## Release-Gate Matrix

| Gate / requirement | Authoritative reference | Current status | Evidence | Remaining work | Approval required |
|---|---|---|---|---|---|
| Server-side authentication/entitlement | `CMS-PO-018-STAGE3-AUTH-001` Gate D | **SATISFIED** | `route.ts` statement order, independently re-verified in Task 6E Phase 6E-5 | None identified | None (already in force) |
| Topic/document scope enforcement | Gate D | **SATISFIED** | `resolveTopicDocumentScope`/`assertChunksWithinScope`, independently reviewed under Stage 2 Gate 1, Task 6C-B, Task 6D-B, Task 6E | None identified | None |
| CMS ancestor lifecycle/live-version enforcement | Gate D; `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001` | **SATISFIED** | `retrieveRelevantChunks()`, zero-diff since Task 6C-B's own review, re-confirmed in Task 6E | None identified | None |
| Internal retrieval integration | `CMS-PO-018-STAGE3-TASK6E-AUTH-001` | **SATISFIED** | `CMS_PO_018_STAGE3_TASK6E_IMPLEMENTATION_REPORT.md`; GO security review | None (internal scope) | None (accepted this task) |
| Provider-independent generation/verification | `CMS-PO-018-STAGE3-TASK6D-GENERATION-001` | **SATISFIED** | Task 6D-B acceptance + post-review fix | None identified | None |
| Usage/budget accounting (values) | CMS-PO-017-DEC-003/004 | **SATISFIED** | Approved figures (20/day, ₹500/month) implemented and tested | None identified | None |
| Usage/budget accounting (production storage tech) | CMS-PO-017-DEC-003 §9/§12.4 | **DEFERRED** | §9's own text: storage technology explicitly not selected | Select/confirm persistent accounting store technology (currently Postgres-backed, already in production use — this item may be largely moot in practice, but was never formally closed as a named decision) | Engineering confirmation, not necessarily a new PO decision |
| Idempotency/replay-after-expiry logic | Idempotency Replay and Retention Decision | **SATISFIED** | `idempotency.ts`'s `REPLAY_CONTENT_EXPIRED` path, confirmed directly | None identified | None |
| 30-day retention/redaction job (operational) | Idempotency Replay and Retention Decision §3 | **NOT SATISFIED** | Grep across `packages/`/`apps/`: schema column + comments only, no job | Build and schedule a job mirroring `webhookRetention.ts`'s existing pattern | Engineering work; no new PO decision needed (policy already approved) |
| Third-Party AI Privacy decision (formal approval) | `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` | **NOT SATISFIED** | Confirmed `DRAFT — PENDING FORMAL REVIEW` directly | Formal Product Owner review and approval | **Product Owner decision required** |
| LLM provider/model selection | CMS-PO-017 §13 item 1 | **NOT SATISFIED** | Confirmed unresolved directly | Provider evaluation and selection | **Product Owner decision required** |
| Embedding provider/model selection | CMS-PO-017 §13 item 2 | **NOT APPLICABLE (currently)** | Lexical retrieval (Option C) selected and implemented; no embedding model used | Only relevant if retrieval technology is revisited | **Product Owner decision required, only if reopened** |
| Numeric evaluation thresholds | `CMS-PO-018-STAGE3-TASK6D-GENERATION-001` Decision 12 | **DEFERRED** | Decision 12's own text: explicitly deferred pending a synthetic baseline | A real-provider evaluation baseline; this record offers illustrative, non-approved options (§D) | **Product Owner decision required** |
| Gate D — learner-facing-exposure security review | `CMS-PO-018-STAGE3-AUTH-001` Gate D | **PARTIALLY SATISFIED** | Task 6E's internal review covers the same substantive properties, but not against a learner-facing path, which doesn't exist yet | A fresh review once a real learner-facing path exists | Independent security review (not a PO decision per se, but PO must authorize the exposure being reviewed) |
| Gate E — privacy/external inference | `CMS-PO-018-STAGE3-AUTH-001` Gate E | **SATISFIED (vacuously — no external inference exists)** | Grep-confirmed zero network/provider code anywhere | Becomes actively relevant only once a provider is wired in | N/A until a provider exists |
| Learner-facing UI/navigation | — (not yet designed) | **NOT SATISFIED** | `route.ts`'s own header: "not linked from any learner-facing navigation" | Full UI/UX design and build — out of scope for every task in this engagement so far | **Product Owner decision required** (whether/how to build it) |
| Pilot course/topic IDs | CMS-PO-017 §13 item 5 | **NOT SATISFIED** | Confirmed unresolved, never addressed by any task in this engagement | Select specific pilot scope | **Product Owner decision required** |
| Release/rollout authorization | — | **BLOCKED** | Depends on every row above | All of the above | **Product Owner decision required** |

---

## Recommended Next-Stage Sequencing

**None of the following is started by this record.** Governance decisions are explicitly separated from engineering work.

### Workstream 1 — Retention/redaction implementation (engineering)
- **Objective:** close the gap identified in §A — implement and operationally schedule the 30-day answer-content narrowing job.
- **Dependencies:** none beyond Task 6E's already-accepted work; no new PO decision is needed, since the retention policy itself is already approved (Idempotency Replay and Retention Decision).
- **Exact scope:** a batched, idempotent job nulling `answer_text`/`citations` and setting `content_redacted_at` for `COMPLETED` rows past the 30-day cutoff, mirroring `packages/core-payments/src/webhookRetention.ts`'s design.
- **Likely affected files/components:** a new module in `packages/core-tutoring/src/` (the job logic) and `apps/worker/` (the scheduling/poll-loop wiring, mirroring `apps/worker/src/cmsCleanup/`).
- **Tests/evidence required:** unit tests for the pure redaction function; a real-Postgres integration test proving the cutoff boundary and idempotent re-run safety; a test proving a replay after redaction still returns the approved stable response.
- **Independent review requirement:** yes — this touches the same accounting/retention trust boundary this engagement has consistently treated as security-sensitive.
- **Product Owner decisions required:** none identified (the policy is already approved); flag if engineering discovers an ambiguity the approved decision didn't anticipate.
- **Acceptance criteria:** the 10 acceptance criteria already listed in the Idempotency Replay and Retention Decision §2 Decision 5.
- **Explicit exclusions:** no change to the 30-day figure itself; no change to what counts as "answer content" (`answer_text`/`citations` only).

### Workstream 2 — Third-Party AI Privacy decision formal review (governance)
- **Objective:** move `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` from DRAFT to a formally approved record.
- **Dependencies:** none technical; purely a Product Owner review-and-approval step.
- **Exact scope:** Product Owner reviews §§1-10 of the existing draft and either approves as-is, amends, or declines.
- **Likely affected files/components:** none (governance only).
- **Tests/evidence required:** none.
- **Independent review requirement:** not applicable — this is a policy decision, not an engineering change.
- **Product Owner decisions required:** this workstream *is* the decision.
- **Acceptance criteria:** a formally approved status line replacing "DRAFT — PENDING FORMAL REVIEW."
- **Explicit exclusions:** does not itself authorize any provider integration — that remains Workstream 3.

### Workstream 3 — Provider/model evaluation and selection (governance, then engineering)
- **Objective:** resolve CMS-PO-017 §13 items 1/2.
- **Dependencies:** Workstream 2 (the privacy decision should be settled before committing engineering effort to a provider only to discover the privacy terms don't support real-learner use).
- **Exact scope:** governance phase — evaluate candidate providers against the privacy decision's §5 requirements list; engineering phase (separate, later) — integrate the selected provider behind the existing `AnswerGenerator`/`AnswerVerifier` interfaces, which Task 6D-B's design already anticipates as provider-independent.
- **Likely affected files/components:** a new provider-backed `AnswerGenerator` implementation in `packages/core-tutoring/src/`; new credential/SDK dependencies; `packages/config/src/env.ts` for new secrets.
- **Tests/evidence required:** provider-specific integration tests (likely requiring a sandboxed/synthetic-data-only test mode, per Privacy Option B's own permitted-processing list); a dedicated adversarial/security review of the new network boundary.
- **Independent review requirement:** yes, mandatory and substantial — this introduces this engagement's first real external-network trust boundary.
- **Product Owner decisions required:** the provider/model selection itself; budget/cost-estimation sign-off once real pricing is known.
- **Acceptance criteria:** not yet defined; would need its own task-specific authorization, mirroring this engagement's Task 6D-B/6E pattern.
- **Explicit exclusions:** no real learner data until the privacy decision (Workstream 2) is formally approved and this provider's specific terms are verified against it.

### Workstream 4 — Numeric evaluation threshold approval (governance)
- **Objective:** resolve Task 6D-B Decision 12's deferred thresholds.
- **Dependencies:** ideally Workstream 3 (a real provider's own baseline performance informs realistic thresholds) — the illustrative options in §D above are offered without that baseline and are correspondingly uncertain.
- **Exact scope:** Product Owner reviews and either approves, amends, or defers further the illustrative thresholds in §D.
- **Likely affected files/components:** none directly; informs future evaluation-harness acceptance criteria.
- **Tests/evidence required:** a synthetic or real-provider evaluation run producing the actual metric values to compare against whatever threshold is chosen.
- **Independent review requirement:** not applicable.
- **Product Owner decisions required:** this workstream *is* the decision.
- **Acceptance criteria:** approved numeric thresholds recorded in a new governance file.
- **Explicit exclusions:** does not itself authorize a learner-facing rollout.

### Workstream 5 — Provider-independent evaluation improvements (engineering, conditional)
- **Objective:** only if Workstream 4 or Workstream 3 reveals that the current `syntheticEvaluation.test.ts` baseline is insufficient to measure the approved metrics meaningfully.
- **Dependencies:** Workstream 4's outcome.
- **Exact scope:** not yet defined — this is explicitly conditional, not assumed necessary.
- **Likely affected files/components:** `packages/core-tutoring/src/syntheticEvaluation.test.ts` or a new dedicated evaluation harness.
- **Tests/evidence required:** TBD.
- **Independent review requirement:** TBD.
- **Product Owner decisions required:** none unless this workstream's own scope needs defining later.
- **Acceptance criteria:** TBD.
- **Explicit exclusions:** not started by this record; may not be needed at all.

### Workstream 6 — Learner-facing security review (governance + security)
- **Objective:** satisfy Gate D's "before any learner-facing exposure" trigger (§E).
- **Dependencies:** a learner-facing UI/path must exist to review (depends on a Product Owner decision to build one — not yet made) and, if a provider exists by then, Workstream 3.
- **Exact scope:** a dedicated independent security review of the complete, real, exposed learner-facing request path — distinct from Task 6E's internal-scope review.
- **Likely affected files/components:** whatever the learner-facing UI/navigation ends up being (not yet designed).
- **Tests/evidence required:** end-to-end tests against the real exposed path; the same category of adversarial probing this engagement has used throughout.
- **Independent review requirement:** yes — this review itself.
- **Product Owner decisions required:** authorization to build the learner-facing path in the first place, and to proceed to this review.
- **Acceptance criteria:** GO verdict, per this engagement's established format, specifically against the exposed path.
- **Explicit exclusions:** this review itself does not constitute release authorization (Workstream 7).

### Workstream 7 — Final release authorization (governance)
- **Objective:** the explicit Product Owner decision to release, after every row in the Release-Gate Matrix above reads SATISFIED or is explicitly, knowingly accepted as a disclosed residual risk.
- **Dependencies:** Workstreams 1–6 (or an explicit Product Owner decision to accept a specific gap as a known, disclosed risk rather than closing it).
- **Exact scope:** a final governance record, in this engagement's established format, explicitly authorizing learner-facing release.
- **Likely affected files/components:** none directly; a governance record.
- **Tests/evidence required:** a final consolidated evidence package referencing every prior task's own reports.
- **Independent review requirement:** a final confirmation that no finding from any prior review remains unresolved.
- **Product Owner decisions required:** the release decision itself.
- **Acceptance criteria:** explicit written release authorization.
- **Explicit exclusions:** this record does not pre-approve this authorization in any way.

**None of these seven workstreams are combinable into a single implementation task without losing the distinction this record draws between governance decisions (2, 4, 6's authorization half, 7) and engineering work (1, 3's engineering half, 5, 6's review-execution half).** None is started here.

---

## Explicit Authorization Boundary

This record is read-only investigation and recommendation only. It authorizes nothing. No application code, test, migration, dependency, or configuration file was created or modified to produce it. No provider was selected, no SDK installed, no credential added, no external inference performed, no real learner data processed, no retention/accounting code written, and no Task 6F work begun. Every workstream in the sequencing section above requires its own, separate, explicit Product Owner authorization before any of it begins.

---

## Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-23 | Initial record. Read-only assessment of Stage 3's outstanding retention, privacy, provider, evaluation-threshold, and security-gate requirements, a release-gate matrix with sourced statuses, and a seven-workstream recommended sequence separating governance decisions from engineering work. No decision made; no work started. |

---

## Preservation Verification

- **No existing governance record's content was modified.** This record and its companion acceptance record are the only files this action created.
- **No application code, test fixture, schema, migration, dependency, or configuration file was created or modified.**
- **No commits, pushes, merges, or deployment actions were performed.**

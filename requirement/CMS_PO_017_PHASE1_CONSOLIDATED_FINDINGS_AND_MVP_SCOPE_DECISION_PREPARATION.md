# CMS-PO-017 Phase 1 Consolidated Findings & MVP Scope Decision Preparation

**Type:** Technical findings report + decision preparation — **Option A is APPROVED and Phase 2A is authorized; see §11 for the exact decision and boundary.** This document consolidates Phases 1, 1.1, 1.2, 1.3, and 1.4 (all executed under CMS-PO-017 §17a's bounded prototype authorization) and presents an MVP-scope choice for the Product Owner. **Everything in §§1-10 remains findings and recommendations, not decisions, except where §11 explicitly records an approval. This report does not authorize implementation beyond Phase 2A, and it does not alter CMS-PO-017's approved status or scope.**

**Evidence key:** 🟢 Measured (from the actual Phase 1-1.4 experiment reports) · 🟡 Observation/derived (computed here for comparability, not originally reported as such) · 🔵 Recommendation · ❓ Unresolved.

---

## 1. Evidence Reviewed

Source of truth for this report: the five Phase 1.x experiment final reports as delivered in this session (Phase 1, 1.1, 1.2, 1.3, 1.4), and `requirement/CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md` (approved). No prototype code, dataset, or prior result was re-run or altered to produce this report — all figures below are taken directly from those reports. Where a number required deriving (e.g. a unified "accuracy" figure for Phase 1, which did not originally report one in that form), it is marked 🟡 and the derivation is shown.

---

## 2. Consolidated Experiment Results

| Phase | Method | Accuracy | False-answer rate | False-refusal rate | Main finding |
|---|---|---:|---:|---:|---|
| 1 | Local retrieval (PyMuPDF + TF-IDF/BM25, no groundedness logic) | 🟡 60.9% (derived: 14 correct top-1 answers + 0 correct refusals, of 23) | 🟢 100% (7/7) | 🟢 0% (never refuses) | 87.5% top-1 / 100% top-3 page accuracy on answerable questions, but confidently answers every unsupported question — the finding that motivated the whole 1.x chain |
| 1.1 | Groundedness detection (best variant: raw-gap margin, "2b") | 🟢 78.3% | 🟢 0.0% | 🟢 31.25% | Eliminates false answers entirely, at the cost of refusing ~a third of answerable questions, concentrated on multi-passage synthesis |
| 1.2 | Selective Top-3 aggregation (margin + pooled-coverage rescue for the refused subset) | 🟢 82.6% | 🟢 0.0% | 🟢 25.0% | Recovers `ot-05` safely; `pl-05` stays unrecovered — its coverage score sits just below the `pl-04` lookalike's |
| 1.3 | Query classification + wider retrieval (Top-5/Top-8) | 🟢 78.3% (regression) | 🟢 0.0% | 🟢 31.25% | **NO-GO.** Widening the window lets `pl-04`'s coverage score overtake `pl-05`'s, making safe rescue infeasible; *loses* the `ot-05` recovery Phase 1.2 already had |
| 1.4 | Query decomposition (gated, additive to 1.2) | 🟢 82.6% (unchanged from 1.2) | 🟢 0.0% | 🟢 25.0% (unchanged from 1.2) | Safely diagnoses `pl-05`'s failure as a **vocabulary mismatch** (not "evidence spread across pages" as 1.2/1.3 assumed) but still cannot recover it; `ot-05` preserved; `pl-04` never decomposed (protected by construction) |

**Best-performing validated approach:** Phase 1.2's selective Top-3 routing, with Phase 1.4's gated decomposition as an additive layer (identical metrics, strictly more diagnostic information). **No regression was observed on the current 23-question benchmark. The small sample (23 questions, 2 documents) does not establish zero risk for this addition at scale.** Together these form "the validated baseline" referenced in §3.

**Approaches rejected and why:** Phase 1.3 (query classification + Top-5/Top-8 widening) — explicit NO-GO. It regressed accuracy, lost a previously-working recovery, and did not achieve its goal, because widening the evidence window helps the `pl-04` lookalike's score rise faster than the true target's.

**Reproducibility evidence:** 🟢 Every phase (1.1 through 1.4) reported bit-identical results across at least two independent full reruns of its classification/decision logic. Phase 1 itself did not report a repeated-run reproducibility check (it was a baseline measurement, not a classifier comparison) — noted as a minor gap, not a concern, since later phases' reproducibility checks implicitly cover the same underlying retrieval code.

**Dataset limitations (🟢 stated across multiple phases, not new here):** 23 questions total (16 answerable, 7 unanswerable), 2 PDFs only (8 pages + 3 pages), binary `has_answer` label with no true 4-way (fully/partially/insufficient/unsupported) ground truth, every threshold calibrated on this same small set (n=7 unanswerable examples) — explicit overfitting risk flagged in every phase from 1.1 onward.

**Known failure cases:** see the failure taxonomy in §4.

---

## 3. Validated Retrieval Baseline (Phase 1.2 + Phase 1.4)

**This is an experimental prototype, not production-ready software.** It has not been integrated with ACOS, has not been tested beyond 23 hand-built questions against 2 documents, runs on an old system Python (3.9.6), and has one identified, unresolved failure category (§4). It demonstrates technical feasibility of the retrieval approach; it does not demonstrate production readiness.

**Retrieval flow:**
1. PDF parsed with page-level text extraction (PyMuPDF).
2. Page-aware chunking (~700 characters, 120-character overlap; a chunk never spans two source pages, so every chunk has one unambiguous source page).
3. Index built with both TF-IDF/cosine and BM25 scoring over the chunk set.
4. **Document allow-list enforcement:** retrieval is scoped to an explicit `allowed_doc_ids` set passed by the caller — tested directly (cross-topic-leakage prevention test, passing in Phase 1's test suite) as the mechanism a real Gateway would use to enforce topic-scoped document access.
5. Top-3 passages retrieved for the question.

**Evidence sufficiency / no-answer handling (the groundedness layer, Phase 1.1 → 1.2 → 1.4):**
- Primary signal: the raw margin between the top-1 and top-2 retrieval scores (Phase 1.1's "Approach 2b"). A question with no real answer in the document tends to produce several near-tied, mediocre scores rather than one that stands out.
- For the subset the margin signal refuses, a **pooled Top-3 coverage rescue** is applied (Phase 1.2): the fraction of the question's meaningful terms found across the pooled top-3 passages, checked against a threshold calibrated to never flip a genuinely unsupported question to "answerable."
- For compound/multi-part questions in that same refused subset (Phase 1.4), the question is first decomposed into independently-resolvable sub-questions (detected via repeated structured entities, e.g. "Task 03"/"Task 08"); each sub-question runs the identical margin + rescue-coverage check; the overall question is accepted only if **every** sub-question passes, and rejected otherwise.
- There is a distinct, explicit "no answer found" state at every stage — the system never silently falls back to an unrestricted answer. (No LLM exists anywhere in Phases 1-1.4, so there is no generative fallback to guard against yet; this property will need re-verifying once/if a generation layer is added under Option B.)

**Source-page traceability:** every retrieved chunk carries its originating page number; dedicated tests confirm page-number preservation through parsing, chunking, and retrieval in every phase.

---

## 4. Failure Taxonomy

| Failure category | Status | Detail |
|---|---|---|
| Unsupported questions (7 total) | **Mitigated on current benchmark** | 0% false-answer rate was observed on the seven unsupported questions in the current 23-question benchmark, maintained from Phase 1.1 onward (Phase 1's naive baseline: 100%). **This is not a general guarantee** — it has not been tested against a larger or more varied set of unsupported questions |
| Lookalike terminology (`pl-04`) | **Incidentally handled, not robustly mitigated** | Protected in 1.2 by a coverage-score ordering that happens to hold at k=3 (0.714 vs. `pl-05`'s 0.688) but **breaks at wider k** (Phase 1.3: jumps to 1.0 at k=5/8); protected in 1.4 by never being decomposed (only 1 structured entity). No single designed mechanism guarantees this across all method variants tried — it has held in every *recommended* configuration, but not in every configuration *tested* |
| Multi-passage synthesis — `ot-05` | **Mitigated** | Reliably recovered by the Top-3 pooled-coverage rescue since Phase 1.2; confirmed stable (not regressed) through Phases 1.3's control and 1.4 |
| Multi-passage synthesis — `pl-05` | **Unresolved** | Failed recovery across 4 independently different method attempts: Phase 1.1 (margin alone), Phase 1.2 (Top-3 rescue), Phase 1.3 (wider windows — made it worse), Phase 1.4 (decomposition — correctly diagnosed the cause but still couldn't close it) |
| Vocabulary mismatch | **Unresolved; newly diagnosed (Phase 1.4)** | `pl-05`'s own phrasing shares only ~50-56% of terms with its source pages' actual wording, capping coverage regardless of how the question is split or how wide the retrieval window is. This is the class of problem semantic/embedding retrieval (Option B, §5) exists to address — no lexical method tested here closes it |
| Partial support (`ot-06`) | **Only incidentally handled** | Classified "unanswerable" consistently across all phases, but by accident of threshold placement (its coverage score happens to fall below whatever cutoff each method picked), not by a designed 3-way or 4-way decision. The dataset itself has no true partial-support ground truth — Phase 1.1 proposed (but did not create) candidate labels: `partial_evidence_deferred`, `partial_evidence_incomplete`, `no_evidence_topic_absent` |
| False refusals | **Present, acknowledged cost** | 25-31.25% depending on method — an explicit trade-off of the conservative no-answer boundary, concentrated specifically on multi-passage/synthesis-type questions, not spread randomly across question types. **Topic selection (excluding `pl-05`-style topics) is not by itself a reliable fix** — the false-refusal rate observed is specific to the 23 questions tested, and any candidate MVP topic must be evaluated against its own representative question set before acceptance, not assumed safe by category alone (see §8, Phase 2A) |
| False answers | **Eliminated in every recommended configuration, on the current benchmark** | 100% in Phase 1's naive baseline → 0% in every variant from Phase 1.1 onward that this report recommends adopting. **This describes observed results on 23 questions, not a general guarantee against future false answers** |

---

## 5. MVP Scope — Two Options

### Option A: Constrained Document-Grounded MVP

Use the validated Phase 1.2 + 1.4 baseline as-is, with explicit scope limits:
- Direct factual and single-passage questions: strong, 🟢 measured 87.5% top-1 / 100% top-3 page accuracy on this dataset.
- Bounded multi-passage questions (`ot-05`-style, evidence concentrated within a small page range): supported by the validated rescue mechanism.
- Wide-vocabulary-gap / widely-distributed synthesis questions (`pl-05`-style): **explicitly excluded or flagged as a known limitation** — either by scoping MVP topics to avoid requiring this kind of synthesis, or by accepting the false-refusal rate on this narrow category as a visible, honest "can't find a clear answer" response rather than a wrong one. **Scoping topics by category alone is not sufficient** — each candidate topic requires its own representative-question evaluation (see §8, Phase 2A) before acceptance, since the 25-31% false-refusal rate reported here was measured on one specific 23-question set and may differ per topic/document.
- Explicit refusal + source-page references: already implemented and tested.

**Learner experience:** occasionally and visibly says "I can't find a clear answer in this topic's material" on complex multi-part questions, even when a human could piece together an answer — a known, bounded limitation. Zero false-answer classifications were observed across the tested 23-question benchmark. **This does not establish zero hallucination risk or guarantee that future generated answers will remain grounded** — no LLM generation was tested in Phases 1-1.4; retrieval-only output was evaluated.

**Implementation complexity:** low — no new infrastructure, no LLM/embedding provider integration, no new paid dependency; extends the existing isolated Python prototype into a real (but still to-be-scoped) service behind ACOS's planned AI Gateway.

**Cost:** 🟢 ~$0 incremental was measured for the local retrieval experiments themselves (sub-millisecond latency, no external API calls, Phases 1-1.4 only). **This figure does not include future hosting, infrastructure, operations, ACOS integration, or ongoing maintenance costs for a production service** — none of those were measured or estimated in Phases 1-1.4.

**Risk:** low security/privacy risk (no learner data or document content leaves ACOS infrastructure under this option); moderate product-perception risk (visible refusals on some legitimate complex questions) — bounded and known, not open-ended.

### Option B: Semantic Groundedness Enhancement (future)

A future architecture that may use: semantic/embedding-based retrieval, query paraphrasing, model-based groundedness verification (e.g. an LLM-as-judge or NLI-style check), and genuine multi-passage evidence synthesis.

**Additional requirements this would introduce** (none decided here):
- ❓ An embedding provider and/or LLM provider — unresolved, per CMS-PO-017 §13. This report does not select or implement one.
- ❓ Privacy disclosure and user consent for sending learner questions and topic-document content to a third-party provider — unresolved, per CMS-PO-017 §7.9/§13.
- Latency: a round-trip to an external model is materially slower (likely hundreds of milliseconds to seconds) than the sub-millisecond local retrieval measured in Phases 1-1.4.
- Cost: per-query provider spend, previously bounded only as illustrative, assumption-driven ranges in the Phase 0 feasibility report — not re-estimated here since no provider decision exists yet.
- A materially larger evaluation burden: testing a generative system for hallucination/groundedness is a different (and larger) QA problem than testing retrieval accuracy, which is all Phases 1-1.4 have measured.
- New security considerations: secrets management for any provider API key (CMS-PO-017 §7.7 already prohibits DeepTutor's own mutable-JSON-secrets anti-pattern; a provider key would need ACOS's existing env-var approach instead), and potential prompt-injection surface via document content once a generative step exists.

**This report does not select or implement an LLM/embedding provider or any part of Option B.** All of §13's unresolved items remain unresolved regardless of which option the Product Owner eventually chooses.

---

## 6. Recommendation

🔵 **Recommend Option A for the MVP.** Rationale:
- **Learner trust / false-answer risk:** zero false-answer classifications were observed across the tested 23-question benchmark in every recommended configuration, directly addressing CMS-PO-017 §8's grounding requirements. **This does not establish zero hallucination risk or guarantee that future generated answers will remain grounded** — no LLM generation was tested in Phases 1-1.4; this is a retrieval-only measurement.
- **False-refusal experience:** non-zero (~25% on the tested benchmark) and concentrated on a narrow, identifiable question category (wide-vocabulary-gap multi-passage synthesis). **Topic/content selection alone is not a reliable guarantee of eliminating false refusals on a different topic or document** — each candidate MVP topic requires its own evaluation against a representative question set (§8, Phase 2A) before acceptance.
- **Engineering complexity for a solo developer:** lowest — no new provider integration, no new dependency class, builds directly on validated, tested, reproducible work already done.
- **Operating cost:** ~$0 incremental was measured for the local retrieval experiments themselves. This excludes future hosting, infrastructure, operations, integration, and maintenance costs for an actual production service, none of which were measured or estimated.
- **Privacy:** no learner data or document content leaves ACOS infrastructure under Option A — sidesteps CMS-PO-017 §13's unresolved third-party-data question entirely for the MVP.
- **Maintainability:** a handful of small, mature, local libraries (confirmed low-maintenance footprint in Phase 1's technical-footprint findings).
- **Ability to expand later without architectural rework:** Phase 1.4's gated-decomposition design is additive (it only ever rescues what the base pipeline already refused, never overrides a confident answer), and no regression from this addition was observed on the current benchmark. **The small sample does not establish that this additive pattern will hold with zero risk at a larger scale or for a future Option B groundedness layer** — that would need its own evaluation when/if attempted.

**This is a recommendation, not a decision.** The Product Owner decides between Option A and Option B (or a phased combination) — see §7 for what remains open either way.

---

## 7. Outstanding Product Owner Decisions (reconciled with CMS-PO-017 §13)

None of the following were resolved by this report or by Phases 1-1.4. All remain exactly as open as CMS-PO-017 left them:

- ❓ LLM provider/model — unresolved (moot for Option A; required for Option B).
- ❓ Embedding provider/model — unresolved (moot for Option A; required for Option B).
- ❓ Per-user question limit (daily or otherwise) — unresolved; a cap mechanism is still required before any public access regardless of option chosen.
- ❓ Monthly AI spend ceiling / pilot budget — unresolved (would be ~$0-relevant for Option A, materially relevant for Option B).
- ❓ Whether learner questions/document context may be sent to third-party AI providers, and under what privacy disclosure — unresolved; **irrelevant for Option A** (nothing leaves ACOS infrastructure), **required before any Option B work begins**.
- ❓ Exact retrieval technology/dependency selection for a production build (Phases 1-1.4 validated the *approach*, TF-IDF/BM25/margin/coverage/decomposition, in an isolated prototype — a production implementation still needs its own authorization).
- ❓ Whether re-ingestion on document replace/archive is synchronous or asynchronous.
- ❓ Production deployment infrastructure for the retrieval service.
- ❓ Exact pilot course and topic IDs, **newly relevant under Option A specifically**: which topics are "bounded enough" to avoid `pl-05`-style wide-vocabulary-gap synthesis questions is itself an unresolved scoping question, not yet defined by any existing record.

---

## 8. Proposed Next-Phase Boundary (not authorized by this report)

🔵 Proposed, contingent on the Product Owner's §6 choice. The stages below are deliberately separated — each requires its own explicit authorization, and reaching one does not imply the next is already authorized.

### Phase 2A — MVP Topic-Scope Validation (documentation/evaluation only, no ACOS integration)

- **Objective:** evaluate candidate Plus topics against the validated Phase 1.2+1.4 approach, on an evaluation dataset **expanded beyond the current 23 questions**, to define concrete topic-scoping and question-type acceptance criteria before any topic is accepted into the MVP.
- **Scope:** for each candidate topic/document, build a representative question set (direct factual, single-passage, bounded multi-passage, vocabulary-mismatch, lookalike-terminology, unsupported, and partial-support question types — the same categories exercised in Phases 1-1.4) and run it through the existing isolated prototype.
- **Deliverables:** per-topic evaluation results; written topic-scoping and acceptance criteria (e.g. a maximum acceptable false-refusal rate, and explicit exclusion of topics whose content produces `pl-05`-style wide-vocabulary-gap questions at an unacceptable rate).
- **Explicitly excluded:** no ACOS source changes, no new API endpoint, no database changes, no learner-facing functionality of any kind. This remains an isolated-prototype evaluation exercise, same as Phases 1-1.4.
- **Required PO decisions before this phase starts:** confirmation of Option A as the chosen direction (or a decision to run this in parallel with Option B research); candidate topic list to evaluate.

### Phase 2B — Internal Integration Spike (requires separate explicit authorization)

**A test endpoint is still an ACOS integration and must not be treated as automatically authorized by Phase 2A's completion.** Before this phase starts, it must separately define:
- The exact API endpoint(s) and the exact files permitted to change.
- Authentication and entitlement enforcement (reusing ACOS's existing `requireUser`/entitlement gate, not a new mechanism).
- Document allow-list enforcement, carried through from the isolated prototype into the real integration.
- Internal-only access restrictions (who can reach this endpoint, and how that is enforced).
- Logging and error handling.
- Deployment and rollback boundaries.
- Security and cross-topic isolation tests, run against the real ACOS integration, not just the isolated prototype.
- **Required PO decisions before this phase starts:** everything Phase 2A produces, plus the per-user question cap and usage-tracking mechanism from CMS-PO-017 §9, plus explicit sign-off on the exact scope above.

### Learner Pilot (requires separate release authorization)

Requires its own explicit release authorization, granted only after all of the following are true:
- Usage limits and tracking (CMS-PO-017 §9) are implemented and verified, not merely designed.
- Security and privacy requirements (CMS-PO-017 §7) are satisfied and verified against the real integration.
- Phase 2A's and Phase 2B's acceptance criteria have passed.
- Internal testing (Phase 2B) is complete.
- The Product Owner explicitly approves learner exposure.

**If Option B is selected instead of (or in addition to) Option A, as a later phase:**
- **Objective:** a small, separately-authorized provider-evaluation research task (no implementation) comparing 2-3 candidate embedding/LLM providers against an expanded benchmark, evaluating accuracy, latency, cost, and privacy posture — explicitly not selecting or integrating a provider within that task either.
- **Required PO decisions before that phase starts:** the full §7 list, since Option B cannot proceed without them.

This report does not begin any of these phases.

---

## 9. Governance Compliance

- CMS-PO-017 remains approved, unaltered, and is not superseded by this document.
- This document is itself **PROPOSED, PENDING PRODUCT OWNER APPROVAL** — it is not a new approved PO decision.
- No file under `apps/web`, `apps/worker`, or `packages/*` was touched by this task.
- No database change, API route, AI Gateway, UI, authentication, or entitlement change was made.
- No provider API call, paid service, or deployment occurred.
- No commit or push was made.
- The Phase 1-1.4 prototype and its experiment results were read, not modified.
- All pre-existing uncommitted work in the repository was left untouched (verified via `git status` before and after this task).

---

## 10. Executive Summary

**Overall recommendation: GO WITH CONDITIONS** — proceed toward Option A (Constrained Document-Grounded MVP) as the recommended direction, conditioned on (a) the Product Owner explicitly choosing between Option A and Option B in §6/§7, (b) each candidate pilot topic passing its own Phase 2A evaluation against a representative question set — not being assumed safe by category or by analogy to the 23-question benchmark — before it is finalized, and (c) resolving the per-user usage-cap/tracking item in CMS-PO-017 §9 before any Phase 2B internal-test endpoint is allowed to become learner-facing. All findings in this report describe measured results on a 23-question, 2-document benchmark; none of them are general guarantees. No implementation is authorized by this report; Phase 2A, Phase 2B, and the Learner Pilot stage in §8 each require their own separate, explicit Product Owner authorization, in that order.

**Update:** condition (a) above is now resolved — the Product Owner has approved Option A and authorized Phase 2A. See §11 for the recorded decision and its exact boundary. Conditions (b) and (c) remain open and are exactly what Phase 2A (and, later, Phase 2B) exist to satisfy.

---

## 11. Product Owner Decision — Option A Approved, Phase 2A Authorized

**Status: APPROVED** (recorded 2026-11-19, in-session instruction: "I approve Option A — Constrained Document-Grounded MVP as the selected MVP direction under CMS-PO-017").

### 11.1 Decision

- **Decision:** Option A — Constrained Document-Grounded MVP (§5) is the selected MVP direction under CMS-PO-017.
- **Status:** APPROVED.
- **Basis:** the consolidated Phase 1-1.4 experimental findings in §§2-4 of this report.
- **Rationale (Product Owner's own stated basis):** Option A provides the safer, narrower starting point. The recommended Phase 1.2 baseline, with Phase 1.4's gated decomposition, is retained — subject to further validation, not as a closed, finished mechanism.
- **Limitations (explicitly carried forward, not superseded by this approval):** the current 23-question benchmark is insufficient to establish production readiness. False refusals, vocabulary mismatch (`pl-05`), and lookalike-terminology questions (`pl-04`) remain open concerns per §4's failure taxonomy. No LLM answer generation has been tested at any point in Phases 1-1.4. **This decision does not claim zero hallucination risk** — see §5/§6's qualified language, which this approval does not alter.

This decision selects a direction; it does not resolve any item in §7, does not change any measurement in §2-§4, and does not modify CMS-PO-017 itself.

### 11.2 Phase 2A — Authorized

**Phase 2A — MVP Topic-Scope Validation (§8) is authorized to begin**, limited to exactly this permitted work:
- Evaluate candidate Plus course topics using existing course PDFs.
- Expand the evaluation benchmark beyond the current 23 questions.
- Evaluate answerable, unsupported, partial-support, synthesis, vocabulary-mismatch, and lookalike-terminology question types, per topic.
- Measure false-answer and false-refusal rates **separately for each topic** (not pooled into a single aggregate figure).
- Define measurable topic acceptance criteria.
- Produce a Phase 2A findings report and recommendation.

### 11.3 Explicitly NOT Authorized by This Decision

This approval does **not** authorize any of the following. Each requires its own separate, explicit approval:
- Phase 2B or any ACOS integration of any kind.
- Any API endpoint, UI change, database migration, or schema change.
- Implementation or deployment of the Python retrieval service.
- Selection or integration of any LLM or embedding provider.
- Any new dependency or infrastructure.
- Any change to authentication, entitlement, or document-access logic.
- Learner-facing access or a public pilot of any kind.
- Any commit or push.

Phase 2B and the Learner Pilot stage (§8) each require their own separate, explicit Product Owner approval, granted independently of this one.

### 11.4 Governance Preserved

- CMS-PO-017 itself is not modified by this decision.
- None of CMS-PO-017 §13's outstanding provider, budget, privacy, usage-cap, or infrastructure decisions are resolved by this approval.
- No course/topic ID or acceptance threshold is invented here — Phase 2A's own job (§11.2) is to produce those, not this decision.
- All Phase 1-1.4 measurements and findings in §§2-4 are unchanged by this approval.
- No file outside this consolidated findings document was modified to record this decision.

**Execution boundary:** this decision records authorization only. Phase 2A execution does not begin under this record — it begins only when the Product Owner issues a separate, subsequent task instruction to start it.

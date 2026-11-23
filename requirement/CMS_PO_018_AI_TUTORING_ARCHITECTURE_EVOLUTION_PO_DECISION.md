# CMS-PO-018 — Product Owner Decision Record
## AI Tutoring Architecture Evolution: From Retrieval-Only to LLM-Grounded Generation

**Decision ID:** CMS-PO-018 (unchanged — no new decision ID invented for this update)
**Status: SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW.** The Product Owner has selected **Architecture Option B — Adopt LLM-Grounded Generation, with Conditions** (recorded 2026-11-19). This selection is subject to the 12 mandatory conditions in §12a and does **not** authorize Stage 2 implementation — see §11/§13. This record originally closed the governance gap identified in `CMS_PO_017_REMAINING_DECISIONS_CLOSURE_PLAN.md` §0/§5.1 (the Phase 1 Consolidated Findings document's own §11 formally approved an "Option A" — constrained, retrieval-only MVP — direction that subsequent experimentation invalidated, without any record ever formally updating that approval); that evidentiary content (§§2-11) is preserved unchanged below. Architecture Options A and C remain fully documented in §5 as considered alternatives that were **not** selected — they are preserved, not deleted.

**Label discipline (carried forward from `CMS_PO_017_REMAINING_DECISIONS_CLOSURE_PLAN.md`, maintained throughout this record — three unrelated "Option" label systems exist in this project and must never be conflated):**
- **CMS-PO-017 §2/§3 integration-strategy options (A/B/C/D)** — how to approach reusing DeepTutor's capabilities. **Option D (selective reuse) is APPROVED and unaffected by this record.**
- **Phase 1 Consolidated Findings §5/§6/§11 MVP-scope options (A/B)** — Option A = constrained retrieval-only MVP (approved 2026-11-19, now evidentially superseded — this is the gap this record addresses); Option B = "Semantic Groundedness Enhancement," the label that foreshadowed what the LLM-based approach became.
- **Third-Party AI Data Privacy options (A/B/C)** — how much learner data may leave ACOS. **Option B (Restricted External Processing) is the current interim policy, status DRAFT — PENDING FORMAL REVIEW, and is wholly unaffected by this record.**
- **This record's own architecture options** are referred to throughout as **Architecture Option A / Architecture Option B / Architecture Option C** (always with the "Architecture" qualifier) to avoid any ambiguity with the three label systems above.

---

## 1. Decision ID and Status

**CMS-PO-018.** SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW. **Selected: Architecture Option B — Adopt LLM-Grounded Generation, with Conditions** (recorded 2026-11-19). See §12 for the completed selection field and §12a for the mandatory conditions attached to this selection. The architecture is **not** described as production-ready — see §12a's distinction between experimentally-demonstrated capabilities and proposed requirements still needing validation. Architecture Options A and C remain documented in §5 as considered alternatives, not selected.

---

## 2. Background and Original Approved Architecture

CMS-PO-017 approved **integration-strategy Option D** (selectively reuse DeepTutor-derived retrieval libraries inside an ACOS-owned service; ACOS remains authoritative for auth, entitlements, CMS, and the AI Gateway). That remains approved and is not reopened here.

Within that direction, the Phase 1 Consolidated Findings document's **§11** recorded a formal Product Owner decision: **"Option A — Constrained Document-Grounded MVP — APPROVED, Phase 2A Authorized"** (2026-11-19). That MVP-scope option was a **retrieval-only** architecture: lexical (TF-IDF/BM25) passage retrieval, a margin/coverage-based "evidence sufficiency" heuristic, gated query decomposition, and an explicit no-answer refusal state — with no LLM generation anywhere in the pipeline. It was selected because, at the time, it had zero measured false answers, no new provider dependency, and no privacy exposure (nothing left ACOS infrastructure).

Phase 2A was authorized on that basis to validate candidate topics against this retrieval-only baseline at larger scale.

---

## 3. Experimental Evidence

Every phase below is read directly from its own report (not summarized from memory). "Measured" figures are exact; no figure here is presented as a production guarantee.

| Phase | Method tested | Dataset / sample size | Measured results | Acceptance criteria | GO/NO-GO | Limitations / unresolved risk |
|---|---|---|---|---|---|---|
| **Phase 1 (1.0-1.4)** | Lexical retrieval (PyMuPDF + TF-IDF/BM25) → margin-based sufficiency (1.1) → Top-3 pooled-coverage rescue (1.2) → gated query decomposition (1.4) | 23 hand-built questions, 2 synthetic-scale documents (8pp + 3pp, real ACOS Plus content) | Best configuration (1.2+1.4): 0.0% false-answer, 25.0% false-refusal, 82.6% accuracy | Internal design targets, not yet formalized as acceptance gates | Validated-as-baseline (not GO/NO-GO scored against formal gates) | 23-question/2-document sample is small; one case (`pl-05`) never recovered across 4 independent method attempts; thresholds calibrated on this same small set (explicit overfitting risk, disclosed in every subsequent phase) |
| **Phase 2A** | Same Phase 1.2+1.4 pipeline, unmodified, evaluated against 5 real candidate topics on an independently-authored 114-question set | 114 questions, 5 real ACOS Plus topics (6th deferred) | **All 5 topics FAIL** the frozen acceptance criteria; false-refusal 20-67% (gate: ≤15%); false answers on 2 of 5 topics (gate: 0) | 0% false-answer, ≤15% false-refusal, ≥95% evidence/citation correctness, 0 cross-topic leakage | **Experimental failure against formal gates, not a "NO-GO" verdict per se** — report's own recommendation was a scoped recalibration experiment, not rejection | Thresholds calibrated on the 23-question set did not generalize to 114 real questions; cross-topic isolation held perfectly (0 leaks) even as sufficiency classification failed |
| **Phase 2A.1** | Recalibrated lexical margin/coverage thresholds (3 variants), fit on the 114-question set, tested on a fresh 34-question held-out set | 114 calibration + 34 independently-authored held-out | **0 of 20 (approach × topic) combinations met all 4 gates.** Every zero-false-answer configuration refused 80-100% of answerable questions | Same 4 gates as Phase 2A | **NO-GO** for lexical/threshold-based retrieval as a method family | Root cause quantified, not assumed: 93 of 94 answerable calibration questions scored *below* the single worst false-answer case — a feature-expressiveness limit, not a tuning gap |
| **Phase 2B.1** | Local semantic embeddings (`all-MiniLM-L6-v2`) + score-threshold sufficiency, and hybrid (semantic + lexical coverage) | Same calibration/held-out structure as 2A.1, plus a fresh 19-question held-out set | Best hybrid candidate: 0% FA / 78.7% FR on calibration, but **failed the hard zero-false-answer gate on held-out** (1 false answer) | Same 4 gates | **NO-GO**, scoped specifically to simple local-embedding + threshold classification (does not foreclose semantic retrieval's *relevance* value, or Architecture Option B generally) | Explicitly did not execute grounded generation/verification (Stage 3) — flagged as the more promising unexplored direction even within this NO-GO report |
| **Phase 2B.2** | Cross-encoder reranking (`cross-encoder/ms-marco-MiniLM-L-6-v2`) on top of lexical/semantic/hybrid candidate generators | Fresh 25-question zero-overlap held-out set | **Best retrieval method tested to that point: 64.0% held-out accuracy** (vs. 42.1% lexical, 47.4% hybrid) — but still 14.3% FA / 44.4% FR, both outside gates | Same 4 gates | **NO-GO** for cross-encoder reranking as a standalone fix; explicit recommendation to move to model-based groundedness, not further retrieval tuning | Relevance is now close to solved; sufficiency classification is not solved by any non-neural method tried across 3 independent method families |
| **Phase 2B.3 / 2B.3A (LLM-based)** | LLM-based evidence-sufficiency classification + grounded generation + same-model independent verification (`gemini-3.5-flash-lite`), fully offline design in 2B.3, then a bounded live validation (2 calls) and a full synthetic evaluation (42 calls total, ₹3.38 spent) in 2B.3A | 20-question frozen synthetic dataset (Version 1), later reassessed to Version 2 under an approved evidence-sufficiency clarification (CMS-PO-017 §17) | **Version 2 (current): 100% overall accuracy, 0% false-answer, 0% false-refusal on 15 scored cases** (5 of 20 cases untested — hit a free-tier rate-limit compliance issue during the live run, since resolved) | Same 4 gates (adapted: sufficiency/generation/verification measured separately) | **The only positive result in this entire research line** | Synthetic-only data (Privacy Option B currently prohibits real-Plus-PDF testing); small sample (15 scored cases); same-model self-verification found a concrete verifier miss and one structural error during the run (disclosed, not hidden); a mid-run free-tier billing-compliance gap was found and resolved, itself evidence of how easily a production assumption can be wrong without direct verification |
| **Stage 1 / Stage 1.1 (security, not retrieval-method research)** | Server-side topic→document allow-list enforcement, implemented and tested as an isolated prototype; independently reviewed twice | 23 adversarial tests (Stage 1) + 11 regression tests (Stage 1.1) | Stage 1: 22/23 passed (1 correctly skipped as untestable against a static prototype). Stage 1.1: 33/34 passed (1 same skip), closing one Important finding (a forgeable scope object) that the Stage 1 independent review found | N/A (security correctness, not an accuracy gate) | **Zero Critical, zero Important findings after the Stage 1.1 independent review** (the reviewer reproduced the original exploit themselves and confirmed it closed) | This is a Python prototype-only mechanism; it is **explicitly not a production security boundary** — see §4 below |

**Explicit statement, per this task's own instruction:** none of the above constitutes a production guarantee. Every positive result (Phase 2B.3/2B.3A, Stage 1/1.1) was measured on synthetic data, small samples, or an isolated prototype, under Privacy Option B's current restriction. Real-Plus-PDF performance has never been measured for the LLM-based approach.

---

## 4. Problem Statement

CMS-PO-017 §13 remains unresolved on "exact retrieval technology/dependency selection," and the Phase 1 §11 "Option A" MVP-scope approval was for a retrieval-only architecture that four independent method families (lexical, lexical-recalibrated, semantic/hybrid, cross-encoder-reranked) have since failed against formal acceptance gates at realistic scale. The only approach with a positive result — LLM-based sufficiency classification, grounded generation, and verification — was never formally proposed as a replacement MVP-scope decision. The project has, in practice, been operating under this unratified pivot since Phase 2B.3. This record exists to make that pivot an explicit, reviewable Product Owner decision rather than leaving it implicit.

---

## 5. Architecture Options

### Architecture Option A — Retain Retrieval-Only Architecture

Continue with the Phase 1 §11-approved lexical/retrieval-only design as the production MVP architecture.

**Honest framing, per this task's explicit instruction:** "retain" does not mean "retrieval-only is untested" — it means **accepting that no retrieval-only method tested (lexical, recalibrated-lexical, semantic/hybrid, cross-encoder-reranked) has met the formal acceptance gates (0% FA / ≤15% FR) at realistic scale.** The best retrieval-only result (Phase 2B.2's cross-encoder reranking) reached 64% accuracy with 14.3% FA / 44.4% FR — both outside the gate.

| Dimension | Assessment |
|---|---|
| Groundedness / false-answer risk | No tested retrieval-only variant meets the 0%-false-answer gate on held-out data at scale (Phase 2A.1/2B.1/2B.2 all NO-GO) |
| False-refusal risk | High (44-67% on held-out sets, depending on method) if a method is forced to zero-false-answer |
| Security complexity | Lowest — no external provider, no new data-flow privacy question at all |
| Operational cost | ~$0 (fully local, no API calls) |
| Implementation complexity | Lowest, but would require accepting a materially worse learner experience than Architecture Option B's measured (synthetic) results |
| Evidence maturity | Most mature by volume of testing (4 method families), but every one of them failed its own formal gate |
| Product functionality | Would need to either accept high refusal rates or narrow MVP scope so aggressively (very simple, single-fact topics only) that the product's usefulness is materially reduced |

### Architecture Option B — Adopt LLM-Grounded Generation

Formally adopt the Phase 2B.3/2B.3A architecture: evidence-sufficiency classification → grounded generation (only for sufficient/partially-sufficient evidence) → independent verification → page-level citation → explicit no-answer/refusal state, with **server-side document-authorization enforcement that the LLM cannot determine or override** (the hard invariant carried forward from the Stage 1/1.1 prototype and the Stage 2 proposal — restated explicitly: *the LLM never decides what it is allowed to see; ACOS decides that before any model call, and the Stage 1 prototype's own `weakref` capability-registry mechanism is explicitly not proposed for production reuse — the real ACOS backend process is the actual security boundary, per the Stage 2 proposal*).

| Dimension | Assessment |
|---|---|
| Groundedness / false-answer risk | **0% measured on the Version 2 15-scored-case synthetic set** — the only positive result in this research line, but synthetic-only and small-sample |
| False-refusal risk | **0% measured on the same set** — but this is a small sample and a self-authored dataset; the fully-scored held-out run (Phase 2B.3A, 42 real API calls) had 5 untested cases due to an external billing issue, not a method failure |
| Security complexity | Higher than Architecture Option A — requires an external provider call, a provider-authorization gate (Privacy Option B), and the server-side allow-list enforcement validated (at the prototype level) by Stage 1/1.1 |
| Operational cost | Measured at research scale: ≈₹3.38 for 42 calls (~₹0.08/call average) at `gemini-3.5-flash-lite` pricing — **not** a production cost model at realistic learner volume, which has never been estimated |
| Implementation complexity | Per the independently-verified Stage 2 proposal: **zero existing ACOS files need modification**; fully additive (one new route, one new package); no database migration needed |
| Evidence maturity | Least mature by real-world exposure (synthetic-only, small sample, one disclosed verifier miss and one structural verifier error found during the actual run) but the only approach with a positive formal-gate result |
| Product functionality | Materially better learner experience in the measured (synthetic) case — handles vocabulary mismatch and multi-passage synthesis that no retrieval-only method solved |

### Architecture Option C — Hybrid / Staged Architecture

Considered honestly, per this task's instruction not to invent a false third option: **the Architecture Option B design already is a staged/hybrid architecture.** The Stage 1/2B.3A chain already combines a retrieval-style, server-enforced document allow-list (the "retrieval" half) with LLM-based sufficiency classification and generation (the "LLM-grounded" half) — retrieval-only candidate generation has already been explored as a *component* feeding into LLM-based judgment across Phase 2B.1 and 2B.2 (semantic and cross-encoder candidate generators, both tested specifically as inputs to a sufficiency decision).

**Where a substantively distinct Architecture Option C could exist:** using a non-LLM retrieval-only pipeline as the primary answering mechanism for simple, single-fact questions (where Phase 1.2/1.4's retrieval-only baseline already measured 87.5-100% top-1/top-3 page accuracy on answerable questions), and routing only to LLM-grounded generation for questions the retrieval-only sufficiency check can't confidently resolve. This is a genuine design choice — a cost/latency optimization and a way to reduce LLM-provider exposure for the easy majority of questions — but it has **never been designed or tested** in this research line. It would need its own evaluation (does the routing decision itself introduce new false answers or false refusals?) before being treated as equivalent in reliability to Architecture Option B alone.

| Dimension | Assessment |
|---|---|
| Groundedness / false-answer risk | Unknown — depends entirely on the (untested) routing mechanism's own reliability |
| False-refusal risk | Potentially lower than Option B alone for simple questions (no LLM round-trip needed), but introduces a new failure mode (misrouting) |
| Security complexity | Same as Option B for the LLM-routed subset; same as Option A for the retrieval-only subset |
| Operational cost | Potentially lower than pure Option B (fewer LLM calls), but not quantified |
| Implementation complexity | **Highest** of the three — requires building and validating both pipelines plus a routing decision |
| Evidence maturity | **Lowest** — this specific routing design has never been built or tested |
| Product functionality | Potentially the best of both, if the routing mechanism proves reliable — unverified |

---

## 6. Proposed Architecture (Selected: Architecture Option B, with Conditions — see §12a)

The 10-step flow, each component marked as supported-by-completed-research or hypothesis-requiring-validation:

1. **ACOS server-side authentication (`requireUser`)** — 🟢 supported; unmodified, existing, authoritative component (CMS-PO-017 §7.1, re-verified live in the Stage 2 proposal).
2. **Plus entitlement validation (`cmsAccessGate`)** — 🟢 supported; unmodified, existing, authoritative component.
3. **Server-side topic and document authorization** — 🟢 supported in design (Stage 2 proposal maps this to `content_items`/`contentItemRepository`, re-verified live); 🟡 not yet implemented in ACOS.
4. **Strict document allow-list enforcement** — 🟢 supported by the Stage 1/1.1 prototype, independently reviewed twice, zero Critical/Important findings after the second review; 🟡 **the prototype's own mechanism (Python `weakref` registry) is explicitly not the production mechanism** — production must re-implement this as a genuine ACOS server-side boundary, per the Stage 2 proposal's own instruction.
5. **Topic-scoped retrieval** — 🟢 supported; page-aware chunking and allow-list-scoped retrieval validated across Phase 1-2B.2.
6. **Evidence-sufficiency classification** — 🟢 supported by Phase 2B.3/2B.3A's measured (synthetic) results; 🟡 unvalidated on real document content.
7. **Grounded LLM answer generation** — 🟢 supported by Phase 2B.3A's measured results (100% groundedness/claim-to-evidence traceability on scored cases); 🟡 synthetic-only.
8. **Independent answer verification** — 🟡 **only partially supported.** Phase 2B.3A's own run found a concrete verifier miss and a structural error in the same-model verification step — disclosed there, carried forward honestly here, not overstated. True cross-model independent verification (a different model/family checking the first) was never built or tested — no provider for this was approved.
9. **PDF page-level citations** — 🟢 supported; 100% citation-literal-match measured in Phase 2B.3A's run; chunking-with-page-numbers pattern validated since Phase 1.
10. **Explicit no-answer behavior + fail-closed on any authorization/retrieval/verification failure** — 🟢 supported by design across every phase (no silent fallback was ever observed); the hard invariant that **the LLM cannot determine or override its own document authorization** is a design requirement carried forward from CMS-PO-017 §7 and the Stage 2 proposal, not yet enforced in any production code (none exists yet).

---

## 7. Security and Privacy Implications

**Security (Stage 1/1.1 findings, cited not re-derived):** zero Critical, zero Important findings after the Stage 1.1 independent review, which reproduced the original exploit itself and confirmed it closed. The specific invariant independently verified: served document IDs are always a subset of the server-computed allow-list, through every path the actual prototype pipeline and test suite exercise. **This prototype result does not itself constitute production security** — the Stage 2 proposal is explicit that ACOS's real backend process, not the Python registry, must be the actual boundary in production, and that work is not yet authorized or built.

**Privacy (Privacy Option B, restated precisely, not reframed):** the currently selected interim policy is **Privacy Option B — Restricted External Processing**: synthetic or explicitly-approved non-personal content only; no real learner questions; no unapproved Plus PDF excerpts; no learner-data processing authorization. **This record does not change Privacy Option B in any way.** Every Architecture Option B/C component above that would send content to an external LLM provider remains gated by Privacy Option B exactly as it stands — real-document testing of the LLM-based approach remains blocked until a separate privacy decision authorizes it.

---

## 8. Acceptance Criteria

Measured-to-date vs. proposed future production targets, kept explicitly separate:

| Metric | Measured (cite phase/dataset) | Proposed production target (not yet approved) |
|---|---|---|
| False-answer rate | 0% on 15 scored synthetic cases, Phase 2B.3A V2 | 🔵 Proposed: 0%, re-validated on a larger and/or real-document set before being treated as a release gate |
| False-refusal rate | 0% on the same 15 cases | 🔵 Proposed: ≤15% (the gate used throughout Phase 2A-2B.2), re-validated at scale |
| Citation accuracy | 100% (Phase 2B.3A) | 🔵 Proposed: ≥95% (the gate used throughout) |
| Evidence-sufficiency accuracy | 100% on scored cases (Phase 2B.3A V2) | 🔵 Proposed: ≥95%, re-validated at scale |
| Verifier precision/recall | **Not cleanly measurable from the Phase 2B.3A run** — no deliberately-planted bad answer was tested; one genuine miss and one structural error were found descriptively | 🔵 Proposed: requires a dedicated verifier-evaluation task with planted defects (per the existing `vc-01`-`vc-06` prototype challenge set) before a numeric target is set |
| Cross-topic leakage | 0 across every phase tested (Phase 1 through Stage 1.1) | 🔵 Proposed: 0, hard gate, unchanged |
| Cross-user isolation | **Never tested** — no multi-user scenario exists anywhere in this research line | 🔵 Proposed: must be designed and tested before any Stage 2B security validation |
| Reproducibility | Bit-identical results confirmed across every phase's repeated runs | 🔵 Proposed: unchanged requirement for any production release |
| Latency / cost | ≈₹0.08/call average measured at research scale (`gemini-3.5-flash-lite`, synthetic content) | 🔵 Proposed: requires re-estimation at realistic Plus-PDF content size and learner volume — never modeled |
| Provider failure handling | A free-tier rate-limit compliance gap was found and resolved mid-research; retries are explicitly not auto-performed (ledger design) | 🔵 Proposed: formal provider-failure/timeout handling design required before Stage 2A |

---

## 9. Governance Impact

- **Does not change CMS-PO-017's approved scope in place.** If Architecture Option B or C is approved, this record would supersede/amend specifically the architecture-direction clause the Phase 1 §11 decision recorded — not CMS-PO-017 itself, and not integration-strategy Option D.
- **The Phase 1 Consolidated Findings document's §11 will need a cross-reference note** pointing to this record, once/if this record is approved. **This record does not add that note itself** — that is a follow-up action for whoever acts on an approval here, flagged explicitly rather than done silently.
- **Impact on CMS-PO-017 §13's 9 unresolved items**, per the Remaining Decisions Closure Plan's own audit: item #7 (retrieval technology) is the one most directly resolved by approving Architecture Option B or C here — the Closure Plan already characterized #7 as "closer to ratify than decide from scratch" given the evidence. Item #2 (embedding provider) would become formally moot under Architecture Option B specifically (no embedding step exists in it), consistent with the Closure Plan's own recommendation. Items #1 (LLM provider), #3 (question cap), #4 (budget), #5 (pilot topics), #8 (re-ingestion), #9 (infrastructure) are **not resolved by this record** and remain exactly as open as the Closure Plan describes them.
- **Privacy Option B is unaffected** and remains the governing restriction on any Architecture Option B/C work regardless of which option is chosen here.
- **Stage 2 (ACOS internal integration) still requires its own separate explicit authorization** regardless of which architecture option this record's eventual approval selects — this record does not authorize Stage 2, Stage 2A, Stage 2B, Stage 3, or Stage 4 under any circumstances.
- **Update (2026-11-19):** the Product Owner has now selected Architecture Option B (§12/§12a). This selection does not itself alter CMS-PO-017's approved scope, integration-strategy Option D, or Privacy Option B — it activates the possibility that, upon the "formal record review" referenced in this record's status line, the Phase 1 §11 cross-reference and the CMS-PO-017 §13 item #7 ratification described above would be carried out as separate follow-up actions. Neither has been performed by this update.

---

## 10. Open Questions

- Whether Architecture Option C's routing mechanism is worth the added implementation complexity, given it has never been designed or tested — this record does not resolve this; it flags it as a possible fourth path if the Product Owner wants it explored before committing to pure Architecture Option B.
- Whether a cross-model (not same-model) independent verification step is worth the added provider cost/complexity, given Phase 2B.3A's disclosed same-model verifier miss and structural error.
- Whether real-Plus-PDF evaluation (currently blocked by Privacy Option B) should be sought as a condition of approving Architecture Option B/C, or whether architecture approval can precede that evaluation with real-content testing as a later gate.
- All items already listed as open in CMS-PO-017 §13 and the Remaining Decisions Closure Plan, none of which are resolved here.

---

## 11. Explicit Authorization Boundaries

This record, now that §12 records a selection, authorizes **only the architecture direction selected in §12 — Architecture Option B, with the §12a conditions** — and nothing beyond that selection. It does **not** authorize:

- Stage 2, Stage 2A, Stage 2B, Stage 3, or Stage 4 of any kind.
- Any ACOS code change, API route, database migration, or dependency installation.
- Any additional LLM/provider API call or spend.
- Real Plus PDF content or real learner data being sent to any external provider (governed entirely by Privacy Option B, unaffected by this record).
- Selection of a production LLM provider, embedding provider, question cap, spend ceiling, pilot topic, or production infrastructure — all of CMS-PO-017 §13's items not explicitly addressed in §9 above remain open.
- Any change to CMS-PO-017, Privacy Option B, or any historical experiment report, dataset, or ledger.

---

## 12. Product Owner Decision Section

**Selected Architecture Option:**

- [ ] **Architecture Option A** — Retain retrieval-only architecture, accepting that no tested retrieval-only method has met the formal acceptance gates at realistic scale.
- [x] **Architecture Option B** — Adopt LLM-grounded generation (evidence sufficiency → grounded generation → verification → citation → fail-closed), as the only approach with a positive (synthetic-only) measured result. **Selected, with conditions — see §12a.**
- [ ] **Architecture Option C** — Pursue a hybrid/staged design (retrieval-only for simple questions, LLM-grounded for the rest), noting this routing mechanism has never been designed or tested and would require its own validation phase before Stage 2.
- [ ] **Not yet decided — further information requested:** _______________________________________________

**Product Owner signature / recorded approval instruction:** Architecture Option B — Adopt LLM-Grounded Generation with Conditions (Product Owner decision update instruction, in-session).

**Date:** 2026-11-19

**This selection is recorded as SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW, not as a final, fully-ratified governance closure.** Architecture Options A and C remain fully documented in §5 above as considered alternatives that were not selected; neither is deleted or altered by this selection.

---

## 12a. Mandatory Conditions Attached to the Architecture Option B Selection

These 12 conditions are recorded **as part of** the selected architecture, not as a separate or optional checklist. Each is marked against what has actually been demonstrated by completed research versus what remains a requirement still needing validation — this distinction is deliberate and must not be collapsed; **the architecture is not described as production-ready by this selection.**

1. **ACOS server-side authentication remains authoritative.** 🟢 Demonstrated — `requireUser` is an existing, unmodified, authoritative component (re-verified live in the Stage 2 proposal); this condition requires no new work, only that no future implementation bypass it.
2. **Existing Plus entitlement checks remain authoritative.** 🟢 Demonstrated — `cmsAccessGate` is existing and unmodified; same requirement as above.
3. **CMS topic resolution and lifecycle-status inheritance remain authoritative.** 🟢 Demonstrated — `content_items`/`contentItemRepository` and its ancestor-chain logic are existing and unmodified, re-verified live in the Stage 2 proposal.
4. **Strict server-side document allow-list enforcement is mandatory.** 🟡 Validated only at the isolated-prototype level (Stage 1/1.1, independently reviewed twice, zero Critical/Important findings). **Not yet implemented as a production ACOS mechanism** — the prototype's own Python `weakref` registry is explicitly not the production boundary, per the Stage 2 proposal's own instruction.
5. **Unauthorized chunks must never reach the LLM.** 🟢 Demonstrated at the prototype level — the specific invariant (served document IDs ⊆ server-computed allow-list) was independently verified through every path the Stage 1/1.1 test suite exercises. 🟡 Not yet demonstrated in a real ACOS code path, since none exists yet.
6. **Evidence sufficiency classification must precede answer generation.** 🟢 Demonstrated by design and measurement in Phase 2B.3/2B.3A (synthetic data).
7. **Generated answers must undergo independent verification.** 🟡 Only partially demonstrated. Phase 2B.3A's same-model verification step found a genuine verifier miss and one structural error during its own run — disclosed there, not overstated here. True cross-model independent verification was never built or tested; no provider for this has been approved.
8. **PDF page-level citations must be preserved.** 🟢 Demonstrated — 100% citation-literal-match measured in Phase 2B.3A; the page-aware chunking pattern is validated since Phase 1.
9. **Unsupported questions must receive explicit no-answer responses.** 🟢 Demonstrated — 0% false-answer rate measured on Phase 2B.3A's Version 2 scored cases; a distinct no-answer/refusal state has existed by design since Phase 1.1.
10. **Authorization, retrieval and verification failures must fail closed.** 🟢 Demonstrated by design across every phase (no silent fallback was ever observed in testing). 🟡 Not yet enforced in any production code, since none exists yet.
11. **Cross-topic and cross-user isolation must be demonstrated.** Cross-topic: 🟢 demonstrated — 0 leakage across every phase tested, including Stage 1/1.1. Cross-user: 🔴 **never tested anywhere in this research line** — no multi-user scenario has ever existed in any phase; this remains an open requirement, not a demonstrated capability, and is carried forward unchanged from §8's acceptance-criteria table.
12. **Reproducibility, latency and cost must be evaluated.** Reproducibility: 🟢 demonstrated — bit-identical results confirmed across every phase's repeated runs. Latency/cost: 🟡 measured only at tiny research scale (≈₹0.08/call average on synthetic content, 42 calls total) — never modeled at realistic Plus-PDF content size or learner volume.

**Research evidence and limitations explicitly retained, per instruction, and not inflated by this selection:**

- The Phase 2B.3A Version 2 evaluation covered only **15 scored synthetic cases** (5 of the original 20 remain untested, per §3's table).
- These results are **not production performance guarantees** — restated from §3's own closing statement, unchanged.
- Verifier precision and recall **remain unvalidated** — no deliberately-planted bad answer was ever tested; §8's table already records this as "not cleanly measurable."
- **Multi-topic production isolation remains unimplemented** — the Stage 2 proposal's own security assessment found no retrieval/allow-list mechanism exists at all in the LLM-phase prototype's production-facing code path; this is a build requirement, not a residual gap in an existing mechanism.
- **Stage 1 and Stage 1.1 validate an isolated prototype, not ACOS production security** — restated verbatim from §7, unchanged.
- **Google paid-tier billing does not resolve privacy authorization** — these are two separate questions (cost/rate-limit tier vs. data-use/consent policy); paid-tier billing was separately verified and resolved in Phase 2B.3A, and that resolution does not touch Privacy Option B's own authorization question in any way.

**Privacy governance, preserved exactly, not altered by this selection:** the currently selected interim policy remains **Privacy Option B — Restricted External Processing** (a wholly separate label system from this record's own Architecture Option B — see the label-discipline note at the top of this document): synthetic and explicitly-approved non-personal content only; no real learner questions sent to any external provider; no unapproved Plus PDF excerpts sent externally; no learner-data processing authorization. **This selection does not change the separate Privacy Option B decision record in any way**, and every condition above that involves an external LLM call remains gated by it exactly as it stood before this update.

**Explicit authorization boundary for this selection, restated precisely:**

**Authorized by this update:**
- Recording the Architecture Option B selection in this governance record.
- Updating this CMS-PO-018 document to reflect that selection and its conditions.

**Not authorized by this update:**
- Stage 2 ACOS integration of any kind.
- Any production code change.
- Any database migration.
- Any dependency installation.
- Any API route or UI implementation.
- Any additional Gemini or other LLM inference call.
- Any additional API spending.
- Any real learner-data processing.
- Any learner pilot or production deployment.

**Stage 2 requires its own separate, explicit Product Owner authorization**, unchanged from §11 above.

---

## 13. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-19 | Initial record created as **PROPOSED — PENDING PRODUCT OWNER APPROVAL**, presenting the experimental evidence (§3), three architecture options (§5), and the proposed architecture/acceptance criteria/governance impact (§§6-11), with no option selected. |
| v1.1 | 2026-11-19 | Product Owner selected **Architecture Option B — Adopt LLM-Grounded Generation, with Conditions** (§12). Added §12a recording the 12 mandatory conditions attached to this selection, with experimentally-demonstrated capabilities explicitly distinguished from still-unvalidated requirements. Status changed to **SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW**. Architecture Options A and C, the full experimental-evidence table (§3), and all other historical content preserved unchanged. Privacy Option B, CMS-PO-017, and integration-strategy Option D remain unaffected. Stage 2 remains unauthorized. |

---

## Preservation Verification

- **Frozen dataset checksum:** recomputed and confirmed to match `held_out_dataset_v1.FROZEN.sha256` exactly, both before and after this task.
- **Ledger state:** read directly — `{"call_count": 42, "cumulative_cost_inr": 3.3805259999999997}` — byte-identical before and after. Not modified.
- **CMS-PO-017 (including §13/§16/§17), the Third-Party AI Data Privacy decision record, the Remaining Decisions Closure Plan, the Phase 1 Consolidated Findings document, and every Phase 2A/2A.1/2B.1/2B.2/2B.3 report** were read in full or in targeted relevant part for this record; none was modified.
- **`git status --short`:** unchanged from before this task except for this one new file.
- **Zero API/network calls** were made or needed for this task — pure document synthesis from already-existing records.
- **No commits or pushes** were made.

This document now records the Product Owner's selection of **Architecture Option B, with the §12a conditions**, pending formal record review. No CMS-PO-017 §13 item is closed by this selection (item #7 remains open pending the formal review and cross-reference follow-up noted in §9); Stage 2 remains separately unauthorized.

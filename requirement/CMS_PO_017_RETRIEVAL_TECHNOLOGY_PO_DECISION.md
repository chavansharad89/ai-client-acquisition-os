# CMS-PO-017 — Product Owner Decision Record
## Retrieval Technology Selection (Resolving §13 Item #7)

**Decision ID:** CMS-PO-017-RETRIEVAL-TECH (unchanged; CMS-PO-017 itself is not renumbered or rewritten)
**Status: SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW.** The Product Owner has selected **Retrieval Option C — defer final selection; implement a replaceable retrieval interface with lightweight lexical retrieval as the initial default** (recorded 2026-11-20). This resolves `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md` §13's item 7 ("Exact retrieval technology/dependency selection") as a revisitable default, not a permanent commitment — see §6/§10 below. Retrieval Options A and B remain fully documented in §5 as considered alternatives that were not selected.

**Label discipline (carried forward, unchanged from every record in this chain):** this document distinguishes **Privacy Option B** (Third-Party AI Data Privacy — how much learner data may leave ACOS), **Architecture Option B** (CMS-PO-018 — the selected LLM-grounded architecture, with its 12 §12a conditions), and **integration-strategy Option D** (CMS-PO-017 §3 — selective reuse of DeepTutor-derived libraries, approved, unaffected by this record). **This record's own three options are referred to as Retrieval Option A / Retrieval Option B / Retrieval Option C** (always with the "Retrieval" qualifier), to avoid any ambiguity with the three systems above.

---

## 1. Decision ID and Status

**CMS-PO-017-RETRIEVAL-TECH.** SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW. **Selected: Retrieval Option C — defer final selection, lightweight lexical retrieval as the initial default** (recorded 2026-11-20). See §6 for the completed selection field and §10 for consequences/conditions. Retrieval Options A and B remain documented in §5 as considered alternatives, not selected.

---

## 2. Background

CMS-PO-017 §13 item 7 has been open since CMS-PO-017's own approval: *"Exact retrieval technology/dependency selection (this record recommends evaluating DeepTutor's libraries per Option D, but does not commit to them — see §3)."* `CMS_PO_017_REMAINING_DECISIONS_CLOSURE_PLAN.md` characterized this item as "closer to ratify than decide from scratch," given the volume of evidence produced since. `CMS_PO_018_AI_TUTORING_ARCHITECTURE_EVOLUTION_PO_DECISION.md` §12/§12a has since recorded the Product Owner's selection of **Architecture Option B** (LLM-grounded generation), which already presupposes some retrieval mechanism feeds candidate evidence into the sufficiency-classification step. This record exists to make the specific retrieval-technology choice within Architecture Option B an explicit, resolved decision, closing §13 item 7 rather than leaving it implicit.

---

## 3. Experimental Evidence

Every figure below is read directly from its own report, not from memory or summary.

| Phase | Method implemented and tested | Measured result | Why it failed (if it did) |
|---|---|---|---|
| **Phase 1 (1.0–1.4)** | Lexical retrieval: PyMuPDF parsing, page-aware chunking, TF-IDF/BM25 scoring, margin-based sufficiency (1.1), Top-3 pooled-coverage rescue (1.2), gated query decomposition (1.4) | Best configuration: 0.0% false-answer, 25.0% false-refusal, 82.6% accuracy on a 23-question hand-built set | Not formally NO-GO at this stage — it was the validated baseline the later phases tested at scale |
| **Phase 2A** | Same 1.2+1.4 pipeline, unmodified, against 5 real topics on a 114-question independently-authored set | All 5 topics FAIL the frozen gates; false-refusal 20–67%; false answers on 2 of 5 topics | Thresholds calibrated on 23 questions did not generalize to 114 real questions |
| **Phase 2A.1** | Recalibrated lexical margin/coverage thresholds (3 variants) | 0 of 20 (approach × topic) combinations met all 4 gates. Every zero-false-answer configuration refused 80–100% of answerable questions | Quantified, not assumed: 93 of 94 answerable calibration questions scored *below* the single worst false-answer case — a feature-expressiveness limit of lexical scoring, not a tuning gap |
| **Phase 2B.1** | Local semantic embeddings (`all-MiniLM-L6-v2`), plus hybrid (semantic + lexical coverage) | Best hybrid: 0% FA / 78.7% FR on calibration, but 1 false answer on a fresh held-out set | Semantic relevance did not solve the sufficiency-classification problem either; margin-based sufficiency fails even more severely for semantic signals than lexical (94/94 vs. 93/94) |
| **Phase 2B.2** | Cross-encoder reranking (`cross-encoder/ms-marco-MiniLM-L-6-v2`) on top of lexical/semantic/hybrid candidates | Best retrieval-only result in this entire research line: 64.0% held-out accuracy — but still 14.3% FA / 44.4% FR | Relevance became close to solved by reranking; sufficiency classification did not improve — three independent method families (lexical, semantic, cross-encoder) converged on the same root cause |
| **Phase 2B.3 / 2B.3A** | LLM-based evidence-sufficiency classification + grounded generation + verification (`gemini-3.5-flash-lite`), **no embedding step anywhere in this pipeline** | Version 2 (current): 100% accuracy, 0% false-answer, 0% false-refusal on 15 scored synthetic cases | The only positive result in this research line — a model judging sufficiency, not a scoring threshold, is what finally worked |

**What the evidence actually supports:** every *standalone retrieval-only answering* method tested — lexical, recalibrated-lexical, semantic/hybrid, cross-encoder-reranked — failed its formal acceptance gates. What changed the outcome in Phase 2B.3/2B.3A was not a better retrieval-ranking method; it was replacing the sufficiency-*decision* step (a numeric threshold) with an LLM making that judgment directly.

**What this does not support:** a claim that retrieval itself is unnecessary. Every phase, including the one that passed, still needed a mechanism to (a) parse documents into page-aware chunks, (b) scope which documents a given question is allowed to draw from, and (c) select a bounded set of candidate chunks to show the sufficiency-classification/generation step — an LLM cannot usefully classify sufficiency against an entire document corpus with no candidate-narrowing step, and critically, **the document allow-list scoping is itself a security requirement (Stage 1/1.1), not an optional retrieval-quality optimization.**

---

## 4. Which Retrieval Components Remain Useful Within Architecture Option B

- **Page-aware chunking** (validated since Phase 1; a chunk never spans two source pages) — remains necessary for citation accuracy (100% measured in Phase 2B.3A) regardless of which ranking method selects candidates.
- **Document-scoped, allow-list-constrained chunk retrieval** — this is exactly what Stage 1/1.1's prototype built and independently-reviewed (zero Critical/Important findings): a server-side allow-list restricting which document IDs a request may ever draw from, with chunk-level re-validation before any generation call. This is lexical/structural (an ID-membership check), not semantic, and it remains mandatory under CMS-PO-018 §12a conditions 4/5 regardless of which Retrieval Option below is chosen.
- **Candidate-generation ranking** (TF-IDF/BM25/semantic/cross-encoder) — this is the component the evidence above actually invalidated *as a standalone sufficiency decision-maker*, not as a candidate-narrowing step. A ranking method can still usefully narrow a document's chunks down to a small candidate set before the LLM sufficiency step runs, even though no ranking method alone can be trusted to decide sufficiency.

**Is a vector database or embedding model genuinely required?** No — **not for the approach that actually passed.** Phase 2B.3/2B.3A's winning pipeline uses no embedding step at all; it sends page-scoped lexical candidates (or, for a small enough topic document, the whole document) directly to the LLM sufficiency classifier. Phase 2B.1 showed that adding semantic embeddings did not fix the sufficiency problem and introduced a new dependency (`sentence-transformers`/`torch`) for no measured benefit over lexical candidate generation at the relevance layer, once an LLM is doing the sufficiency judgment downstream.

**Can retrieval remain a lightweight, document-scoped component?** Yes — this is precisely what Stage 1/1.1 already built and validated at the prototype level: a small, local, dependency-light mechanism (PyMuPDF + TF-IDF/BM25 + an explicit allow-list), with no vector database, no embedding model, and no external infrastructure beyond the LLM call itself.

---

## 5. Options

### Retrieval Option A — Lightweight Lexical Retrieval

Document-scoped candidate retrieval using lexical ranking (TF-IDF/BM25, as already implemented in the Stage 1 prototype and every Phase 1–2A.1 experiment) feeding into Architecture Option B's LLM-based sufficiency classification. No embedding model, no vector database.

| Dimension | Assessment |
|---|---|
| Accuracy (as a candidate-narrowing step, not a sufficiency decision) | Strong — 87.5–100% top-1/top-3 page accuracy measured since Phase 1.2 for locating the relevant passage |
| Evidence sufficiency (final decision) | Delegated entirely to the LLM step (Architecture Option B) — lexical retrieval itself makes no sufficiency judgment under this option |
| False-answer / false-refusal risk | No additional risk beyond Architecture Option B's own measured (synthetic-only) 0%/0% — lexical candidate generation was never the component that caused false answers; the now-replaced *threshold-based sufficiency decision* was |
| Cost | Lowest — no new dependency, no embedding API/model, no vector database infrastructure |
| Latency | Lowest among the three — in-process, sub-millisecond lexical scoring, measured repeatedly across Phase 1–2A.1 |
| Complexity | Lowest — this is exactly what Stage 1/1.1's independently-reviewed prototype already implements |
| Experimental maturity | **Highest** — lexical retrieval has been tested across more phases (1, 1.1–1.4, 2A, 2A.1) than any other candidate-generation method, and its prototype-level allow-list enforcement has passed two independent security reviews |

### Retrieval Option B — Semantic or Hybrid Retrieval

Embedding-based candidate retrieval (e.g. `all-MiniLM-L6-v2`, as tested in Phase 2B.1), optionally combined with lexical ranking, feeding into Architecture Option B's LLM-based sufficiency classification.

| Dimension | Assessment |
|---|---|
| Accuracy (as a candidate-narrowing step) | Phase 2B.1 measured semantic/hybrid candidate generation directly; it did not clearly outperform lexical candidate generation for this corpus size, and margin-based sufficiency scoring on semantic signals failed *more* severely than on lexical signals (94/94 vs. 93/94 answerable questions scoring below the worst false-answer case) |
| Evidence sufficiency (final decision) | Same as Retrieval Option A — delegated to the LLM step; this option's embedding layer does not itself decide sufficiency |
| False-answer / false-refusal risk | No measured advantage over Retrieval Option A once the LLM sufficiency step is in place; the embedding layer adds a dependency without a demonstrated accuracy gain at this corpus scale |
| Cost | Higher — requires `sentence-transformers`/`torch` or an external embedding API; Phase 2B.1 used a free, local, open-weight model, so cost can stay low, but the dependency footprint is materially larger than Retrieval Option A |
| Latency | Higher than lexical — model-loading and inference overhead measured in Phase 2B.1, though still small in absolute terms at this corpus size |
| Complexity | Higher — a new dependency class, a model-loading step, and (if a hosted embedding API is ever used instead of a local model) a new third-party data-flow question under Privacy Option B |
| Experimental maturity | Tested once (Phase 2B.1), with a NO-GO outcome for the specific role it was tested in (standalone sufficiency scoring) — its value as a pure candidate-narrowing step under Architecture Option B's LLM-sufficiency design was never separately isolated and measured |

### Retrieval Option C — Defer Final Retrieval-Technology Selection

Implement a replaceable retrieval interface during Stage 2 (candidate-generation as a swappable component, separate from the allow-list/generation-boundary logic — which Stage 1's own design already keeps separate), and validate Retrieval Option A vs. B empirically against real or approved-non-personal content before committing to production infrastructure.

| Dimension | Assessment |
|---|---|
| Accuracy | Unknown until validated — this option defers the question rather than answering it |
| Evidence sufficiency | Same LLM-based decision layer as both other options; unaffected by which candidate-generation method is swapped in |
| False-answer / false-refusal risk | No new risk introduced by deferring, provided the interface boundary is genuinely clean (Stage 1's `allowlist.py`/`scoped_retrieval.py`/`generation_boundary.py` separation already demonstrates this is structurally straightforward) |
| Cost | Lowest initial cost (start with Retrieval Option A's lexical approach as the default implementation of the interface), with the option to add Retrieval Option B later only if evidence justifies it |
| Latency | Same as whichever option is the current default implementation |
| Complexity | Marginally higher than Retrieval Option A alone (an interface/abstraction layer must be designed and maintained), but lower than committing to and later having to retrofit Retrieval Option B |
| Experimental maturity | Builds directly on the most mature option (Retrieval Option A) as the initial default, while keeping the door open; does not require new experimental work to adopt |

**This record selects none of these options.**

---

## 6. Product Owner Selection Section

**Selected Retrieval Technology Option:**

- [ ] **Retrieval Option A** — Lightweight lexical retrieval (TF-IDF/BM25), no embedding infrastructure, document-scoped, feeding Architecture Option B's LLM sufficiency step. Most mature, lowest cost/complexity.
- [ ] **Retrieval Option B** — Semantic or hybrid retrieval, embedding-based, additional infrastructure and dependency footprint. Tested once (Phase 2B.1) with no demonstrated accuracy advantage over lexical at this corpus scale.
- [x] **Retrieval Option C** — Defer final selection; implement a replaceable retrieval interface during Stage 2, defaulting to Retrieval Option A's lexical implementation, and validate alternatives before committing production infrastructure. **Selected.**
- [ ] **Not yet decided — further information requested:** _______________________________________________

**Product Owner signature / recorded approval instruction:** Retrieval Technology Option C — defer final selection; implement a replaceable retrieval interface with lightweight lexical retrieval as the initial default (Product Owner approval instruction, in-session).

**Date:** 2026-11-20

**This selection is recorded as SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW.** Retrieval Options A and B remain fully documented above as considered alternatives that were not selected; neither is deleted or altered by this selection.

---

## 7. Consequences for CMS-PO-018 Architecture Option B

None of the three Retrieval Options above changes Architecture Option B's own design (evidence sufficiency classification → grounded generation → independent verification → citation → fail-closed, with server-side document authorization the LLM cannot override). All three options are compatible with CMS-PO-018 §12a's 12 conditions as written — the conditions govern *authorization and sufficiency*, not the specific candidate-generation ranking method. Selecting Retrieval Option A or C (lexical-default) requires no change to anything already approved in CMS-PO-018. Selecting Retrieval Option B would add a new dependency to the eventual Stage 2 implementation's permitted-dependency list, which `CMS_PO_018_STAGE2_READINESS_ASSESSMENT.md` and `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md` currently scope as minimal (no new dependency beyond what Stage 1/2B.3A's prototype already used) — approving Retrieval Option B here would require revisiting that scoping, not itself authorizing it.

---

## 8. Relationship with Integration-Strategy Option D

**Unaffected.** CMS-PO-017 §3's approved integration-strategy Option D (selective reuse of DeepTutor-derived libraries, ACOS remaining authoritative for auth/entitlements/CMS/the AI Gateway) already anticipated exactly this kind of narrow, evaluated component selection rather than wholesale DeepTutor adoption. All three Retrieval Options above are already "selective reuse" in Option D's sense — none proposes adopting DeepTutor's own application, authentication, or multi-tenant layer. This record operates entirely within integration-strategy Option D; it does not reopen, amend, or require any change to it.

---

## 9. Open Questions and Authorization Boundaries

**Open questions, not resolved here:**
- Whether Retrieval Option B's embedding approach would show a measurable advantage at a larger or more diverse document catalog than this research line has tested (2 PDFs, later expanded to 5 topics) — untested, and Retrieval Option C exists specifically to leave this open without blocking production work.
- Whether document-lifecycle/stale-index invalidation (CMS-PO-017 §13 item 8) becomes materially simpler or even moot under a no-persistent-vector-index architecture (Retrieval Option A/C) versus a genuine open question under Retrieval Option B (which would introduce an index requiring invalidation on document replacement) — this record does not resolve §13 item 8, but notes the dependency explicitly.
- All other CMS-PO-017 §13 items (provider, embedding-for-generation — distinct from embedding-for-retrieval, question cap, budget, pilot topics, re-ingestion, infrastructure) remain exactly as open as `CMS_PO_017_REMAINING_DECISIONS_CLOSURE_PLAN.md` describes them.

**This record, now that §6 records a selection, authorizes only the retrieval-technology direction selected there — Retrieval Option C, lexical-default, replaceable interface — and nothing beyond that selection.** No commitment to a vector database or embedding infrastructure is made by this selection; document-scoped retrieval and server-side allow-list enforcement (CMS-PO-018 §12a conditions 4/5) remain mandatory regardless, unchanged by this selection. Final production retrieval-technology selection may be revisited later using measured evidence — this is an explicitly reversible default, not a permanent architectural commitment. It does not authorize:
- Any code change, dependency installation, or database migration.
- Stage 2 ACOS integration (requires its own separate authorization — see `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md`).
- Any additional LLM/provider API call or spend.
- Real Plus PDF content or real learner data being sent to any external provider (governed by Privacy Option B, unaffected by this record).
- Any change to CMS-PO-017, CMS-PO-018, Privacy Option B, or any historical experiment report, dataset, or ledger.

---

## Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-19 | Initial record created as **PROPOSED — PENDING PRODUCT OWNER APPROVAL**, resolving CMS-PO-017 §13 item 7 with evidence from all 6 experimental phases, presenting Retrieval Options A/B/C, with no option selected. |
| v1.1 | 2026-11-20 | Product Owner selected **Retrieval Option C — defer final selection, lightweight lexical retrieval as the initial default** (§6). Status changed to **SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW**. Retrieval Options A and B, the full experimental-evidence table (§3), and all other historical content preserved unchanged. CMS-PO-018 §12a's conditions 4/5 (allow-list enforcement) restated as unaffected and still mandatory. |

---

## Preservation Verification

- **Frozen dataset checksum:** recomputed `e7578407dbb86005c79db5da542848c9bdf6fbd4585e12a72c82e54ec067abeb` — matches `held_out_dataset_v1.FROZEN.sha256` exactly, confirmed before and after this task.
- **Ledger state:** read directly — `{"call_count": 42, "cumulative_cost_inr": 3.3805259999999997}` — byte-identical before and after. Not modified.
- **CMS-PO-017 (including §13, verbatim-quoted above), CMS-PO-018 (including §12a), the Third-Party AI Data Privacy decision record, the Remaining Decisions Closure Plan, the Stage 2 Readiness Assessment, the Conditions-to-Evidence Traceability Matrix, and every Phase 2A/2A.1/2B.1/2B.2/2B.3 report** were read only; none was modified.
- **`git status --short`:** unchanged from before this task except for this edit and two new companion files, `CMS_PO_018_STAGE2_IMPLEMENTATION_AUTHORIZATION.md` and `CMS_PO_018_C07_VERIFIER_EXPERIMENT_AUTHORIZATION.md`.
- **Zero API/network calls** were made or needed — pure document synthesis from already-existing records.
- **No commits or pushes** were made.

This document now records the Product Owner's selection of **Retrieval Option C**, pending formal record review. No CMS-PO-017 §13 item beyond item 7 is closed by this selection.

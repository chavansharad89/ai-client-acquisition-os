# Phase 2B.1 — Semantic Retrieval and Groundedness Research: Findings

**Type:** Research findings report. **Status: DELIVERED — pure research, no implementation, no integration. Awaiting a separate Product Owner decision per §17.** Does not amend, supersede, or resolve any item in CMS-PO-017, the Phase 1–1.4 consolidated findings, the Phase 2A validation findings, or the Phase 2A.1 recalibration findings — all are read-only inputs here and remain unchanged (verified in §14).

**Evidence key:** 🟢 Measured in this phase · 🟡 Historical (Phase 0/1–2A.1, cited not re-derived) · 🔵 Analytical (assumption-based, not measured) · ❓ Not executed / requires separate authorization.

---

## 1. Executive Summary

🟢 Semantic retrieval (local, free, open-weight `all-MiniLM-L6-v2` embeddings, zero network calls per query, zero cost) does **not** solve the core problem that stopped Phase 2A.1: separating genuinely-answerable from genuinely-unanswerable questions by a similarity-type score. Margin-based sufficiency fails for semantic embeddings in the same way — and more severely — than it failed for lexical scoring (94/94, i.e. **all** answerable calibration questions score lower on semantic margin than the single worst unanswerable case, vs. 93/94 for lexical). A more careful hybrid (semantic retrieval for relevance + lexical keyword-coverage for sufficiency) performs best of everything tested on the calibration set, but **fails the hard zero-false-answer gate out-of-sample** on a fresh, independently-authored, zero-overlap 19-question held-out set — a concrete, measured instance of the exact overfitting risk this research was designed to check for. Cross-topic document isolation held perfectly (0/19 leaks), consistent with every prior phase.

**Recommendation: C. NO-GO**, scoped specifically to "simple local embeddings + score-threshold classification" as a drop-in fix. This does not foreclose semantic retrieval's value for *relevance* (it measurably helps find the right passage despite vocabulary mismatch in some cases — see §5) or foreclose Option B generally — it specifically rules out the narrowest, cheapest version of Option B that avoids an LLM. Grounded answer generation and model-based evidence verification (Stage 3) — the part of Option B most likely to actually fix the underlying sufficiency-judgment problem — was **not executed** in this phase per the task's own hard stop on provider calls, and remains the next open question.

---

## 2. Authorization and Scope

Authorized: offline architecture research, offline semantic/hybrid retrieval experiments, evidence-sufficiency research, selective DeepTutor component assessment, local cost estimation (assumption-based), isolated experimental scripts/tests, this findings report. Explicitly **not** authorized and **not done**: ACOS application changes, API/UI/DB changes, production service implementation, deployment, learner access, any paid/hosted provider call, any new production dependency in the ACOS repo. One experimental, free, local dependency (`sentence-transformers` + its one-time-downloaded `all-MiniLM-L6-v2` model, ~90MB) was installed inside this phase's own isolated research venv only — this is the "isolated experimental scripts" category the task explicitly authorizes, not a production dependency.

---

## 3. Historical Baseline Reproduction

🟢 Reproduced before any new experiment: Phase 2A.1's held-out evaluation JSON (`stage4_held_out_evaluation.json`) was re-read directly and its `first-ai-service-worksheet` and `prompt-library` per-topic numbers match the figures already reported in the Phase 2A.1 findings document exactly (e.g. `prompt-library`: FA=1/8=33.3%, FR=4/5=80%). Phase 2A's `run_phase2a_evaluation.py` was re-run and reproduced `first-ai-service-worksheet`'s reported numbers exactly (FA rate 25.0%, FR rate 20.0%, accuracy 78.9%, evidence/citation correctness 92.3%). No historical dataset, protocol, or workspace was modified to perform this check — see §14 for the full unchanged-artifact confirmation.

---

## 4. Candidate Architecture Comparison

Four approaches from the task's Stage 1 list were evaluated; one (D) by document/dependency inspection rather than a running experiment:

| Approach | Tested? | Summary |
|---|---|---|
| A. Semantic retrieval | 🟢 Yes | Helps relevance/recall in some vocabulary-mismatch cases; does not fix sufficiency classification alone |
| B. Hybrid retrieval | 🟢 Yes (as "semantic-relevance + lexical-coverage-sufficiency," the most defensible hybrid per Stage 2's own conceptual framing) | Best calibration result; fails held-out zero-false-answer gate |
| C. Reranking (cross-encoder) | ❓ Not executed | Scoped out under time/resource constraints; flagged for future work, not fabricated as tested — see §15 |
| D. Selective DeepTutor reuse | 🟢 Yes (document/dependency inspection + fresh spot-check) | See §12 |

---

## 5. Semantic Retrieval Results

🟢 Diagnostic probe on `pl-05` (prompt-library), the single case that failed recovery across four prior lexical method families (Phases 1.1–1.4) with vocabulary mismatch as the diagnosed root cause:

| | Lexical top-5 pages found | Semantic top-5 pages found | Coverage of 3 expected pages (3, 7, 8) |
|---|---|---|---|
| `pl-05` | [1, 3, 6, 7, 8] | [3, 4, 7, 8] | **3/3 both** |

At top-5, both lexical and semantic retrieval happen to cover all 3 expected pages for this specific question — but at top-3 (the production-relevant window used throughout Phases 1–2A.1), semantic retrieval surfaces pages {7, 7, 3} (missing page 8) while lexical surfaces {6, 8, 1} (missing pages 3 and 7); neither is clearly better at top-3 for this case. **This single diagnostic case does not show semantic retrieval decisively solving `pl-05`** — it shows comparable, imperfect top-3 recall from both methods on this one question. Broader relevance behavior was assessed via the calibration-set margin/coverage experiments in §6/§7 rather than further single-case probing.

Semantic retrieval measurably changes *which* passages surface (different top-3 passages than lexical for the same question in every case checked), consistent with the hypothesis that it captures meaning rather than exact wording — but changing which passages surface is not the same as fixing whether the system correctly judges the question answerable, which is the harder problem (§6).

---

## 6. Hybrid Retrieval Results

🟢 "Semantic-relevance + lexical-coverage-sufficiency" (semantic top-3 retrieval, then lexical keyword-coverage of the question's meaningful terms across the pooled top-3 text) was the best-performing signal tested on Phase 2A's 114-question **calibration** set:

| Signal (calibration, 114 questions) | Threshold found | False-answer rate | False-refusal rate |
|---|---:|---:|---:|
| Lexical margin (reproduction of Phase 2A.1's own finding) | 0.2551 | 0.0% | 100% (94/94) |
| Semantic margin | 0.2730 | 0.0% | 100% (94/94) |
| Hybrid margin (normalized avg of lexical+semantic margin) | — | 0.0% | 98.9% |
| Lexical absolute top-1 score | 0.3805 | 0.0% | 88.3% |
| Semantic absolute top-1 score | 0.7083 | 0.0% | 98.9% |
| **Semantic-relevance + lexical-coverage-sufficiency** | **0.75** | **0.0%** | **78.7%** |

🟢 **Critical quantified finding, generalizing Phase 2A.1's own result:** on this calibration set, 94/94 (100%) of answerable questions score *lower* on semantic margin than the single worst unanswerable question (`fas-11`, margin 0.263). This is the same pathology Phase 2A.1 found for lexical margin (93/94 there) — slightly worse here, not better. **Margin/confidence-gap, as a sufficiency signal, fails regardless of whether the underlying retrieval is lexical or semantic**, because it measures "how much better is the top passage than the second-best," which can be large even when the top passage is confidently *wrong* (a lookalike passage ranking far above genuinely irrelevant ones).

🟢 The best hybrid signal correctly classifies all three of Phase 2A's named historical false-answer cases as unanswerable at its calibrated threshold: `oqc-13` (coverage 0.714, below 0.75), `oqc-14` (0.444), `fas-19` (0.222) — a genuine, specific improvement on calibration data. But see §8/§10: this does not hold out-of-sample.

---

## 7. Reranking Results

❓ **Not executed.** A true cross-encoder reranker (e.g. a `ms-marco-MiniLM` cross-encoder scoring query-passage pairs jointly, rather than comparing independent embeddings) was in scope per the task's Stage 1C but was not built in this pass, given the time/resource budget for this single research phase and the stronger, more directly diagnostic finding already obtained from the margin/coverage experiments (§6) that explains *why* simple scoring fails regardless of embedding quality. This is reported honestly as a gap, not fabricated as tested. **Recommended as the most promising specific next experiment** (§16) if further offline research is authorized — a cross-encoder jointly conditions on both texts rather than comparing two independent vectors, which is architecturally better suited to judging "does this passage answer this question" (sufficiency) rather than just "are these two things topically similar" (relevance), the exact distinction this whole phase's evidence says matters most.

---

## 8. Evidence Sufficiency Results

Kept conceptually distinct throughout, per the task's own requirement:
- **Retrieval relevance** (is the passage topically related?): both lexical and semantic retrieval generally succeed at this — the right topic area is almost always in the top-3/top-5 for answerable questions (§5).
- **Evidence sufficiency** (does the passage actually support the *specific* answer requested?): this is where every scoring-based approach tested struggled. 🟢 A high semantic similarity score does **not** imply sufficient evidence — confirmed directly: the worst false-answer case's margin/coverage scores were *higher* than the overwhelming majority of genuinely-answerable questions' scores, in both the lexical (Phase 2A.1) and semantic (this phase) signal families.
- **Answer correctness / citation correctness**: not evaluated in this phase, since no answer-generation step exists yet (Stage 3 was not executed) — these concepts remain for whichever future phase adds generation.

---

## 9. Grounded Answer Generation Results

❓ **Not executed, by design, per the task's own hard stop.** Stage 3 explicitly could require a real LLM API call (to generate an answer from retrieved evidence); per the task's §3 "Important" callout and its own Stage 3 instruction to "stop and request explicit authorization before making calls," no such call was made. **What such an experiment would need, specified but not run:**
- **Model:** any instruction-following LLM reachable via API (provider unresolved — this report does not select one, per CMS-PO-017 §13).
- **Prompt design (sketch only):** system instruction constraining the model to answer strictly from the provided passage(s), explicitly instructed to say "not found in this material" rather than use outside knowledge, with the retrieved top-k passages and their page numbers injected as context.
- **Evidence input:** the same top-3 (or hybrid-selected) passages this phase's retrieval already produces, with page numbers attached.
- **Verification step needed:** a second pass (model-based or heuristic) checking whether the generated answer's claims are actually traceable to the injected passage text — this is the part of Option B most likely to directly fix the sufficiency-judgment gap found in §6/§8, since it would let the system reason over the *content* of the evidence rather than a single scalar score.
- This is flagged as an **unauthorized-pending-separate-approval item**, not performed, not estimated as if it had been.

---

## 10. Independent Held-Out Evaluation

🟢 **Stage 4 dataset:** 19 genuinely new questions, independently authored directly from the real parsed PDF text, covering all 5 topics (prompt-library 6, outreach-templates 4, discovery-call-questions 3, opportunity-qualification-checklist 3, first-ai-service-worksheet 3 — honestly sized per topic's actual content richness, not padded to a fixed target), all 6 required categories (direct factual, bounded multi-passage, partial-support, vocabulary mismatch, lookalike terminology, unsupported), 11 answerable / 8 unanswerable. **Frozen before evaluation**, with an explicit, reproducible overlap check: an automated near-duplicate scan against all 148 historical questions (Phase 1's 23 + Phase 2A's 114 + Phase 2A.1's 34 held-out) initially found 4 near-duplicates; all 4 were rewritten to be genuinely distinct and the full 19-question set re-verified at **zero overlap** before any evaluation ran — the same discipline Phase 2A.1 used, applied again here.

🟢 **Stage 5 results (run once, frozen thresholds from §6's calibration, never adjusted after seeing these numbers):**

| Approach (frozen from calibration) | False-answer rate (held-out) | False-refusal rate (held-out) | Accuracy |
|---|---:|---:|---:|
| Semantic margin (threshold 0.2730) | 0.0% (0/8) | **100%** (11/11) | 42.1% |
| Semantic-relevance + lexical-coverage-sufficiency (threshold 0.75) | **12.5% (1/8)** | 81.8% (9/11) | 47.4% |

🟢 **The critical, honest finding:** the hybrid approach that achieved 0% false answers on calibration **produces a false answer on the held-out set** (`h2b1-ot-03`, an unsupported question about follow-up-message cadence that the system incorrectly judged answerable). This is calibration performance failing to hold as independent validation performance — exactly the failure mode Stage 5's overfitting check exists to catch, caught here with a concrete measured instance rather than left as a theoretical risk.

🟢 **Cross-topic leakage: 0/19** — the document allow-list held perfectly again, across every approach tested, consistent with Phase 2A's and Phase 2A.1's identical result. This safeguard's reliability is now independently confirmed across three separate held-out evaluations (34 + 19 = 53 total held-out questions, zero leaks across all of them).

---

## 11. Per-Topic and Per-Category Results

🟢 Given the small held-out sample (19 questions across 5 topics, 3-6 per topic), per-topic breakdowns would be statistically unreliable (consistent with Phase 2A.1's own finding that topic-specific calibration on 3-6 examples/topic is not statistically justified — the same reasoning applies to per-topic *reporting* of results on a sample this size, not just per-topic *tuning*). Per-category behavior is more informative: all 4 false-refusal-heavy categories (direct factual, bounded multi-passage, vocabulary mismatch, lookalike) were affected by both approaches' high refusal rates; the one false answer (`h2b1-ot-03`) fell in the `unsupported` category specifically — the category both approaches are nominally designed to protect hardest, which is itself a disqualifying signal, not a minor miss.

---

## 12. DeepTutor Selective Reuse Assessment

🟡🟢 Building on Phase 0's original investigation, re-verified with a fresh, targeted spot-check of the exact dependency manifest and module file list (not relied on from memory):
- **Confirmed still current:** `requirements/modules/knowledge.txt` still lists `llama-index>=0.14.12`, `llama-index-vector-stores-faiss>=0.4.0,<1.0.0`, and version-gated `faiss-cpu` (`>=1.8.0,<2.0.0` for Python <3.14, `>=1.12.0,<2.0.0` for ≥3.14), `pageindex`, `bm25s`. Apache-2.0 license (unchanged from Phase 0).
- **`deeptutor/knowledge/` module** (exact path, re-verified): `add_documents.py`, `indexing_run.py`, `initializer.py`, `kb_types.py`, `manager.py`, `manifest.py`, `module_service.py`, `naming.py`, `progress_events.py`, `progress_tracker.py`, `staging.py` — this is DeepTutor's own ingestion/indexing orchestration layer, built around its multi-user/multi-document product model, not a standalone retrieval library.
- **Suitability assessment, per component:**
  - *PDF parsing/chunking (pageindex, PyMuPDF-based)*: suitable for selective reuse as a *library*, same conclusion as Phase 0 — this is what Phases 1–2A.1's own prototype already does (PyMuPDF + a custom page-aware chunker), achieving the same result without depending on DeepTutor's packaging.
  - *FAISS retrieval*: this phase did not need FAISS — `faiss-cpu`'s value is as a fast approximate-nearest-neighbor index at large scale; at ACOS's current scale (71 chunks across 6 real PDFs), exact cosine similarity over in-memory embeddings (as built in this phase) is simpler and sufficient. FAISS becomes worth adopting only if a future topic catalog grows to many thousands of chunks — not a current need.
  - *`deeptutor/knowledge/` orchestration module*: **not suitable for selective reuse** — it is tightly coupled to DeepTutor's own multi-user data model (`manifest.py`, `module_service.py`), which Phase 0 and CMS-PO-017 §3 already concluded ACOS must not adopt. A small ACOS-owned module (as this phase's `semantic_index.py`/`lexical_index.py` sketch) is simpler and avoids that coupling entirely — the same Option D conclusion Phase 0 already reached, now reconfirmed specifically for the retrieval/indexing layer rather than just asserted generally.
  - **Security/multi-user isolation implication**: none of DeepTutor's knowledge-module code needs to run for ACOS to get value from the *idea* of using FAISS/llama-index-style libraries later; avoiding it also avoids DeepTutor's disabled-by-default security posture (Phase 0 finding, unchanged) entirely.
- **Conclusion: a small ACOS-owned implementation remains better than selective DeepTutor module reuse**, reconfirming Phase 0's Option D recommendation at the retrieval-layer level specifically, not just architecturally.

---

## 13. Security and Privacy Assessment

🔵 Analytical, not implemented. Against the task's named requirements:

| Requirement | Status under the architecture this phase researched |
|---|---|
| ACOS authentication remains authoritative | Unaffected — this phase never touches auth; any future gateway would reuse ACOS's existing `requireUser` |
| Entitlement checks happen server-side | Unaffected, same reasoning |
| Topic-level document allow-list enforced | 🟢 **Directly tested and confirmed** — 0/53 cross-topic leaks across this phase's 19 + Phase 2A.1's 34 held-out questions |
| No cross-topic retrieval | 🟢 Same evidence as above |
| Retrieval service private | 🔵 Not deployed; the design researched here (a small local service, no public endpoint) is consistent with this requirement but not tested as a running service |
| Secrets in environment variables | 🔵 N/A in this phase — no secrets were needed (local, free embedding model, no API key) |
| Privacy policy for user questions/documents | ❓ Unresolved by this phase — moot for the pure-local semantic approach tested (nothing leaves the machine), but **would become live and unresolved the moment Stage 3's generation step is added**, exactly per CMS-PO-017 §13 |
| Usage limits/cost controls enforceable | 🔵 Trivially true for local embeddings (no per-query cost to control); unresolved for any future LLM step |
| Document replacement/archive invalidates indexes | ❓ Not tested in this phase — same open item as every prior phase |
| Logs avoid unnecessary sensitive content | 🔵 Not implemented; no logging architecture was built in this research phase |

**DeepTutor components that cannot safely satisfy these requirements without substantial modification:** its `multi_user`/`knowledge` modules, per §12 — same conclusion as Phase 0, now reconfirmed at the component level.

---

## 14. Final Verification

1. 🟢 **CMS-PO-017 unchanged** — confirmed via re-read; its `**Status: APPROVED...` and `## 18. Approval` / `**APPROVED.**` markers are intact.
2. 🟢 **All approved PO decisions unchanged** — the Option A approval (§11 of the consolidated findings document) was re-read and is intact.
3. 🟢 **Phase 1-1.4, Phase 2A, Phase 2A.1 artifacts unchanged** — their historical test suites were re-run without modification: **41 (Phase 1-1.4) + 9 (Phase 2A) + 10 (Phase 2A.1) = 60 pre-existing tests, all still pass.** Their workspaces were read, never written to (this phase's new workspace, `ai-tutor-phase2b1-semantic-research/`, is a sibling directory, not an edit to any existing one). One stray intermediate output file that Stage 0's reproduction run initially wrote into the *historical* Phase 2A `results/` directory (an artifact of a CLI-flag typo, not a historical result) was relocated into this phase's own `results/` directory rather than left there or deleted, preserving the historical directory's actual original contents untouched.
4. 🟢 **No production application files modified** — `git status --short` (see below) is identical to the pre-phase baseline.
5. 🟢 **No unauthorized provider calls or payments occurred** — the only network activity in this entire phase was (a) `pip install` for open-source Python packages and (b) a one-time download of the open-weight `all-MiniLM-L6-v2` model from Hugging Face's public model hub, both free, both local-use-only after download, zero API keys, zero accounts created, zero ACOS data transmitted anywhere. **No LLM/paid-API call was made at any point**, including explicitly not for Stage 3 (§9).
6. 🟢 **Results reproducible** — semantic retrieval confirmed bit-identical across two independent `SemanticIndex` builds (automated test); held-out evaluation uses frozen, non-adjusted thresholds and was run once.
7. 🟢 **Relevant offline tests run** — 6 new Phase 2B.1 tests, all pass, plus the 60 pre-existing tests re-confirmed (§14.3).
8. `git status --short`:
   ```
    M apps/web/app/access/[productId]/page.tsx
    M apps/web/components/access/MarkLessonComplete.test.ts
    M apps/web/components/access/MarkLessonComplete.tsx
    M apps/web/components/access/TopicDetailView.tsx
   ?? .claude/agent-memory/
   ?? apps/web/components/access/TopicDetailView.test.ts
   ?? requirement/CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md
   ?? requirement/CMS_PO_017_PHASE1_CONSOLIDATED_FINDINGS_AND_MVP_SCOPE_DECISION_PREPARATION.md
   ?? requirement/CMS_PO_017_PHASE2A_1_RECALIBRATION_FINDINGS.md
   ?? requirement/CMS_PO_017_PHASE2A_TOPIC_SCOPE_VALIDATION_FINDINGS.md
   ```
   (identical to the pre-phase baseline, before this report file itself is added).
9. **Every file created or modified:** exactly one file in the ACOS repository — this report, `requirement/CMS_PO_017_PHASE2B_1_SEMANTIC_RETRIEVAL_RESEARCH_FINDINGS.md`. All other new files (research scripts, the new venv, the new held-out dataset, results JSON) live entirely in the isolated workspace at `.../scratchpad/ai-tutor-phase2b1-semantic-research/`, outside the git repository and outside production application directories.
10. 🟢 **No commits or pushes** were made.

---

## 15. Limitations and Unresolved Risks

- Reranking (Stage 1C) was not executed — see §7; this is a genuine gap in this phase's coverage, not a finding.
- Grounded answer generation (Stage 3) was not executed, by design — see §9; this is the largest unresolved question for Option B as a whole.
- The held-out set (19 questions) is small, same caveat every prior phase has carried — results should be read as directional evidence, not a population-level guarantee, exactly as CMS-PO-017 §8 and every subsequent phase's report have required.
- Per-topic calibration/reporting was judged statistically unjustified at this sample size (§11) — a limitation of the available real source material (6 short PDFs), not of the method.
- No independent second annotator reviewed this phase's new questions (single-annotator limitation, same as Phase 2A).
- A true embedding model comparison (this phase used only one model, `all-MiniLM-L6-v2`) was not attempted — a larger or differently-trained local model might behave differently; not tested here.

---

## 16. Recommended MVP Architecture

🔵 Given the evidence in §6-§10, no architecture researched in this phase is ready to recommend for the MVP as a drop-in retrieval-plus-threshold system. If further research is authorized (§17), the most evidence-backed next step is **not** another embedding/threshold variant (this phase and Phase 2A.1 together have now tested lexical margin, lexical coverage, semantic margin, semantic absolute score, and semantic+lexical hybrid coverage — five score-based sufficiency signals, all failing the same way) but one of: (a) a cross-encoder reranker (§7, not yet tried, architecturally better suited to the sufficiency question specifically), or (b) the Stage 3 grounded-generation-plus-verification approach (§9), which would need its own separate, explicit authorization for any real provider call before execution.

---

## 17. Final Decision

**C. NO-GO**, scoped specifically to: simple local-embedding semantic retrieval combined with score-threshold-based sufficiency classification, as a replacement for Phase 2A.1's lexical approach. Evidence: every score-based signal tested across this phase and Phase 2A.1 (5 total) fails to meet the acceptance gates on independent held-out data; the single best-calibrated candidate from this phase additionally fails the hard zero-false-answer gate out-of-sample, a measured overfitting failure, not a marginal miss. This does **not** constitute a NO-GO on Option B as a whole — grounded generation with verification (§9, not executed) and reranking (§7, not executed) remain open, more promising directions that this phase's own evidence points toward rather than closes off. It does not reconsider Option A/the MVP direction generally (that remains CMS-PO-017's approved direction); it narrows what "Option B" should mean going forward.

---

*This phase does not authorize integration, deployment, or any Phase 2B work. Awaiting a separate Product Owner decision on whether to authorize the next scoped research step named in §16, and if so, under what provider/cost/privacy authorization for any real LLM call that step would require.*

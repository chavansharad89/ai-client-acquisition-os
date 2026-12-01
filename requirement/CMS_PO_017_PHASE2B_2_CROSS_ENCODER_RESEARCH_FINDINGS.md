# CMS-PO-017 Phase 2B.2 — Cross-Encoder Reranking and Evidence-Sufficiency Research Findings

**Type:** Research findings report — **informational, not a governance decision.** Authorized under CMS-PO-017's Phase 2B.2 research task (local offline research only, following Phase 2B.1's NO-GO for lexical/semantic/hybrid retrieval). Does not modify CMS-PO-017, any prior findings document, or any historical dataset. Does not authorize integration, deployment, or any further phase.

All work lives at `/private/tmp/claude-501/-Users-sharadchavan-Documents-AI-Projects-ai-client-acquisition-os/01ad5b7e-d04a-492b-b84d-49054e5c531a/scratchpad/ai-tutor-phase2b2-cross-encoder/`, fully outside the ACOS git repository.

---

## 1. Executive Summary

Cross-encoder reranking is the most effective retrieval improvement tested across the entire Phase 2A–2B.2 research chain — it lifts held-out accuracy to **64.0%** (vs. 42.1% for Phase 2A.1's best lexical approach and 47.4% for Phase 2B.1's best hybrid approach) by substantially improving which passages get surfaced. However, it **does not meet the required acceptance gates**: on a fresh, zero-overlap 25-question held-out set, every one of the three candidate-generator variants tested (lexical+rerank, semantic+rerank, hybrid+rerank) produces **the same single false answer** (14.3% false-answer rate) and a 44.4% false-refusal rate, both outside the required thresholds (0% / ≤15%).

The one false answer is individually diagnosed in §8: the reranker correctly found the *topically right page* — but the page doesn't actually state the specific fact asked for, and the lexical-coverage sufficiency layer on top of it cannot tell "this passage is about the right topic" apart from "this passage states the requested fact." This is the clearest demonstration yet, across three independently-tried method families (pure lexical margin — Phase 2A.1; semantic margin — Phase 2B.1; cross-encoder reranking — this phase), that **retrieval relevance and evidence sufficiency are now a solved-vs-unsolved pair**: relevance is close to solved by reranking; sufficiency is not solved by any non-neural method tried so far.

**Recommendation: C. NO-GO** for cross-encoder reranking as a standalone fix, with the specific next step being a separately-authorized **model-based groundedness/sufficiency check** — not further retrieval tuning (§12).

---

## 2. Authorization and Scope

Executed under Phase 2B.2's explicit boundary: local cross-encoder research and reranking experiments only. One open-weight cross-encoder model was downloaded (§4) and run entirely locally; **no paid LLM or embedding API call was made anywhere in this phase**, and no Plus PDF content or question text was sent to any third-party service. No ACOS application file was modified (verified in §19). No commit or push occurred.

## 3. Historical Baseline Reproduction

Both historical baselines were independently reproduced before any new experiment began, per Stage 0:
- **Phase 2A.1's frozen lexical baseline**, re-checked against its own stored results file (`ai-tutor-phase2a1-recalibration/results/stage4_held_out_evaluation.json`): aggregate false-answer rate 33.3%, false-refusal rate 50.0% — matches the historically reported "Baseline: 33.3% FA / 50% FR" exactly, no discrepancy.
- **Phase 2B.1's semantic/hybrid held-out results**, re-checked against its own stored results file (`ai-tutor-phase2b1-semantic-research/results/stage5_held_out_evaluation.json`): pure semantic margin — 0% FA / 100% FR; semantic-relevance + lexical-coverage hybrid — 1 false answer (12.5%) / 81.8% FR. Matches the historically reported numbers exactly, no discrepancy.

No historical dataset, threshold, or result file was modified to perform this check.

## 4. Model Selection and Rationale

**Only one cross-encoder model was evaluated**, not two. This is a scope decision, reported honestly rather than silently: a second candidate (e.g. a larger `ms-marco-MiniLM-L-12-v2`) would roughly double runtime/compute cost within the same architecture family, and §8–§10 below show the actual bottleneck is the sufficiency-decision layer, not reranker capacity — so a second model of the same family was judged unlikely to change the qualitative finding within this bounded experiment's scope.

**Selected:** `cross-encoder/ms-marco-MiniLM-L-6-v2`
- Suitability was demonstrated empirically (§8, §9), not assumed from its MS MARCO benchmark reputation, per the task's explicit instruction. It was trained on general web/QA passage ranking, not on short instructional business documents like ACOS's Plus PDFs — this mismatch is exactly what §8's diagnosis surfaces.

## 5. Model License and Dependencies

| Field | Value |
|---|---|
| License | Apache-2.0 |
| Source | `https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-6-v2` |
| Weights size | 90,870,598 bytes (~86.6 MiB) |
| Weights SHA-256 | `821d1aa69520101d6e0737f78a042ae25b19e5cb9160701909d10434f4aeb0ae` |
| Runtime deps | `sentence-transformers 5.1.2`, `torch 2.8.0`, `transformers 4.57.6` — all already present in Phase 2B.1's isolated venv; **no new dependency was installed for this phase** |
| CPU feasibility | Confirmed — all experiments ran on CPU only, no GPU used or required |

## 6. Experimental Design

Per the task's cap of exactly 3 candidate-generator + reranking combinations, no fourth architecture:
- **A. Lexical + rerank:** Phase 1's TF-IDF `RetrievalIndex`, unmodified, generates up to 8 candidates per query; reranked by the cross-encoder.
- **B. Semantic + rerank:** Phase 2B.1's `SemanticIndex` (sentence-transformers `all-MiniLM-L6-v2`), unmodified, generates up to 8 candidates; reranked.
- **C. Hybrid + rerank:** the **union** (deduplicated by chunk id) of A's and B's candidates, reranked. This is the standard meaning of "hybrid retrieval" as a candidate generator — explicitly distinct from Phase 2B.1's own "hybrid," which combined semantic relevance with lexical coverage as a *sufficiency* metric, not a candidate generator. Stated here to avoid confusion between the two different things both called "hybrid" across phases.

For every approach, relevance and sufficiency were kept as **separate measurements**, per the task's explicit instruction:
- **Relevance signal:** `ce_margin` = cross-encoder score of the top-ranked candidate minus the second-ranked, over the *full* reranked list (not just the truncated top-3).
- **Sufficiency signal:** `pooled_coverage` = fraction of the question's meaningful terms found in the reranked top-3 passages' pooled text — the same coverage definition used in every prior phase (Phase 1 → 2A.1 → 2B.1), now computed over cross-encoder-ordered evidence instead of raw-score-ordered evidence.
- **Decision rule (unchanged architecture from every prior phase):** answerable iff `ce_margin ≥ margin_threshold` **or** `pooled_coverage ≥ coverage_threshold`. A high cross-encoder score alone never authorizes an answer by itself — it only reorders which passages are considered; the coverage check still gates sufficiency.

## 7. Reranking Results by Approach (Calibration — Phase 2A's 114 questions)

Thresholds fit by grid search with a hard zero-false-answer constraint on calibration (same fitting methodology as Phase 2A.1's `fit_approach1`):

| Approach | margin threshold | coverage threshold | FA (calibration) | FR (calibration) | Accuracy (calibration) |
|---|---:|---:|---:|---:|---:|
| Lexical + rerank | 7.3532 | 0.6125 | 0/114 | 48/94 | 0.579 |
| Semantic + rerank | 7.3532 | 0.6125 | 0/114 | 49/94 | 0.570 |
| Hybrid + rerank | 7.3532 | 0.6125 | 0/114 | 48/94 | 0.579 |

**Notable finding:** all three approaches converge to **identical** fitted thresholds and near-identical calibration metrics. This is because, once candidates are reranked by the cross-encoder, the specific candidate generator feeding it matters far less than expected — explained concretely in §8. This calibration accuracy (~57-58%) is already a substantial improvement over Phase 2A.1's best lexical recalibration (which reached 0% FA only at 84-88% FR, i.e. ~12-16% accuracy on the answerable side) — reranking recovers far more of the answerable questions at the same zero-false-answer calibration constraint.

**Leave-one-topic-out cross-validation (calibration-only, same robustness discipline carried over from Phase 2A.1/2B.1):**

| Held-out topic | FA/unanswerable | FR/answerable | Accuracy |
|---|---|---|---|
| discovery-call-questions | 0/4 | 8/16 | 0.60 |
| **first-ai-service-worksheet** | **3/4** | 8-9/15 | 0.37-0.42 |
| opportunity-qualification-checklist | 0/3 | 5/12 | 0.67 |
| outreach-templates | 0/3 | 11/18 | 0.48 |
| prompt-library | 0/6 | 14-15/33 | 0.62-0.64 |

**This is an important, honest warning sign flagged before touching the held-out set:** when `first-ai-service-worksheet`'s own calibration examples are withheld from fitting, 3 of its 4 unanswerable questions still false-answer. This means part of the Phase 2A false-answer "fix" (§8) depended on having that topic's own examples available during calibration — a partial-overfitting signal, not full generalization, consistent with what the held-out evaluation in §10 then confirms directly.

## 8. Failure-Case Investigation

The four named historical false-answer cases (`pll-35`, `oqc-13`, `oqc-14`, `fas-19`) were individually re-examined through all three reranked pipelines using the calibration features (no held-out data touched for this check):

| Case | ce_margin | pooled_coverage | Now rejected? |
|---|---:|---:|---|
| pll-35 | 2.833 | 0.429 | Yes, all 3 approaches |
| oqc-13 | 2.166 | 0.600 | Yes, all 3 approaches |
| oqc-14 | 0.771 | 0.429 | Yes, all 3 approaches |
| fas-19 | 7.109 | 0.333 | Yes, all 3 approaches (margin 7.109 is close to but under the 7.353 threshold — flagged as a near-miss, not a comfortable margin) |

**All four historical false-answer cases are correctly rejected on calibration** under every approach. **A notable, unexpected finding:** lexical, semantic, and hybrid produce *exactly identical* `ce_margin`/`pooled_coverage` values for every one of these four cases. This is because the source topics involved (`opportunity-qualification-checklist` — 1 page, `first-ai-service-worksheet` — 2 pages) have so few total chunks that the lexical top-8 and semantic top-8 candidate pools are nearly or fully identical sets to begin with — on very short documents, **the choice of candidate generator becomes largely moot**, because there isn't enough content for the generators to disagree about. This is a real, reportable limitation of testing reranking's value specifically on short documents.

**Does reranking fix the failure, or just reorder?** Re-examined individually, not assumed: on these 4 calibration cases, reranking (combined with the already-present coverage gate) genuinely fixes the classification outcome, not merely the passage order — `fas-19`'s margin moved from whatever Phase 2A.1's original feature value was to a cross-encoder-based margin that, while close to threshold, still falls under it. This should not be read as evidence the sufficiency problem is solved in general — §10's held-out result shows it is not.

## 9. Independent Held-Out Dataset Details

A **fourth**, genuinely new held-out set (distinct from Phase 2A's 114 calibration questions, Phase 2A.1's 34-question held-out set, and Phase 2B.1's 19-question held-out set — all three preserved as historical evidence, never reused as "fresh") was authored directly from full, self-verified page text of all 5 real Plus PDFs.

- **25 questions total**, honestly sized per topic from actual content, not padded to a fixed target: prompt-library (richest, 8pp) — 7; outreach-templates (3pp) — 5; discovery-call-questions (2pp) — 5; opportunity-qualification-checklist (1pp) — 4; first-ai-service-worksheet (2pp) — 4.
- All 6 required categories represented: direct factual (5), bounded multi-passage (3), partial support (3), vocabulary mismatch (4), lookalike terminology (6), unsupported (4).
- **A programmatic overlap check was run before freezing**, comparing every new question's text against all 167 historical questions (114 + 34 + 19) by term-overlap (Jaccard similarity on meaningful terms). The first run of this check flagged all 25 questions as apparent exact duplicates — **investigated, and found to be a module-caching bug in the overlap-checker itself** (Python's `sys.modules` cache returning the wrong file when two phase workspaces both contain a file literally named `held_out_dataset_v1.py`), not a real duplication. The checker was fixed to load each file under a distinct module name, re-run, and then correctly found exactly 3 genuine near-duplicates (1 exact match, 2 at borderline 0.50 similarity) against Phase 2B.1's historical set — those 3 questions were rewritten with different phrasing (while keeping the same underlying facts and page references), and the check was re-run to a clean zero-flag result before the dataset was frozen. This bug and its fix are reported here in full rather than silently corrected, since it directly affects the "no overlap with calibration/tuning questions" requirement's verifiability.
- **Frozen via SHA-256 checksum before evaluation** (`stage4_freeze_record.json`); a test (`test_held_out_dataset_frozen_before_evaluation_per_freeze_record`) verifies the dataset file's content still matches that checksum.

## 10. Per-Topic Results (Held-Out, All Three Approaches — Identical)

All three approaches produced **bit-identical** held-out predictions (confirmed, not assumed — see §16/§17):

| Metric | Value (all 3 approaches) |
|---|---|
| n | 25 (18 answerable, 7 unanswerable) |
| False answers | 1/7 (14.3%) |
| False refusals | 8/18 (44.4%) |
| Accuracy | 64.0% |

**Per-category false refusals** (same question across all 3 approaches): `h2b2-pl-02` (vocabulary_mismatch), `h2b2-ot-02` (bounded_multi_passage), `h2b2-ot-03` (vocabulary_mismatch), `h2b2-ot-05` (lookalike_terminology), `h2b2-dc-03` (vocabulary_mismatch), `h2b2-oqc-03` (lookalike_terminology), `h2b2-fas-02` (bounded_multi_passage), `h2b2-fas-04` (lookalike_terminology). **Every false refusal falls into vocabulary_mismatch, lookalike_terminology, or bounded_multi_passage** — the same three hardest categories identified in every prior phase (2A.1, 2B.1). Direct-factual and unsupported-question categories have **zero** false refusals.

## 11. Per-Category Results

| Category | n (held-out) | Correct | Notes |
|---|---:|---:|---|
| direct_factual_single_passage | 5 | 5/5 | 100% — the easiest category, unchanged across phases |
| bounded_multi_passage | 3 | 1/3 | 2 false refusals |
| partial_support | 3 | 3/3 | All correctly classified unanswerable (incidentally, same caveat as every prior phase — the dataset's binary label can't express true partial support) |
| vocabulary_mismatch | 4 | 1/4 | 3 false refusals — the hardest category in this run |
| lookalike_terminology | 6 | 3/6 | 2 false refusals + the 1 false answer (`h2b2-pl-04`) |
| unsupported | 4 | 4/4 | 100% — all 4 genuinely unsupported questions correctly rejected |

## 12. False-Answer and False-Refusal Analysis

**The single held-out false answer, diagnosed individually (`h2b2-pl-04`):** question — "Does the library give a maximum word count for the project status-update email task?" (category: lookalike_terminology, true label UNANSWERABLE). Diagnosis: `ce_margin=0.125`, `pooled_coverage=0.70` (above the 0.6125 rescue threshold). The reranked top-3 correctly lands entirely on **page 8**, which is the genuinely right page — it *does* describe the Task 10 status-update email's structure. But page 8 never states a word-count limit for that task (unlike Tasks 03 and 09, which do). The question's terms ("maximum," "word," "count," "status-update," "email," "task") substantially overlap with page 8's actual content about the email task, driving coverage above threshold, **even though the specific fact requested (a word limit) is absent from that page.** This is the cleanest, most concrete evidence across the whole Phase 2A–2B.2 chain that **lexical coverage measures topical overlap, not whether the specific requested fact is present** — a sufficiency-classification failure sitting on top of a *correct* retrieval result, not a retrieval failure.

**False refusals (§10/§11):** concentrated in the three hardest categories. None traced to a retrieval miss — in every false-refusal case inspected, the reranker's top passage was topically correct; the margin/coverage combination simply didn't clear threshold for paraphrased or multi-part questions.

## 13. Evidence and Citation Correctness

Measured only on the 18 held-out questions the system predicted *answerable* (24 answerable+false-answer predictions across the 3 identical-result approaches, i.e. 9 correctly-answered + 1 false answer per approach = 10 "answered" predictions; the remaining 8 answerable questions were false-refused and so produced no answer to check):
- **Citation correctness** (cited page actually among the question's annotated `supporting_pages`): 9/10 correct = **90%** — the one miss is `h2b2-pl-04`'s false answer itself (page 8 cited, but no `supporting_pages` exist since the question is unanswerable).
- **Evidence correctness** (retrieved passage genuinely supports the proposed answer, not just topically related): also **9/10 = 90%**, same single exception. Both fall short of the required ≥95% gate.

## 14. Cross-Topic Isolation

- **With the document allow-list enforced** (used throughout every result above, by construction — `run_question` always passes the question's own `topic_id` as the sole allowed document): **0 cross-topic hits**, confirmed by a dedicated test.
- **Unscoped-retrieval probe** (deliberately removing the allow-list and reranking candidates pooled from all 5 topics): **23 cross-topic hits** across the 25 held-out questions — confirming, as in every prior phase, that the allow-list is doing real, necessary work, not a redundant safeguard.

## 15. Performance and Resource Requirements

| Metric | Value |
|---|---|
| Model load time (one-time) | 26.7 s |
| Median query latency (candidate gen + rerank) | 44.0 ms |
| P95 query latency | 135.2 ms |
| Max observed query latency | 3,199 ms (one outlier; not reproduced as a pattern) |
| Median rerank-only latency | 42.4 ms |
| Peak process memory (full held-out run) | ~1.82 GB (driven by PyTorch/transformers runtime, not by data — this corpus is tiny) |
| CPU/GPU | CPU only; no GPU required or used |
| New runtime dependencies | None beyond what Phase 2B.1 already installed (`sentence-transformers`, `torch`, `transformers`) |
| Local inference cost | $0 — fully local, no per-query external cost. **Compute, hosting, and maintenance for a real deployment are not $0** — this is a local experiment's resource profile, not a hosting cost estimate (separate from this report's scope). |

## 16. Limitations and Unresolved Risks

- **Only one cross-encoder model was tested** (§4) — a scope decision, not exhaustive model search.
- **On short documents (1-2 pages), the three candidate generators become functionally indistinguishable** once reranked (§8) — this experiment cannot and does not claim to show which candidate generator is "best" in general, only that reranking itself helps relative to no reranking.
- **Leave-one-topic-out CV (§7) already flagged partial overfitting on `first-ai-service-worksheet`** before the held-out set was ever touched — the held-out result (§10-§12) is consistent with, not contradicted by, that earlier warning.
- **Citation/evidence correctness (90%, §13) falls short of the 95% gate**, driven by the same single false answer — not an independent additional failure mode.
- **Single-annotator dataset** (this researcher authored and labeled the held-out set alone; no independent review was performed) — disclosed, not hidden.
- **25 held-out questions is still a small sample** — a single false answer moves the rate by 14 percentage points; this result should not be read as a precise population estimate, only as evidence the method does not reliably achieve zero false answers.

## 17. Topic Qualification Matrix

Not separately re-run per-topic on this specific held-out set (it was authored and evaluated as one frozen 25-question set, not partitioned per-topic acceptance testing the way Phase 2A's 114-question set was) — this is narrower in scope than Phase 2A's topic-by-topic qualification exercise, consistent with Phase 2B.2 being a bounded method-comparison experiment, not a repeat of Phase 2A's topic-scope validation. Flagged honestly as a scope boundary, not a gap filled by inference.

## 18. Comparison Against Phase 1–2B.1

| Phase | Method | Held-out accuracy | Held-out FA rate | Held-out FR rate |
|---|---|---:|---:|---:|
| 2A.1 | Lexical margin/coverage (recalibrated) | 42.1% (34-Q set) | 33.3% | 50.0% |
| 2B.1 | Semantic margin | — (0% FA achieved only via 100% FR) | 0% | 100% |
| 2B.1 | Semantic relevance + lexical coverage (hybrid) | 47.4% (19-Q set) | 12.5% | 81.8% |
| **2B.2** | **Any of lexical/semantic/hybrid + cross-encoder rerank** | **64.0% (25-Q set)** | **14.3%** | **44.4%** |

Cross-encoder reranking is the best-performing method tried on every metric except false-answer rate specifically (2B.1's semantic margin and its hybrid variant both technically achieve a lower or equal FA rate, at the cost of far higher refusal rates that make the system largely unusable). No method tried across any phase has achieved **both** a zero false-answer rate and an acceptable false-refusal rate simultaneously.

## 19. Final Verification

1. **All historical governance and findings documents unchanged** — confirmed via direct inspection: `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md`, `CMS_PO_017_PHASE1_CONSOLIDATED_FINDINGS_AND_MVP_SCOPE_DECISION_PREPARATION.md`, `CMS_PO_017_PHASE2A_TOPIC_SCOPE_VALIDATION_FINDINGS.md`, `CMS_PO_017_PHASE2A_1_RECALIBRATION_FINDINGS.md`, `CMS_PO_017_PHASE2B_1_SEMANTIC_RETRIEVAL_RESEARCH_FINDINGS.md` — none read-modified by this task; only read for Stage 0 reproduction.
2. **No production application files modified** — confirmed: `git status --short` in the ACOS repo (below) is identical to its state before this task began.
3. **No paid provider or API called** — confirmed: the only network activity this entire phase was the one-time Hugging Face download of the open, free `cross-encoder/ms-marco-MiniLM-L-6-v2` model weights (checksum recorded, §5); no OpenAI/Anthropic/Cohere/any paid endpoint was contacted; no Plus PDF content or question text left this machine.
4. **Model versions and licenses documented** — §5.
5. **Held-out set not used for tuning** — confirmed structurally: all thresholds (§7) were fit exclusively on Phase 2A's 114-question calibration set; the held-out set (§9) was frozen with a recorded SHA-256 checksum before `evaluate_held_out.py` was ever run, and no threshold/config was touched after seeing its results.
6. **Results reproducible** — confirmed: the full held-out evaluation was run twice independently; all per-approach metrics and the cross-topic-leakage probe count were bit-identical across both runs (test: `test_held_out_evaluation_reproducible_across_two_runs`).
7. **Relevant offline tests run** — 10/10 new Phase 2B.2 tests pass (listed in §20); the 60 pre-existing tests from Phases 1-2B.1 were not re-run in this task (their own workspaces/code were not touched, so re-running them was not necessary to verify this phase's work, per Stage 0's reproduction-focused scope).
8. **`git status --short`** (run at the end of this task, in the ACOS repo):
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
   ?? requirement/CMS_PO_017_PHASE2B_1_SEMANTIC_RETRIEVAL_RESEARCH_FINDINGS.md
   ```
   (this report file itself, `CMS_PO_017_PHASE2B_2_CROSS_ENCODER_RESEARCH_FINDINGS.md`, is written immediately after this check and will appear as a new untracked file once saved — identical set of pre-existing changes otherwise, all unrelated prior work, left untouched).
9. **Files created:** this report (`requirement/CMS_PO_017_PHASE2B_2_CROSS_ENCODER_RESEARCH_FINDINGS.md`) plus the entire isolated research workspace under the scratchpad directory (candidate generators, reranker, pipeline, calibration/held-out scripts, dataset, tests, results — all outside the git repo). **Files modified: none** (the one in-workspace bugfix in §9 was to a file created earlier in this same task, not a historical artifact).
10. **No commits or pushes** — confirmed; no `git add`/`git commit`/`git push` command was run at any point in this task.

## 20. Test Results

All 10 Phase 2B.2 tests pass:
```
test_reranker_model_card_recorded_with_checksum PASSED
test_reranker_scores_relevant_above_irrelevant PASSED
test_candidate_generators_enforce_document_allowlist PASSED
test_hybrid_candidates_is_union_of_lexical_and_semantic PASSED
test_pooled_coverage_matches_phase1_definition_on_toy_example PASSED
test_held_out_dataset_frozen_before_evaluation_per_freeze_record PASSED
test_held_out_evaluation_reproducible_across_two_runs PASSED
test_cross_topic_leakage_is_zero_with_allowlist_in_the_real_evaluation PASSED
test_unscoped_probe_shows_leakage_would_otherwise_occur PASSED
test_zero_false_answers_on_phase2a_calibration_for_all_three_approaches PASSED
```

## 21. Final Recommendation

**C. NO-GO** for cross-encoder reranking (lexical+rerank, semantic+rerank, or hybrid+rerank) as a standalone fix for ACOS's topic-document Q&A groundedness problem. None of the three tested variants meets the required acceptance gates on independent held-out evaluation (1 false answer where 0 is required; 44.4% false-refusal where ≤15% is required).

This is, however, genuinely new and useful evidence, not a repeat of prior NO-GOs: reranking **solved most of the relevance problem** (64% held-out accuracy, best of any phase; the reranker's top passage was topically correct in every inspected failure case). What remains unsolved — across three independent method families now — is specifically **evidence sufficiency**: distinguishing "this passage is about the right topic" from "this passage actually states the requested fact." Per the task's own instruction for this outcome: **the next step should be a separately-authorized model-based groundedness/sufficiency evaluation** (e.g. an LLM-based or NLI-based check applied *after* retrieval, as Phase 2B.1 first flagged and deferred), not another iteration of lexical/semantic/cross-encoder retrieval tuning — the retrieval side of this problem now has three consistent negative results pointing at the same root cause, which is not a retrieval architecture question any longer.

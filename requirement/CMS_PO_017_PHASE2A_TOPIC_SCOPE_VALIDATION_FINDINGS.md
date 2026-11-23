# CMS-PO-017 Phase 2A — MVP Topic-Scope Validation: Findings Report

**Type:** Findings/evaluation report — **PROPOSED, PENDING PRODUCT OWNER REVIEW.** This document reports the results of Phase 2A, executed under CMS-PO-017 §11.2's authorization. **It is not itself a PO decision, does not modify CMS-PO-017 or the Option A approval, and does not authorize any further work** (Phase 2B, ACOS integration, LLM/provider work, or learner-facing anything remain unauthorized — see §3).

**Headline finding:** none of the 5 evaluated topics PASS the frozen Stage 2 acceptance criteria when the existing (unmodified) Phase 1.2+1.4 retrieval baseline — using its thresholds exactly as calibrated on the original 23-question benchmark — is tested against a larger, independently-authored, per-topic evaluation set. All 5 topics are **FAIL**. The critical cross-topic document-isolation property (§7 of CMS-PO-017) held perfectly — **zero leakage across all 114 new questions** — but false-answer and false-refusal rates both exceed the frozen thresholds on every topic. This is reported honestly as a negative result, not worked around.

---

## 1. Executive Summary

Phase 2A evaluated 5 candidate ACOS Plus topics (6th candidate deferred, see §4) against an independently-built, 114-question evaluation set (far larger than the original 23-question Phase 1 benchmark), using the unmodified, already-validated Phase 1.2 (margin + pooled-coverage rescue) + Phase 1.4 (gated decomposition) retrieval pipeline. **All 5 topics FAIL** the frozen acceptance criteria. The document-allow-list cross-topic isolation mechanism worked perfectly (0 leaks, confirmed against an explicit unscoped-retrieval probe that shows 11-17 cross-topic hits per topic would have occurred without it). The dominant failure mode is that the thresholds calibrated on the original small benchmark do **not** generalize: false-refusal rates of 20-67% (vs. the ≤15% criterion) and, on 2 of 5 topics, false answers that stay correctly *within* the topic's own document (no leakage) but are nonetheless wrong. **Recommendation: a scoped additional offline experiment (re-calibration/evaluation on a larger, more representative dataset) before any topic can be considered for Phase 2B** — not proceeding to Phase 2B now, and not rejecting the MVP approach outright (see §9).

---

## 2. Scope and Authorization Confirmation

Executed under CMS-PO-017 §11.2 (Phase 2A — MVP Topic-Scope Validation, authorized). Permitted work performed: reading existing Plus PDFs, inspecting existing prototype/evaluation code, creating a new versioned Phase 2A evaluation dataset with full annotations, running offline retrieval experiments, measuring topic-level results, adding offline evaluation scripts/tests, producing this findings report. **Not performed, and not authorized:** any `apps/web`/`apps/worker`/`packages/*` change, any ACOS API/UI/database change, any Python-service deployment, any LLM/embedding provider call, any auth/entitlement/document-access change, any commit or push, any learner-facing work. All evaluation ran locally and offline (confirmed — see §10).

---

## 3. Reproducibility Baseline (Stage 0)

Before any new work began, the existing Phase 1.2+1.4 decomposition evaluation (`evaluate_decomposition.py`) was rerun against the untouched original 23-question dataset. Result: `control_reproduced_phase1_2_numbers: true` — false-answer rate 0.0%, false-refusal rate 25.0%, overall accuracy 82.6090%, `ot-05` recovered, `pl-05` not recovered, reproducible across two runs — **identical to the historically reported Phase 1.2/1.4 numbers**. No discrepancy was found; Stage 1 proceeded on this confirmed baseline.

**Methodological note on thresholds:** Phase 2A reuses the **exact frozen threshold values** from the original Phase 1 calibration (margin threshold = 0.11743008727146487; pooled-coverage rescue threshold = 0.7738095238095238), applied as-is to the new 114-question dataset. No new threshold was calibrated on Phase 2A's own data — this is a genuine out-of-sample test of the existing baseline, consistent with Stage 2's frozen protocol ("no new retrieval method... no threshold adjustment after seeing results").

---

## 4. Candidate Topic Inventory

6 real Plus PDFs exist under `apps/web/content/ai_income_99/`. 5 were selected for full Phase 2A evaluation; 1 (`prospect-sources-checklist.pdf`) was deferred — not rejected on quality grounds, but because its table-of-sources structure is already represented in this round by `discovery-call-questions.pdf` and `opportunity-qualification-checklist.pdf`, and the task's own guidance targets "approximately 3-5" candidates. Full inventory, including page counts, structure, self-containedness, and known limitations for all 6, is retained in the isolated Phase 2A workspace at `data/stage1_candidate_inventory.json` (see §13 for the exact path). No course/topic ID was invented — CMS `content_items` IDs are not inspected or touched by this task; topic identity here is the PDF filename.

| Topic (PDF) | Pages | Selected |
|---|---:|---|
| `prompt-library.pdf` | 8 | Yes |
| `outreach-templates.pdf` | 3 | Yes |
| `discovery-call-questions.pdf` | 2 | Yes |
| `opportunity-qualification-checklist.pdf` | 1 | Yes |
| `first-ai-service-worksheet.pdf` | 2 | Yes |
| `prospect-sources-checklist.pdf` | 3 | Deferred (rationale above) |

---

## 5. Evaluation Protocol and Frozen Dataset Version

Protocol version 1.0, frozen **before** dataset authoring and **before** any evaluation run — recorded at `data/stage2_evaluation_protocol_v1.json` in the isolated workspace. Covers: the 6 question categories, the `ANSWERABLE`/`UNANSWERABLE` labels, partial-support annotation rules (a partial-support question is only labeled `ANSWERABLE` if the expected answer itself names the unsupported portion), an annotation-confidence scale, all 6 scoring formulas (§7), and the acceptance-criteria table (§8). **No protocol change occurred after results were seen** — version 1.0 is the only version, and this report's findings are scored against it unmodified, including the uncomfortable ones.

---

## 6. Question Distribution by Topic and Category

Target was 40 questions/topic (12/8/5/5/5/5 by category). **Actual achievable counts, reported honestly per Stage 3's explicit instruction not to fabricate:**

| Topic | factual | multi-passage | partial-support | vocab-mismatch | lookalike | unsupported | **Total** |
|---|---:|---:|---:|---:|---:|---:|---:|
| prompt-library | 12 | 8 | 4 | 5 | 5 | 5 | **39** |
| outreach-templates | 7 | 4 | 2 | 3 | 2 | 3 | **21** |
| discovery-call-questions | 7 | 3 | 2 | 3 | 2 | 3 | **20** |
| opportunity-qualification-checklist | 7 | 1 | 1 | 2 | 1 | 3 | **15** |
| first-ai-service-worksheet | 7 | 3 | 2 | 2 | 2 | 3 | **19** |
| **Total** | | | | | | | **114** |

prompt-library (8pp, richest) came closest to target; the four thinner topics (1-3pp each) fell well short, particularly on multi-passage, partial-support, and lookalike categories, which require more source material to construct genuinely (not fabricated). This shortfall is itself a finding: most ACOS Plus "topics" in this content set are short worksheets/checklists, not the kind of multi-page lesson document the original Phase 1-1.4 evaluation (built from the two longer documents) implicitly assumed.

---

## 7. Per-Topic Evaluation Results (Stage 4)

All metrics computed per the frozen formulas in §5/`stage2_evaluation_protocol_v1.json`. Full per-question rows retained at `results/phase2a_results_run1.json` in the isolated workspace.

| Topic | n | False-answer | False-refusal | Accuracy | Evidence correctness | Citation accuracy |
|---|---:|---:|---:|---:|---:|---:|
| prompt-library | 39 | 1/6 (16.7%) | 21/33 (63.6%) | 43.6% | 92.3% | 92.3% |
| outreach-templates | 21 | 0/3 (0.0%) | 12/18 (66.7%) | 42.9% | 100.0% | 100.0% |
| discovery-call-questions | 20 | 0/4 (0.0%) | 7/16 (43.8%) | 65.0% | 100.0% | 100.0% |
| opportunity-qualification-checklist | 15 | 2/3 (66.7%) | 8/12 (66.7%) | 33.3% | 66.7% | 66.7% |
| first-ai-service-worksheet | 19 | 1/4 (25.0%) | 3/15 (20.0%) | 78.9% | 92.3% | 92.3% |

Reproducibility: all 5 topics' per-question predictions were bit-identical across two independent full reruns (confirmed both manually and by the `test_reproducibility_two_full_runs_identical_predictions` test — see §14).

---

## 8. False-Answer and False-Refusal Analysis

**False answers (4 total across 114 questions), all traced individually:**
- `pll-35` (prompt-library): "Which AI model or assistant does this library recommend?" — genuinely unsupported anywhere; system answered confidently from its own document (margin 0.3634) despite no real evidence.
- `oqc-13` (opportunity-checklist): "How should I price my service once a prospect passes this checklist?" — pricing is never discussed in this document; rescued via pooled coverage (0.80) on tangentially-related text.
- `oqc-14` (opportunity-checklist): a **cross-topic negative control** — the true answer lives in `outreach-templates.pdf`, not this topic. The system never retrieved from the other document (allow-list held, see §8a), but still misclassified this topic's own content as sufficient (margin 0.1485, just above the 0.117 threshold).
- `fas-19` (first-ai-service-worksheet): also a **cross-topic negative control** (true answer in `discovery-call-questions.pdf`). Same pattern — stayed within its own allow-list, still false-positived (coverage 0.50).

**Important distinction:** none of the 4 false answers involved cross-topic leakage (§8a confirms 0 leaks everywhere). The failure is a different, more subtle one: the system can become falsely confident using *only its own topic's* content, even when the real answer is elsewhere or doesn't exist — the allow-list protects against retrieving the wrong document, but not against misjudging sufficiency within the right one.

**False refusals (52 total across 114 questions)** are concentrated heavily in `bounded_multipassage_synthesis`, `vocabulary_mismatch`, and `lookalike_misleading_terminology` categories across all 5 topics — consistent with the known Phase 1.1-1.4 finding that the margin signal under-serves questions requiring synthesis or paraphrase-level matching, now confirmed to generalize (negatively) to new topics.

### 8a. Cross-Topic Isolation Results (Stage 5)

**Strict, scoped-index leakage: 0 across all 114 questions, all 5 topics.** Verified both by direct inspection of `retrieved_doc_ids` on every row and by a dedicated test (§14). This is the one unambiguous, clean PASS result in this report.

**Informational probe (not a leakage event — demonstrates the allow-list is doing real work, not coincidentally safe):** the same 114 questions were also run against an **unscoped** global index spanning all 5 topics' chunks. Without the allow-list, 11-17 questions per topic (roughly a third) would have retrieved at least one chunk from a different topic's document in their top-3. The gap between this probe and the 0 leaks under the scoped index is direct evidence that document-allow-list enforcement (CMS-PO-017 §7.4) is the operative safeguard, not an accident of the corpus.

---

## 9. Failure Taxonomy and Root-Cause Analysis

| Failure | Topics affected | Root cause | Inherent to source material or method? |
|---|---|---|---|
| False answer, genuinely unsupported question | prompt-library, opportunity-checklist | Margin/coverage thresholds calibrated on a different (smaller) question distribution do not reject all out-of-scope questions on new topics | Method (threshold generalization) |
| False answer, cross-topic negative control | opportunity-checklist, first-ai-service | Same as above — the topic's own content scored just over threshold despite not answering the specific question asked | Method |
| False refusal, multi-passage/vocabulary/lookalike categories | All 5 topics | Known Phase 1.1-1.4 limitation (margin signal under-serves synthesis/paraphrase questions) — now confirmed on new topics, not topic-specific | Method, confirmed to generalize |
| Thin-document category shortfall (§6) | 4 of 5 topics | Source material (1-3 page worksheets/checklists) genuinely cannot support 40 well-grounded questions per category without fabrication | Source material |

**Further investigation is justified** before concluding the retrieval method itself is unsuitable — the specific pattern (reused, un-recalibrated thresholds failing out-of-sample) is exactly what a dedicated recalibration experiment would test, and is explicitly proposed in §12 rather than attempted here (which would violate the frozen-protocol rule).

---

## 10. Topic Qualification Matrix (Stage 7)

| Topic | Outcome | Failed criteria |
|---|---|---|
| prompt-library | **FAIL** (critical) | false_answer_count=1 (must be 0); false_refusal_rate=63.6% (>15%); evidence/citation correctness=92.3% (<95%) |
| outreach-templates | **FAIL** | false_refusal_rate=66.7% (>15%) |
| discovery-call-questions | **FAIL** | false_refusal_rate=43.8% (>15%) |
| opportunity-qualification-checklist | **FAIL** (critical) | false_answer_count=2 (must be 0); false_refusal_rate=66.7% (>15%); evidence/citation correctness=66.7% (<95%) |
| first-ai-service-worksheet | **FAIL** (critical) | false_answer_count=1 (must be 0); false_refusal_rate=20.0% (>15%); evidence/citation correctness=92.3% (<95%) |

No topic is pooled with another to average away a weak result (per Stage 6's explicit rule). No topic reaches `INSUFFICIENT_EVIDENCE` by sample-size criteria — all 5 had enough genuinely-annotatable questions (15-39) to produce a reliable FAIL determination; the shortfall vs. the 40-question target (§6) is a dataset-richness limitation, not an evaluation-reliability one. **No threshold was relaxed after seeing these results.**

---

## 11. Limitations and Confidence Caveats

- All annotation was performed by a single annotator (this task's execution) in one pass — the protocol calls for independent review of annotations "where possible," which was not performed here; this is disclosed as a gap, not silently assumed done.
- The 114-question dataset, while much larger than the original 23, is still small relative to real-world question variety per topic, especially for the 4 thinner topics (15-21 questions each).
- The frozen thresholds were deliberately NOT recalibrated on this data (by design, per the protocol) — so this report cannot distinguish "the retrieval method is fundamentally unsuitable" from "the thresholds need recalibrating for a larger/different question population." §12 proposes the experiment that would distinguish these.
- `evaluate_decomposition`'s gated decomposition mechanism triggered on only 1 of 114 new questions (one `outreach-templates` question flagged via the weak surface-cue fallback, not the strong entity-repetition method, and was not gated-rescued) — the new dataset's questions rarely happened to contain the repeated-structured-entity pattern (e.g. "Task 03"/"Task 08") that Phase 1.4's detector relies on. This is a dataset-composition observation, not a new finding about decomposition's correctness.

---

## 12. Recommendation for the Next Governance Decision

Per the task's own §9 options, this report recommends: **"Conduct a specifically scoped additional offline experiment"** — specifically, a recalibration/evaluation experiment that re-derives the margin and rescue-coverage thresholds using this Phase 2A 114-question dataset (held out properly, e.g. via cross-validation across topics) rather than the original 23-question set, to determine whether the method family can be tuned to meet the frozen acceptance criteria on a more representative question population. This is explicitly **not** "proceed to Phase 2B" (no topic passed) and **not** "reject the MVP approach" (the one unambiguous critical result — zero cross-topic leakage — held perfectly, and the false-answer root causes are specific and explainable, not evidence of an unfixable method).

This recommendation is itself not a decision — it requires the Product Owner's authorization before any such recalibration experiment begins, per CMS-PO-017's governance process.

---

## 13. Deliverables Retained (Isolated Phase 2A Workspace)

All located outside the git repository, under `/private/tmp/claude-501/-Users-sharadchavan-Documents-AI-Projects-ai-client-acquisition-os/01ad5b7e-d04a-492b-b84d-49054e5c531a/scratchpad/ai-tutor-phase2a-topic-scope/`:
- `data/stage1_candidate_inventory.json` — full candidate topic inventory (§4).
- `data/stage2_evaluation_protocol_v1.json` — the frozen evaluation protocol (§5).
- `src/dataset_v1.py` — the full 114-question annotated dataset (§6).
- `src/run_phase2a_evaluation.py` — the evaluation harness (reuses Phase 1 prototype modules, unmodified, via `sys.path`).
- `tests/test_phase2a.py` — Phase 2A-specific tests (§14).
- `results/phase2a_results_run1.json`, `results/phase2a_results_run2.json` — full per-question result rows for both reproducibility runs.
- `data/*.pdf` — read-only copies of the 6 source PDFs (never written back to `apps/web/content/`).

No evaluation artifact was placed inside `apps/web`, `apps/worker`, or any other production application directory.

---

## 14. Final Verification (Stage 10)

1. **Historical Phase 1-1.4 artifacts unchanged:** confirmed — the original 23-question `data/eval_questions.json` and all Phase 1-1.4 `src/*.py` modules in `ai-tutor-retrieval-prototype/` were read via `sys.path` import, never edited. The Phase 1-1.4 pytest suite (`ai-tutor-retrieval-prototype/tests/`) still passes in full: **41 passed**. (Re-running `evaluate_decomposition.py` during Stage 0 rewrote `results/decomposition_summary.json` with identical values — content unchanged, confirmed by direct comparison against the figures already on record.)
2. **CMS-PO-017 unchanged:** confirmed via `grep` — its `Status: APPROVED` line (Option D + Phase 1 §17a authorization) is intact, byte-identical to its state before this task.
3. **The approved Option A decision unchanged:** confirmed — `CMS_PO_017_PHASE1_CONSOLIDATED_FINDINGS_AND_MVP_SCOPE_DECISION_PREPARATION.md`'s §11 ("Option A Approved, Phase 2A Authorized") is intact and was not edited by this task.
4. **No production application files modified:** confirmed via `git status --short` — identical before and after this task, aside from this new report file.
5. **No external provider or API called:** confirmed — no network calls anywhere in `run_phase2a_evaluation.py` or any Phase 1-1.4 module it reuses; all computation is local TF-IDF/BM25/string-matching.
6. **New evaluation results reproducible:** confirmed — two independent full runs produce bit-identical per-question predictions for all 5 topics (also covered by an automated test).
7. **Relevant offline tests run:** 9 new Phase 2A-specific tests, all passing (schema integrity, unique IDs, partial-support annotation rule, threshold-drift guard, cross-topic-leakage assertion, reproducibility assertion, no-silent-errors assertion), plus the 41 pre-existing Phase 1-1.4 tests, still passing.
8. **`git status --short` inspected:** identical to the pre-task baseline except for the addition of this report file (see below).
9. **Files created or modified (this task, in the ACOS repository):** exactly one — `requirement/CMS_PO_017_PHASE2A_TOPIC_SCOPE_VALIDATION_FINDINGS.md` (this file). All other Phase 2A work product lives in the isolated workspace (§13), outside the repository.
10. **No commits or pushes were made.**

---

## 15. Decision After Phase 2A (per task §9)

Of the three allowed outcomes, this report recommends: **Conduct a specifically scoped additional offline experiment** (threshold recalibration/evaluation against this larger dataset — see §12). It does **not** recommend proceeding to a Phase 2B proposal (no topic passed the frozen criteria) and does **not** recommend rejecting the MVP approach outright (the critical cross-topic-isolation property held perfectly, and the false-answer failures are specific, explainable, and plausibly fixable by recalibration rather than evidence of a fundamentally broken method). A `PASS` was not obtained for any topic, so Phase 2B authorization does not follow automatically from this report in any case — Phase 2B, as CMS-PO-017 §11.3 and the Phase 2A task's own §9 both state, requires its own separate Product Owner and engineering authorization regardless of this outcome.

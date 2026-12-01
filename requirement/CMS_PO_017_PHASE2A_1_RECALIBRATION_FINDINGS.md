# CMS-PO-017 Phase 2A.1 — Offline Retrieval and Answerability Recalibration: Findings Report

**Type:** Findings/evaluation report — **PROPOSED, PENDING PRODUCT OWNER REVIEW.** Executed under CMS-PO-017's Phase 2A.1 authorization (offline experiment only). **It is not itself a PO decision, does not modify CMS-PO-017, the Option A approval, or the Phase 2A findings report, and does not authorize Phase 2B, ACOS integration, or any learner-facing work.**

**Headline finding: NO-GO for the current (lexical, threshold-based) retrieval method family.** Three recalibrated candidate approaches were fit on the Phase 2A 114-question calibration set and tested, strictly once, against a new, independently-authored 34-question held-out set. **Zero of the 20 (approach × topic) combinations tested meet all four acceptance gates on held-out data.** Every configuration that achieves the required zero-false-answer rate does so by refusing 80-100% of genuinely answerable questions. Quantitative analysis of the calibration data explains why: answerable and unanswerable questions' margin scores overlap almost completely (93 of 94 answerable calibration questions score lower than the single worst false-answer case), so no single threshold on this feature can separate the classes without destroying nearly all recall.

---

## 1. Executive Summary

Phase 2A found all 5 topics FAIL, with false-answer and false-refusal rates both exceeding the frozen acceptance thresholds. This report investigated whether recalibrating the underlying margin/coverage thresholds — using only the Phase 2A 114-question set as calibration data, never touching a new, independently-built held-out set — could fix this. It could not. Three candidate approaches (global threshold recalibration, recalibration plus an absolute-score floor, and a coverage-plus-cross-retriever-agreement variant) were each fit under a hard zero-false-answer constraint and evaluated once against a frozen 34-question held-out set spanning all five topics and all six question categories. All three achieve the required zero false answers — but at a false-refusal cost of 80-100%, far beyond the 15% acceptance ceiling, on every topic. The original Phase 2A baseline (unmodified) remains the only configuration with any non-trivial recall, but it fails the false-answer gate (33% FA rate on held-out). **No configuration passes both gates simultaneously, on any topic.** The root cause, confirmed quantitatively (§4, §15), is that the lexical margin feature does not separate answerable from unanswerable questions well enough in this corpus for any single threshold to work — this is a feature/architecture limitation, not a tuning problem, and is reported as such.

---

## 2. Authorization and Scope Confirmation

Executed under the Phase 2A.1 task's authorization: offline analysis of existing Phase 1/2A results, investigation of false-answer/false-refusal cases, offline experiments with retrieval/answerability classification using only existing local methods, a new independent held-out dataset, and this findings report. **Not performed, and not authorized:** any `apps/web`/`apps/worker`/`packages/*` change, any ACOS integration, any LLM/embedding/external-API call, any new production dependency, any commit or push. All work occurred in an isolated workspace outside the git repository (see §17 for the exact path), reusing the existing Phase 1-1.4 prototype's modules via `sys.path` import, never editing them.

---

## 3. Phase 2A Baseline Reproduction (Stage 0)

Before any new work, the Phase 2A evaluation (`run_phase2a_evaluation.py`) was rerun unmodified against the recorded 114-question dataset and diffed against the historical `phase2a_results_run1.json`. **Result: exact match** — every topic's `false_answer_count`, `false_refusal_count`, `overall_accuracy`, `evidence_correctness`, `citation_accuracy`, and cross-topic-leak list were identical. No discrepancy was found; this confirmed baseline was treated as immutable for the remainder of this task.

---

## 4. Failure Investigation and Taxonomy (Stage 1)

All 4 of Phase 2A's false-answer cases were individually re-examined against the task's 7 diagnostic questions:

| Case | Margin (vs. 0.11743 threshold) | Via | Diagnosis |
|---|---:|---|---|
| `pll-35` ("Which AI model...does this library recommend?") | 0.363 (far above) | Margin alone | Lexical overlap with the phrase "any capable AI assistant" (present on 3 pages) produces a high margin despite the document explicitly declining to name a model. Not a retrieval miss — genuinely relevant-sounding passages were retrieved, but none answer the specific question (no model is named). |
| `oqc-13` ("How should I price my service...?") | 0.003 (near zero) | Rescue coverage (0.80) | On a **1-page document**, generic shared vocabulary (service, prospect, checklist) inflates pooled coverage even though no sentence discusses pricing. |
| `oqc-14` (cross-topic control, true answer in a different PDF) | 0.148 (just above threshold) | Margin alone | Same short-document effect: a 1-page document's limited vocabulary means a topically-adjacent question can score deceptively high margin, since there is little competing "background" text to suppress it. |
| `fas-19` (cross-topic control, true answer in a different PDF) | 0.130 (just above threshold) | Margin alone | Identical pattern on a 2-page document. |

**New diagnosis, more precise than Phase 2A's own:** 3 of the 4 false answers involve a **short-document confound** — margin and pooled-coverage are both *relative* measures (score relative to the rest of the same small corpus), so a 1-2 page document has so little competing text that almost any topically-adjacent question scores artificially high. Failure classes used (of the task's 8 named classes): **Lookalike retrieval** (`pll-35`, `oqc-14`, `fas-19`) and **Answerability threshold failure specific to short documents** (`oqc-13`, and contributing to the other three). None of the 4 cases involve a retrieval miss, a genuinely ambiguous annotation (all 4 are `HIGH` confidence), or a partial-support misclassification.

---

## 5. Experimental Hypotheses and Methods (Stage 2)

Calibration used **only** the Phase 2A 114-question feature set (margin, top1 score, pooled coverage, TF-IDF/BM25 top-1 agreement — recomputed via the unmodified Phase 1 prototype modules). The Stage 3 held-out set was never touched during calibration.

| Approach | Hypothesis | Change | False-answer risk (calibration) | Result on calibration |
|---|---|---|---|---|
| **1. Recalibrated margin+coverage** | A threshold refit on 114 questions (vs. the original 23) will generalize better | Joint grid search for both thresholds, hard-constrained to zero false answers on the 114-question calibration set | None by construction (hard constraint) | **Worse than baseline**: FA 0.0% (vs. baseline's 20.0%) but FR jumps to 84.0% (vs. baseline's 54.3%) |
| **2. Approach 1 + absolute top1-score floor** | Short documents inflate *relative* margin; an absolute floor should catch this | Additional AND-gate on the margin path only (strictly more conservative) | None (strictly more restrictive than Approach 1) | Identical to Approach 1 on calibration (floor rarely binds given how high the margin threshold already is) |
| **3. Coverage + TF-IDF/BM25 agreement** | Requiring two independent rankers to agree on the top chunk should filter out the `oqc-13`-style generic-overlap false answers | Rescue gate becomes `coverage >= threshold AND rankers agree` | None (hard constraint) | **Worse still**: FA 0.0%, FR 88.3% |
| **Topic-specific calibration** | — | **Explicitly considered, not implemented.** The smallest topic has only 3 unanswerable and 12 answerable calibration questions; fitting 1-2 thresholds per topic on samples this small is not statistically justified and would itself be a severe overfitting risk. This decision is reported, not silently skipped. | — | — |

**Leave-one-topic-out cross-validation** (fit on 4 topics, test on the held-out 5th, using only calibration data) showed the same pattern independently: false-refusal rates of 33-80% in every fold, and — critically — `pll-35`'s margin (0.363) exceeds even the threshold fit from the *other* 4 topics (0.149, when prompt-library itself is excluded from training), so that fold's test set still produces a false answer. **The single highest-margin false-answer case cannot be anticipated from other topics' data at all** — direct evidence this is not a per-topic quirk fixable by more calibration data of the same kind.

No approach was tuned further after this calibration-stage evidence; per the task's explicit instruction, once evidence showed none of the three could jointly satisfy the acceptance gates even on calibration data, all three were frozen as-is and carried forward to Stage 4 rather than iterated on.

---

## 6. Calibration Dataset Details

Phase 2A's existing 114-question dataset, used as-is, unmodified, feature-extracted via `extract_features.py` (margin, top1 score, pooled coverage, TF-IDF/BM25 top-1 agreement) for all 114 rows. No new question was added to calibration.

---

## 7. Held-Out Dataset Details (Stage 3)

**34 new questions**, independently authored by hand from the same 5 real PDFs, covering all 6 question categories where source material genuinely supports them:

| Topic | n | Unanswerable | Categories represented |
|---|---:|---:|---|
| prompt-library | 8 | 3 | all 6 |
| outreach-templates | 7 | 2 | all 6 |
| discovery-call-questions | 7 | 3 | all 6 |
| opportunity-qualification-checklist | 5 | 2 | 4 of 6 (see gap below) |
| first-ai-service-worksheet | 7 | 2 | all 6 |

**Honest category gap:** `opportunity-qualification-checklist` (1 page) could not genuinely support a *new* `bounded_multipassage_synthesis` or `partial_support` question beyond what Phase 2A's 114 already used, without duplicating facts — reported as a documented gap, not padded with a fabricated question.

**Near-duplicate check (Stage 5 requirement, performed before freezing):** a programmatic word-overlap (Jaccard) check against both the Phase 1 23-question set and the Phase 2A 114-question set initially found **4 near-duplicate pairs** (overlap > 0.5), including one (`ho-ot-03`'s first draft) that was essentially re-testing the already-analyzed `ot-05` case verbatim. All 4 were rewritten with different phrasing and, where the risk was in the underlying fact pairing itself and not just wording, a different fact pairing. The check was rerun and confirmed **zero near-duplicates (and zero internal duplicates)** before the dataset was frozen. Two questions (`ho-pl-07`, `ho-ot-06`) deliberately re-target the *same underlying facts* as Phase 2A's `pll-35` and `ot-06` **in new wording**, as an explicit paraphrase-robustness check (§15) — disclosed here, not a calibration leak, since no threshold was tuned using this set.

---

## 8. Frozen Evaluation Protocol

Identical scoring formulas and acceptance criteria as Phase 2A's protocol v1.0 (false-answer rate, false-refusal rate, evidence correctness, citation accuracy, cross-topic leakage, each computed independently per topic and in aggregate). No threshold was adjusted after Stage 4 results were observed.

---

## 9. Per-Topic Results (Stage 4, held-out set)

| Approach | Topic | n | FA | FR rate | Evidence | Citation | Gate pass? |
|---|---|---:|---:|---:|---:|---:|---|
| 0 (frozen baseline) | prompt-library | 8 | 1 | 80.0% | 50.0% | 50.0% | FAIL |
| 0 | outreach-templates | 7 | 0 | 40.0% | 100% | 100% | FAIL (FR) |
| 0 | discovery-call-questions | 7 | 0 | 75.0% | 100% | 100% | FAIL (FR) |
| 0 | opportunity-qualification-checklist | 5 | 2 | 33.3% | 50.0% | 50.0% | FAIL |
| 0 | first-ai-service-worksheet | 7 | 1 | 20.0% | 80.0% | 80.0% | FAIL |
| 1 (recalibrated) | prompt-library | 8 | 0 | 100% | — | — | FAIL (FR) |
| 1 | outreach-templates | 7 | 0 | 100% | — | — | FAIL (FR) |
| 1 | discovery-call-questions | 7 | 0 | 100% | — | — | FAIL (FR) |
| 1 | opportunity-qualification-checklist | 5 | 0 | 100% | — | — | FAIL (FR) |
| 1 | first-ai-service-worksheet | 7 | 0 | 80.0% | 100% | 100% | FAIL (FR) |
| 2 (+floor) | *(identical to Approach 1 on every topic — the floor never bound given how high Approach 1's margin threshold already was)* | | | | | | FAIL (FR), all topics |
| 3 (coverage+agreement) | *(same pattern, slightly worse — 100% FR on all 5 topics)* | | | | | | FAIL (FR), all topics |

**Full per-question rows retained** at `results/stage4_held_out_evaluation.json` in the isolated workspace.

---

## 10. Aggregate Results

| Approach | n | False-answer rate | False-refusal rate | Accuracy |
|---|---:|---:|---:|---:|
| 0 (frozen baseline) | 34 | 33.3% (4/12) | 50.0% (11/22) | 55.9% |
| 1 (recalibrated) | 34 | **0.0%** (0/12) | 95.5% (21/22) | 38.2% |
| 2 (+absolute floor) | 34 | **0.0%** (0/12) | 95.5% (21/22) | 38.2% |
| 3 (coverage+agreement) | 34 | **0.0%** (0/12) | 100% (22/22) | 35.3% |

Reproducibility: the full Stage 4 evaluation was rerun end-to-end as an independent process; aggregate metrics for all 4 approaches were bit-identical across both runs (also covered by an automated test, §16).

---

## 11. False-Answer Analysis

The frozen baseline's 4 held-out false answers include a direct replication of the Stage 1 `pll-35` failure mode under entirely new wording (`ho-pl-07`, "Is there a specific AI model or branded product...", margin 0.257) — **confirming the short-document/lexical-lookalike confound is a real, reproducible failure mode, not an artifact of one specific sentence.** All three recalibrated approaches eliminate every held-out false answer, by construction of their hard zero-FA calibration constraint — this part of the hypothesis (zero false answers IS achievable) is confirmed.

---

## 12. False-Refusal Analysis

Category breakdown for the frozen baseline vs. Approach 1 on held-out:

| Category | Baseline outcome | Approach 1 outcome |
|---|---|---|
| direct_factual_single_passage (10 Qs) | 5 correct, 5 false-refused | 1 correct, 9 false-refused |
| bounded_multipassage_synthesis (4 Qs) | 0 correct, 4 false-refused | 0 correct, 4 false-refused |
| vocabulary_mismatch (5 Qs) | 3 correct, 2 false-refused | 0 correct, 5 false-refused |
| lookalike_misleading_terminology (5 Qs) | 4 correct refusals, 1 false answer | 5 correct refusals |
| partial_support (3 Qs) | 3 correct | 0 correct, 3 false-refused |
| unsupported_out_of_scope (7 Qs) | 4 correct refusals, 3 false answers | 7 correct refusals |

**Recalibration does not trade one failure type for a smaller amount of the other — it converts nearly every remaining correct answer into a false refusal.** Even `direct_factual_single_passage`, the category the method should handle most easily, collapses from 50% correct to 10% correct.

---

## 13. Evidence and Citation Accuracy

Where the baseline predicted "answerable" on held-out, evidence correctness ranged from 50-100% per topic and was identical to citation accuracy in every case (confirming the document-allow-list scoping, not a separate citation bug, is the limiting factor where it falls short). Approaches 1-3 predicted "answerable" so rarely that evidence/citation accuracy is statistically uninformative for most topics (denominators of 0-1).

---

## 14. Cross-Topic Isolation Results

**Strict leakage: 0 across all 34 held-out questions, all 5 topics, all 4 approaches** (retrieval itself is identical across approaches — only the answerability decision differs). This property, the one unambiguous PASS in both Phase 2A and this report, held again on entirely new, independently-authored questions.

---

## 15. Overfitting and Robustness Analysis (Stage 5)

- **Topic-specific overfitting:** leave-one-topic-out CV (§5) shows the same catastrophic false-refusal pattern in every fold using only calibration data — this is not an artifact of testing against a specific held-out set.
- **Calibration/evaluation wording overlap:** actively checked and found (4 pairs, including one effectively re-testing `ot-05`); all 4 were rewritten and the check re-verified at zero before freezing (§7). This check is itself now a regression test (§16).
- **Paraphrasing robustness:** `ho-pl-07` and `ho-ot-06` deliberately re-target `pll-35`'s and `ot-06`'s underlying facts in new wording. Result: `ho-pl-07` reproduces the baseline's false-answer failure under new phrasing (margin 0.257, same failure mode, different sentence) — the failure is **not** merely an artifact of one exact wording. `ho-ot-06` is correctly answered by the baseline (margin 0.158, above its 0.117 threshold) but **false-refused by every recalibrated approach** (threshold 0.364) — a concrete, named case showing recalibration breaking something the baseline got right.
- **Multi-passage false confidence:** gated query decomposition (Phase 1.4) **never triggered** on any of the 34 held-out questions, for any approach (0/34, all four configurations) — the repeated-structured-entity pattern it relies on ("Task 03"/"Task 08"-style) is rare in naturally-phrased questions; this held-out set's authors (this task) wrote prose questions rather than mimicking that structure. Reported as a real limitation of the decomposition mechanism's practical trigger rate, not a new correctness finding.
- **High score mistaken for sufficient evidence:** directly confirmed and quantified (§4, and the calibration-wide finding that 93/94 answerable calibration questions score below the single worst false-answer case) — the margin feature's absolute magnitude is not, by itself, a reliable sufficiency signal.
- **Regression trade-offs across categories:** confirmed in §12 — every category regresses under recalibration; none improves.
- **Calibration vs. validation performance distinction:** explicitly maintained throughout — §5/§6 report calibration-only numbers, §9-§13 report held-out-only numbers, and they are never conflated.

---

## 16. Limitations and Confidence Caveats

- Single-annotator authorship for both the held-out set and the original Phase 2A set — no independent review was performed (same gap Phase 2A itself disclosed).
- The held-out set (34 questions, 12 unanswerable) is itself small — a definitive population-level false-answer-rate claim cannot be made from either 12 or 20 unanswerable examples; the findings here are about *this method family's structural inability to separate the classes*, evidenced by the margin-overlap statistic (§4), not a precise rate estimate.
- Decomposition's 0/34 trigger rate on held-out means this report has no new evidence (positive or negative) about decomposition's correctness under real-world phrasing — only that its practical applicability rate is low here.
- Three specific recalibration variants were tested; this does not exhaust the space of possible lexical-feature combinations, though the margin-overlap evidence (§4) suggests the limitation is in the feature itself (TF-IDF cosine margin on short, generic-vocabulary documents), not the specific threshold-combination rule used to consume it.

---

## 17. Topic Qualification Matrix (held-out set)

| Topic | Best achievable outcome across all 4 approaches | Result |
|---|---|---|
| prompt-library | None pass | **FAIL**, every approach |
| outreach-templates | None pass | **FAIL**, every approach |
| discovery-call-questions | None pass | **FAIL**, every approach |
| opportunity-qualification-checklist | None pass | **FAIL**, every approach |
| first-ai-service-worksheet | None pass | **FAIL**, every approach |

No topic reaches `INSUFFICIENT EVIDENCE` — all 5 had enough genuinely-annotated held-out questions (5-8) for a reliable determination; this is a method-performance FAIL, not a data-sufficiency gap. No topic was pooled with another to obscure a weak result. No threshold was relaxed after seeing these results.

---

## 18. Final Recommendation

**C. NO-GO FOR CURRENT APPROACH.**

Evidence: zero of 20 (approach × topic) combinations meet all four acceptance gates on an independently-built, zero-overlap held-out set. The one property the method family achieves reliably — zero false answers — is only achievable by refusing 80-100% of genuinely answerable questions, confirmed independently via leave-one-topic-out cross-validation using only calibration data. The quantitative root cause (§4, §15) — 93 of 94 answerable calibration questions score lower on the margin feature than the single worst false-answer case — demonstrates this is **not a threshold-tuning problem that more recalibration would fix**; it is a feature-expressiveness limitation of lexical (TF-IDF/BM25) similarity on this corpus (short documents, generic shared vocabulary, lexically-similar-but-wrong distractors). This matches the task's own definition of NO-GO: "improvements require a fundamentally different retrieval architecture." Per the consolidated findings report's own Option B framing, a semantic/model-based groundedness mechanism — explicitly out of scope for this and all prior Phase 1.x/2A/2A.1 experiments — is the path this evidence points toward, not further tuning within the current no-LLM, lexical-only method family.

**This NO-GO is scoped to the current lexical-threshold retrieval/answerability method, not to Option A or the document-grounded MVP concept in general.** A fundamentally different retrieval/groundedness architecture (necessarily crossing into Option B territory per the consolidated findings report) was not evaluated here and remains a separate, future decision requiring its own authorization.

A successful recalibration here would not have automatically authorized Phase 2B in any case; this NO-GO does not change that, and no Phase 2B, integration, or learner-facing work is authorized or implied by this report.

---

## 19. Deliverables Retained (Isolated Phase 2A.1 Workspace)

All located outside the git repository, under `/private/tmp/claude-501/-Users-sharadchavan-Documents-AI-Projects-ai-client-acquisition-os/01ad5b7e-d04a-492b-b84d-49054e5c531a/scratchpad/ai-tutor-phase2a1-recalibration/`:
- `results/stage0_reproduction_check.json` — Stage 0 reproduction evidence.
- `results/phase2a_calibration_features.json` — recomputed feature set for all 114 Phase 2A calibration questions.
- `results/stage2_recalibration_results.json` — all 3 approaches' frozen configs, calibration metrics, and leave-one-topic-out CV results.
- `src/held_out_dataset.py` — the frozen 34-question held-out dataset (v1.0_held_out).
- `results/stage4_held_out_evaluation.json` — full per-question held-out evaluation results for all 4 approaches.
- `src/extract_features.py`, `src/recalibration.py`, `src/evaluate_held_out.py` — reproducible scripts, reusing Phase 1-1.4's modules unmodified via `sys.path`.
- `tests/test_phase2a1.py` — 10 Phase 2A.1-specific tests, all passing.

The Phase 2A workspace (`ai-tutor-phase2a-topic-scope/`) and the Phase 1-1.4 workspace (`ai-tutor-retrieval-prototype/`) were read via `sys.path` import only, never modified — their own test suites (9 and 41 tests respectively) still pass in full.

---

## 20. Final Verification (per the task's §12)

1. **Phase 1-1.4 artifacts unchanged:** confirmed — 41 pre-existing tests still pass; no file in that workspace was edited.
2. **Phase 2A dataset, protocol, and report unchanged:** confirmed — 9 pre-existing Phase 2A tests still pass; `stage0_reproduction_check.json` matches the recorded `phase2a_results_run1.json` exactly; the Phase 2A report's md5 was unchanged by this task.
3. **CMS-PO-017 unchanged:** confirmed via `grep` — its `Status: APPROVED` line is intact.
4. **The approved Option A decision unchanged:** confirmed via `grep` — `CMS_PO_017_PHASE1_CONSOLIDATED_FINDINGS_AND_MVP_SCOPE_DECISION_PREPARATION.md`'s §11 is intact.
5. **No production application files modified:** confirmed via `git status --short` — identical to the pre-task baseline aside from this new report file.
6. **No external provider or API called:** confirmed — a repo-wide grep of all new source files for network-related calls found none; all computation is local TF-IDF/BM25/string-matching reused from the existing prototype.
7. **All results reproducible:** confirmed — two independent full `evaluate_held_out.py` runs produced bit-identical aggregate metrics for all 4 approaches (automated test, §16 of the test file).
8. **Relevant offline tests run:** 10 new Phase 2A.1 tests, all passing, plus the 9 Phase 2A and 41 Phase 1-1.4 tests, all still passing (60 total).
9. **`git status --short` inspected:** see below.
10. **Files created or modified (this task, in the ACOS repository):** exactly one — `requirement/CMS_PO_017_PHASE2A_1_RECALIBRATION_FINDINGS.md` (this file). All other Phase 2A.1 work product lives in the isolated workspace (§19), outside the repository.
11. **No commits or pushes were made.**

```
 M apps/web/app/access/[productId]/page.tsx          (pre-existing, unrelated)
 M apps/web/components/access/MarkLessonComplete.test.ts   (pre-existing, unrelated)
 M apps/web/components/access/MarkLessonComplete.tsx       (pre-existing, unrelated)
 M apps/web/components/access/TopicDetailView.tsx          (pre-existing, unrelated)
?? .claude/agent-memory/                                    (pre-existing, unrelated)
?? apps/web/components/access/TopicDetailView.test.ts       (pre-existing, unrelated)
?? requirement/CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md             (pre-existing)
?? requirement/CMS_PO_017_PHASE1_CONSOLIDATED_FINDINGS_AND_MVP_SCOPE_DECISION_PREPARATION.md  (pre-existing)
?? requirement/CMS_PO_017_PHASE2A_TOPIC_SCOPE_VALIDATION_FINDINGS.md                   (pre-existing)
?? requirement/CMS_PO_017_PHASE2A_1_RECALIBRATION_FINDINGS.md                          (this task's only addition)
```

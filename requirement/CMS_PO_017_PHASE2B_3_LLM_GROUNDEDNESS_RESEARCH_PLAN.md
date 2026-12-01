# CMS-PO-017 Phase 2B.3 — LLM-Based Evidence Sufficiency and Grounded Answer Generation: Research Plan

**Type:** Research design/preparation document — **§§1-14 above are not a governance decision and not an experiment result.** Authorized under CMS-PO-017's Phase 2B.3 task: research design and offline preparation only. **No model inference call — paid or free — was made anywhere in this phase, and no Plus PDF content or evaluation question was sent to any external provider.** Does not modify CMS-PO-017, any prior findings document, or any historical dataset. Does not authorize integration or deployment. **Update (2026-11-19): §16 below now records an actual Product Owner decision — a model substitution for the bounded Phase 2B.3A experiment — reached after this plan's §13/§15 request. That recorded decision does not change anything in §§1-14; it answers part of what §13/§15 asked.**

All new design artifacts live at `/private/tmp/claude-501/-Users-sharadchavan-Documents-AI-Projects-ai-client-acquisition-os/01ad5b7e-d04a-492b-b84d-49054e5c531a/scratchpad/ai-tutor-phase2b3-llm-groundedness-design/`, fully outside the ACOS git repository.

---

## 1. Executive Summary

Three independent non-neural method families — lexical margin (Phase 2A.1), semantic margin (Phase 2B.1), and cross-encoder reranking (Phase 2B.2) — have now all converged on the same root cause: **retrieval relevance is close to solved; evidence sufficiency is not**, specifically the inability to distinguish "this passage is about the right topic" from "this passage states the specific requested fact." Phase 2B.2's own recommendation was to move to a model-based groundedness/sufficiency check rather than continue retrieval tuning.

This phase designs — but does not execute — that check: three model tasks (evidence sufficiency classification, grounded answer generation, independent verification), a structured output contract (validated here only against hand-written synthetic examples, never a real model), versioned prompt drafts targeting the exact `h2b2-pl-04` failure mode directly, a dataset plan (including two categories, contradictory-evidence and short-document-confound, never tested in any prior phase), a provider/model comparison using **live-verified public pricing** for two of three candidate providers, a cost estimate in INR, and a privacy/security assessment. **No provider was selected. No budget was spent. A separate decision request for the Product Owner is in §13/§15.**

---

## 2. Authorization and Scope

Executed under Phase 2B.3's explicit boundary: design, prompt development, structured-output-contract validation against synthetic data only, provider/model comparison via public documentation, cost estimation, and privacy/security assessment. **Confirmed: zero external model inference calls** (no OpenAI/Anthropic/Google/any provider inference endpoint was contacted). Three WebFetch calls were made to **public, unauthenticated pricing/documentation pages** (Anthropic's and Google's own published pricing pages) for Stage 4 — this is read-only research into public marketing/docs pages, not an inference call, and is explicitly authorized by the task. No ACOS application file was modified (verified in §14). No commit or push occurred. No provider account was created; no API key was configured anywhere.

## 3. Historical Baseline and Failure Inventory (Stage 0)

**Scope decision, reported honestly:** rather than re-executing Phase 2B.2's full cross-encoder pipeline (which requires loading `torch`/`sentence-transformers`, a multi-minute, resource-heavy operation Phase 2B.2 itself already ran and rigorously verified reproducible across two independent runs), this phase verified the historical baseline **by direct inspection** of Phase 2B.2's findings report and confirmed the existence of its isolated workspace (`ai-tutor-phase2b2-cross-encoder/`) without modifying it. This phase's purpose is forward research design, not re-verification of an already-reproducible prior result — re-running it would have added confirmation without adding new information relevant to this phase's design task.

**Failure inventory pulled forward, verbatim from the historical record (not re-derived):**

- **`h2b2-pl-04`** (Phase 2B.2's one held-out false answer): the reranker's top-3 correctly landed on page 8 of `prompt-library.pdf` — the genuinely right page for the question's topic (Task 10, the status-update email). Page 8 describes the task but never states a word-count limit for it, unlike Tasks 03 and 09. Lexical coverage (0.70, above the 0.6125 rescue threshold) measured topical term overlap, not whether the specific requested fact (a word limit) was present. **This is the single most important case for this phase's research design to directly address** — it is the concrete, real-world shape of the "relevance ≠ sufficiency" problem.
- **`oqc-14`** (Phase 2A): a cross-topic negative control — the true answer lives in a different PDF (`outreach-templates.pdf`), not `opportunity-qualification-checklist.pdf`. The allow-list correctly prevented retrieving the other document, but the system still misjudged its own topic's content as sufficient (margin 0.1485, just above its then-threshold of 0.117).
- **`fas-19`** (Phase 2A): same pattern as `oqc-14` — cross-topic negative control, allow-list held, still false-positived within its own topic (coverage 0.50). Phase 2B.2 re-examined this case under cross-encoder reranking and found it correctly rejected there (`ce_margin` 7.109, close to but under the 7.353 threshold — a near-miss, not a comfortable margin).
- **`pll-35`, `oqc-13`** (Phase 2A.1/2B.2): the other two named historical false-answer cases; both correctly rejected under cross-encoder reranking (§8 of the Phase 2B.2 report).
- **Short-document confound** (Phase 2A.1, confirmed again in Phase 2B.2 §8): on 1-2 page PDFs, there is too little competing text for relevance signals to discriminate; Phase 2B.2 additionally found that on these documents, lexical/semantic/hybrid candidate generators become **functionally indistinguishable** once reranked, because the candidate pools are nearly identical to begin with.
- **Partial-support and multi-passage questions**: every prior phase's false refusals concentrate in `vocabulary_mismatch`, `lookalike_terminology`, and `bounded_multi_passage` — Phase 2B.2's held-out run had zero false refusals in `direct_factual` or `unsupported`, all 8 false refusals in those three harder categories.

**Historical acceptance criteria (unchanged, carried forward verbatim):** 0 false answers / ≤15% false-refusal rate / ≥95% evidence correctness / ≥95% citation accuracy / 0 cross-topic leakage / reproducible under a frozen configuration.

## 4. Evidence Sufficiency Research Design (Stage 1.A)

Designed as a distinct classification task, separate from relevance (already handled by retrieval+reranking) and separate from answer generation (Stage 1.B). Output: exactly one of `FULLY_SUPPORTED` / `PARTIALLY_SUPPORTED` / `UNSUPPORTED` / `CONTRADICTORY`, plus named unsupported elements for the partial case. The prompt draft (§7) explicitly instructs the model that topical relatedness is not sufficiency — written specifically to target the `h2b2-pl-04` failure shape (§3), where a topically-correct passage still lacks the requested specific fact.

**Design limitation, disclosed directly:** a prompt instruction is not a mechanism — nothing in this design *guarantees* a model will correctly distinguish "about the right topic" from "states the fact" merely because it is told to. This can only be measured empirically, which requires the separately-authorized experiment this phase prepares for but does not run.

## 5. Grounded Generation Design (Stage 1.B)

An answer is generated only from passages already classified `FULLY_SUPPORTED` or `PARTIALLY_SUPPORTED`. Every factual claim must map to a verbatim-quoted evidence span (not a paraphrase) via `claim_to_evidence_map`. `PARTIALLY_SUPPORTED` responses must name the gap in plain language, not only in a structured field a learner would never see. `UNSUPPORTED`/`CONTRADICTORY` inputs must produce an empty answer and `REFUSE` disposition — enforced structurally by `output_contract_v1.validate()` (§7), not just instructed in the prompt.

## 6. Independent Verification Design (Stage 1.C)

A separate verification pass checks: (1) does each cited quoted-span literally appear in the passage at the stated page (a string-match check, not a judgment call); (2) does the quoted span actually support the specific claim, not just the same topic; (3) any claim with no cited evidence at all; (4) contradiction with another retrieved passage; (5) whether `unsupported_elements` should have named something it didn't. **Per the task's explicit instruction, this design does not assume two calls to the same model constitute independent verification** — the design note in §7's prompt C recommends the eventual experiment use a different model/model family for verification than for stages A/B, flagged here as a recommendation for whoever runs the actual experiment, not something this phase resolves or guarantees.

## 7. Prompt and Structured-Output Contracts (Stage 2)

Full versioned prompt drafts (A: sufficiency classification, B: grounded generation, C: independent verification) are at `ai-tutor-phase2b3-llm-groundedness-design/prompts/prompts_v1.md`. The structured output contract (`output_contract_v1.py`, dataclasses + a `validate()` function enforcing internal consistency between `sufficiency`, `unsupported_elements`, `proposed_answer`, and `final_disposition`) is at `.../contracts/output_contract_v1.py`.

**Validated against 5 hand-written synthetic test cases** (`.../tests/test_output_contract_v1.py`) — all 5 passed:
```
test_valid_answer_passes PASSED
test_refuse_with_nonempty_answer_rejected PASSED
test_partial_answer_without_named_gap_rejected PASSED
test_claim_citing_unknown_evidence_id_rejected PASSED
test_the_h2b2_pl_04_failure_shape_is_structurally_catchable PASSED

5/5 synthetic contract tests passed
```

**The most important finding from this validation work, reported honestly:** one synthetic test (`test_the_h2b2_pl_04_failure_shape_is_structurally_catchable`) constructs two outputs for the real `h2b2-pl-04` question — an honest one (correctly `REFUSE`s, citing page 8's actual text, which contains no word-count limit) and a dishonest one (claims a 150-word limit despite citing the same real page-8 text, which never states that figure). **Both pass `validate()` without error.** The output contract enforces *internal structural consistency* (does the disposition match the sufficiency label, does every claim cite an existing evidence id), **not ground-truth correctness** — it cannot by itself detect a model that fabricates a fact while citing a real, verbatim, but non-supporting quote. Closing this gap requires either (a) the harness independently checking that the quoted span text, when read literally, actually entails the claim — a non-trivial NLP problem in itself, not solved by this schema — or (b) relying on the independent verification stage (§6) to catch it, which itself has the same "no guarantee" caveat as any model-based check. This is disclosed as the central open risk of the whole LLM-based approach, not a minor implementation detail.

## 8. Evaluation Dataset Plan (Stage 3)

Full plan at `.../dataset_plan/dataset_plan_v1.md`. Summary:
- Reuses the existing 167 historical questions (Phase 2A: 114, Phase 2A.1: 34, Phase 2B.1: 19) as **diagnostic-only** input, explicitly not independent validation, consistent with the task's Stage 3 instruction.
- Proposes authoring a **fifth** new, independent held-out set (~20-30 questions, following every prior phase's honest-sizing precedent rather than a fixed target), tagged with two categories never tested in any prior phase: **contradictory evidence** (no retrieval-only method needed it; it requires comparing two passages' claims, which only becomes meaningful once a model is reasoning over them) and **short-document confound** (observed as a side-effect in Phase 2A.1/2B.2, never explicitly tagged until now).
- **Explicitly unresolved:** whether a genuine contradictory-evidence example exists anywhere in the current 5 Plus PDFs was not checked in this phase (would require a dedicated read-through looking specifically for conflicting numbers/rules across all 5 documents) — flagged as `INSUFFICIENT EVIDENCE` pending that check, not assumed to exist.
- Freezing (SHA-256 checksum, same mechanism as every prior phase) is deferred until immediately before an actual authorized evaluation run — freezing now, with no model to test against, would not by itself prevent future tuning-leakage.

## 9. Provider/Model Comparison (Stage 4)

**Verified live from each provider's own public pricing page** (not estimated) on the date of this research:

| Provider | Model | Input $/MTok | Output $/MTok | Context window stated? | Training-use policy (paid/standard API) |
|---|---|---:|---:|---|---|
| Anthropic | Haiku 5.5 | $0.10 (≤100K prompt) / $0.50 (>100K) | $0.50 (≤100K) / $2.50 (>100K) | Not stated per-model on the pricing page; platform mentions "up to 1M tokens" generally | "By default, Anthropic does not use customer data from commercial deployments to train Claude." No standard-API retention period stated on the page fetched. |
| Anthropic | Sonnet 5.5 | $2.00 | $10.00 | Same as above | Same as above |
| Anthropic | Opus 5.5 | $4.00 | $20.00 | Same as above | Same as above |
| Anthropic | Fable 5.2 | $8.00 | $40.00 | Same as above | Same as above |
| Google | Gemini 2.5 Flash-Lite | $0.10 | $0.40 | Not stated in the verified excerpt | Paid tier: "Content not used to improve our products" |
| Google | Gemini 2.5 Flash | $0.30 | $2.50 | Mentioned as "1M token context window" in the model's own description (per a summarized, not verbatim, portion of the page) | Same as above |
| Google | Gemini 2.5 Pro | $1.25 (≤200K) / $2.50 (>200K) | $10.00 (≤200K) / $15.00 (>200K) | Not stated in the verified excerpt | Same as above |

**Anthropic's and Google's figures above were independently verified via live WebFetch of `claude.com/platform/api` and `aistudio.google.com/docs/pricing` respectively during this task** — exact model names, exact prices, quoted directly. Google's data came partly from a verbatim-read portion of the page and partly from a tool-generated summary of a later portion (marked separately in the underlying fetch); the pricing figures above are all from the verbatim-read portion.

**OpenAI: NOT independently verified this session.** A live WebFetch of `openai.com/api/pricing/` returned HTTP 403 Forbidden — a permanent failure for that exact URL, not a transient error, and no retry or guessed alternate URL was attempted. **No OpenAI pricing figure is reported here** — this is an explicit gap, not filled with a remembered/estimated figure, per the task's instruction to separate verified documentation from estimates. If OpenAI is a candidate the Product Owner wants compared, a future task would need an alternate way to read its pricing page (e.g. a pasted copy, or the official API docs if a working URL is supplied).

**Structured output / JSON mode support:** Anthropic's page lists "Structured outputs" as a Messages API feature without stating per-model availability. Google's fetched excerpt did not mention structured output support for any model. Neither claim is strong enough to rely on without checking the actual API reference docs (not done in this phase) before building the real harness.

**Not evaluated in this phase, flagged as gaps:** exact per-model context windows for most listed models, rate limits for either provider, data deletion/geographic-residency details beyond the one line quoted above for each, and latency/availability SLAs. None of these were available on the two pricing pages fetched and would need their own docs pages read before an actual experiment design is finalized.

## 10. Privacy and Security Assessment (Stage 6)

| Item | Assessment |
|---|---|
| Real Plus PDFs transferred to a provider | **Not yet authorized — this is exactly the decision in §13.** Not done in this phase. |
| Synthetic/anonymized data usable first | Yes, recommended as the safer first step for a pure mechanics check (does the pipeline/contract work end-to-end) — but real content is eventually necessary to measure actual groundedness performance on genuine source material; synthetic data alone cannot validate that. |
| Provider data retention (standard/paid API) | Anthropic: no explicit standard-API retention period found on the page fetched (gap). Google: no explicit retention period found in the verified excerpt (gap). OpenAI: not fetched (gap). |
| Provider training usage | Anthropic: verified "no" by default for commercial API data. Google: verified "no" for paid tier. OpenAI: not verified. |
| Data deletion options | Not checked for any provider in this phase — unresolved. |
| Prompt/response logging (provider-side) | Not checked for any provider in this phase — unresolved. |
| Sensitive information in the 5 Plus PDFs | Not independently re-audited in this phase. These are course worksheets/checklists/templates (business-skill content), which is a lower-sensitivity category than personal/health/financial data on its face, but this is an assumption, not a verified claim — a quick manual skim for any accidentally-embedded personal data is recommended before any real file leaves ACOS infrastructure. |
| Topic-level document isolation | Design requirement, carried forward unchanged from every prior phase: the harness must enforce that a provider call never receives content outside the question's own topic allow-list. Not implemented in this phase (no harness was built that makes a real call). |
| API key security | Must use environment variables, per CMS-PO-017 §7.7's explicit prohibition on the mutable-JSON-secrets anti-pattern found in DeepTutor's own deployment model. No key exists yet — no account was created in this phase. |
| Rate limiting / abuse prevention | Not applicable to this research phase itself (no learner-facing surface); remains required before any later Phase 2B/Learner Pilot stage per CMS-PO-017 §9 — unchanged, unresolved. |
| Failure handling / auditability | Design requirement: every call's model, prompt version, input, output, and verification result should be logged to the isolated experiment's own local result files only — never sent anywhere beyond the provider call itself. |

**ACOS remains authoritative** for identity, entitlements, and document access — unchanged by this research phase, which touches none of it.

## 11. Cost and Budget Proposal (Stage 5)

**Scenario basis:** a bounded experiment of ~30 held-out questions × 3 calls/question (sufficiency classification, generation, verification) = **90 calls**, per the dataset plan in §8. Token estimate (assumption, not measured): ~1,000-1,200 input tokens/call (question + pooled passages + prompt instructions) and ~200-350 output tokens/call (structured JSON response) — these are estimates based on the prompt drafts in §7, not measured from any real call.

| Scenario | Model | Input tokens (total) | Output tokens (total) | Cost (USD) | Cost (INR, @ ≈₹85/USD, illustrative FX assumption) |
|---|---|---:|---:|---:|---:|
| Low | Haiku 5.5 | ~99,000 | ~22,500 | ≈ $0.02 | ≈ ₹2 |
| Expected | Sonnet 5.5 | ~99,000 | ~22,500 | ≈ $0.42 | ≈ ₹36 |
| High | Opus 5.5 (or verification on a second model family, roughly doubling calls) | ~198,000 | ~45,000 | ≈ $1.70 | ≈ ₹145 |

**This is the cost of the bounded research experiment itself, not a production MVP cost estimate** — Phase 0's earlier, much coarser illustrative ranges (per-month pilot/scale costs) are a separate, unrelated estimate and are not updated by this table. **Cost per evaluated question** (expected scenario): ≈ $0.014 / ≈ ₹1.2. Even the high scenario, doubled for safety margin (retries, a second verification pass per the §6 design note), stays under $5 / ₹425 for this specific, small, bounded experiment.

**Recommended maximum experimental budget: ₹1,000** (a wide safety margin over the ≈₹145 high-scenario estimate, to absorb retries and the possibility of using a pricier model than estimated) — **recommendation only, not authorized to spend**; see §13.

## 12. Acceptance Criteria (Stage 5/11, unchanged)

Carried forward verbatim from every prior phase, to apply to any future authorized experiment's results (not applied to anything in this phase, since nothing was run):

| Metric | Acceptance threshold |
|---|---:|
| False answers | 0 observed on independent held-out evaluation |
| False-refusal rate | ≤15% |
| Evidence correctness | ≥95% |
| Citation accuracy | ≥95% |
| Cross-topic leakage | 0 |
| Reproducibility | Identical classifications under a frozen configuration |

A finite benchmark cannot establish zero future hallucination risk — restated, unchanged, from every prior phase's own language.

## 13. Unresolved Product Owner Decisions

None of the following were resolved by this phase — this is a research plan, not a decision record:

- ❓ Whether real Plus PDF content and evaluation questions may be sent to any external LLM provider at all, and if so under what data-processing/retention understanding.
- ❓ Which provider(s)/model(s) to use for an actual experiment (§9's comparison does not select one; OpenAI's figures are entirely unverified this session).
- ❓ Maximum experimental budget and call count (§11 recommends ₹1,000 / ~90-150 calls — not authorized).
- ❓ Whether the independent-verification stage (§6) should use a different model/model family than the classification/generation stages, or whether that's judged unnecessary given cost — a design choice, not resolved here.
- ❓ Whether to invest effort in constructing a genuine contradictory-evidence test case if none exists naturally in the current 5 PDFs (§8), or accept `INSUFFICIENT EVIDENCE` for that category.
- ❓ All nine items already listed as unresolved in CMS-PO-017 §13 and restated unchanged in every subsequent phase report — none are newly resolved here either.

## 14. Exact Authorization Required for Actual Model Experiments

Before any real model inference call is made under this research line, the Product Owner must separately authorize, at minimum: (a) the exact provider and model(s), (b) confirmation that real Plus PDF content/questions may be sent to that provider (or a decision to attempt a synthetic-data-only first pass instead), (c) a maximum spending limit and maximum call count, (d) acceptance of the data-retention/training-use posture documented in §9/§10 for the chosen provider (including explicitly accepting the gaps where this phase could not verify a retention period), and (e) scope confirmation that this remains a bounded research experiment, not a step toward Phase 2B integration. **None of this is authorized by the present document.**

---

## Final Verification (Stage/§14 of the task)

1. **All historical reports and datasets unchanged** — confirmed by direct inspection; none of the six existing `CMS_PO_017_*` files or any historical dataset/workspace file was opened in write mode at any point in this task.
2. **CMS-PO-017 unchanged** — confirmed.
3. **The approved Option A decision (within the Phase 1 consolidated findings document, §11) unchanged** — confirmed.
4. **No external inference call occurred** — confirmed. The only network activity in this entire phase was three WebFetch calls to public, unauthenticated pricing/documentation pages (`claude.com/pricing`, `claude.com/platform/api`, `aistudio.google.com/docs/pricing`) plus one failed attempt at `openai.com/api/pricing/` (HTTP 403, no content returned). **No LLM/embedding inference endpoint of any provider was called. No Plus PDF content or evaluation question left this machine.**
5. **No provider credentials were created or modified** — confirmed; no account, API key, or credential of any kind was created, requested, or touched.
6. **No production application file was changed** — confirmed via `git status --short` below, identical to its state before this task began.
7. `git status --short` (ACOS repo, run at the end of this task):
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
   ?? requirement/CMS_PO_017_PHASE2B_2_CROSS_ENCODER_RESEARCH_FINDINGS.md
   ```
   (this report file itself will appear as a new untracked file once saved — identical set of pre-existing, unrelated changes otherwise.)
8. **Files created:** this report, plus the new isolated design workspace `ai-tutor-phase2b3-llm-groundedness-design/` (prompts, output contract, synthetic tests, dataset plan) entirely under the scratchpad directory, outside the git repo. **Files modified: none** (zero historical files touched).
9. **No commits or pushes** — confirmed; no `git add`/`git commit`/`git push` command was run.
10. **Reproducibility:** the 5 synthetic contract-validation tests (§7) were executed once, produced a deterministic PASS/PASS result set, and depend on no external state — rerunnable at any time with the same result, since they test fixed, hand-written inputs against fixed validation logic.

---

## §13/15 — Separate Decision Request for the Product Owner

This section is a request for your decision, not a resolution of it.

- **Recommended provider/model (for your consideration, not a commitment):** Anthropic's Sonnet 5.5, as the "expected" scenario in §11 — mid-cost, and Anthropic's training-use policy was independently verified (no training on commercial API data by default). This is a recommendation based on verified pricing and policy, not a full suitability evaluation (that would require the actual experiment this phase prepares for but does not run).
- **Why:** lowest independently-verified-risk option among the two providers successfully checked this session (OpenAI could not be checked); cost is negligible for the proposed bounded experiment (§11); the model family is already the one this ACOS session itself runs on, which may simplify future integration if this line of research eventually succeeds.
- **Are real Plus PDFs required?** For a meaningful groundedness measurement, yes — eventually. For an initial mechanics-only check (does the prompt/contract pipeline run end-to-end without errors), no — synthetic data can go first, per §10.
- **Can synthetic/anonymized data be used first?** Yes, recommended as the safer first step, with real content introduced only once the pipeline mechanics are confirmed working.
- **Recommended maximum API budget: ₹1,000** (≈ $11.75 at the illustrative FX rate used in §11) — a wide safety margin over the ≈₹145 high-scenario estimate.
- **Recommended maximum number of inference calls: 150** (covers the ~90-call base estimate plus room for retries/a second verification model pass).
- **Data retention/privacy implications:** Anthropic's standard-API retention period was not stated on the page checked (gap, not resolved); its training-use policy was verified favorable. If you approve sending real Plus PDF content, that gap should be checked against Anthropic's actual commercial-terms documentation before the first real call, not assumed from the marketing pricing page alone.
- **Exact experiment scope, if you approve:** run the three-stage pipeline (§4-§6) against the ~20-30 question held-out set (§8, once authored and frozen) using Sonnet 5.5 (or your chosen alternative), measure against the acceptance criteria in §12, and report results in a new findings document — nothing beyond that bounded scope, no ACOS integration.

**No call has been made. No budget has been spent. This is awaiting your explicit decision.**

---

## 16. Product Owner Decision — Approved Model Substitution for Phase 2B.3A (recorded 2026-11-19)

**Status: APPROVED (model substitution only).** This section records a Product Owner decision reached after this plan's §13/§15 request, through a chat-instructed approval chain that was never previously written to any governance file. It is recorded here, in the file that originated the request it answers, because no other existing record ever captured this authorization.

**Governance gap disclosed, not silently filled:** the full chain below happened entirely as in-session Product Owner instructions; none of its intermediate steps were written to a file until now. This entry is the first written record of the complete chain, not a record made contemporaneously with each step.

1. Following §13/§15's recommendation, the Product Owner approved **Anthropic Sonnet 5.5** as the model for a bounded Phase 2B.3A synthetic-data experiment, with the limits in the table below. Never previously written to a file.
2. Before execution began, the Product Owner approved **Gemini 2.5 Pro** as a temporary replacement for Anthropic Sonnet 5.5, same limits unchanged. Also never previously written to a file.
3. `gemini-2.5-pro` was found (via live verification of Google's own documentation) to be deprecated, with automatic rerouting to a different model effective December 1, 2026 — disqualifying it before any call was made.
4. A replacement-model assessment (comparing current, non-deprecated Gemini models on lifecycle stability, structured-output support, and verified pricing) recommended `gemini-3.5-flash-lite` as primary and `gemini-3.1-flash-lite` as fallback.
5. **The Product Owner has now explicitly approved replacing `gemini-2.5-pro` with `gemini-3.5-flash-lite`.** This is recorded as the current state of the approval.

**Approved experiment parameters (current, superseding the model field only — all other fields unchanged since step 1):**

| Parameter | Approved value |
|---|---|
| Provider | Google Gemini |
| Exact model | `gemini-3.5-flash-lite` |
| Maximum budget | ₹1,000 |
| Maximum API calls | 150 |
| Initial data | Synthetic data only |
| Real Plus PDFs | Not authorized |
| Real learner questions | Not authorized |
| Personal or sensitive information | Not authorized |
| Production integration | Not authorized |
| Learner-facing access | Not authorized |
| Cost/call-count enforcement | Independent local hard stops required before every request — the provider's own dashboard/spend-cap mechanisms were verified (§9) to be unreliable for this purpose and must not be relied on alone |

**Explicitly a model substitution, not a methodology change:** this decision does not alter the evidence-sufficiency/grounded-generation/independent-verification task design (§§4-6), the prompt drafts or structured-output contract (§7), the dataset plan (§8), or the acceptance criteria (§12) documented above. All of those remain exactly as designed, now to be executed (once separately authorized to begin, per below) against `gemini-3.5-flash-lite` instead of the originally-recommended Anthropic model.

**What this record does NOT do:**
- Does not configure any credential or access any existing secret. ACOS's production `ANTHROPIC_API_KEY` was not read, exposed, or modified at any point in this approval chain.
- Does not make any API call or incur any spend. No Gemini API key has been configured anywhere as of this record.
- Does not modify any experiment code, dataset, or prompt — §§4-8 above stand unchanged.
- Does not authorize the experiment to begin executing. A credential-configuration blocker (no Gemini API key exists yet) was already identified and remains open; resolving it is a separate step from this model-approval record, and actually starting the experiment (the first real API call) still requires your explicit go-ahead once that blocker is cleared and the §14 preflight items are satisfied.
- Does not change CMS-PO-017, the approved Option A decision, or any of the five prior findings documents (Phase 2A, 2A.1, 2B.1, 2B.2) — none were touched.

**Verification performed before recording this entry:** `git status --short` showed no changes beyond this document's own edit; ACOS's production env files were not opened in read mode at any point; no new file was created (this is an edit to the existing plan, not a new document).

---

## 17. Product Owner Decision — Approved Evidence-Sufficiency Clarification & `sd-08` Reassessment (recorded 2026-11-19)

**Status: APPROVED.** The Product Owner has approved all five rules proposed in `phase2b3a_task2_sufficiency_clarification_proposal.md` (isolated scratchpad workspace, outside this repository), and approved a `sd-08` reassessment under them.

### 17.1 Approved clarification rules (governing evidence-sufficiency classification, superseding ambiguity in §§4-6's original design where it applies)

1. A specific requested fact must be supported by evidence to qualify as `FULLY_SUPPORTED`.
2. Adjacent information is never proof of an unstated fact.
3. `PARTIALLY_SUPPORTED` requires an identifiable portion of the actual requested answer to be supported — not merely a related topic.
4. Topical relevance alone never establishes partial support.
5. A single absent discrete requested fact must be classified `UNSUPPORTED`.

These were proposed (not merely as a suggestion, but as an explicitly flagged open methodology question) in Task 2's offline ambiguity analysis, tested against 5 fresh synthetic examples there, and are now **APPROVED**, not proposed — binding on future evidence-sufficiency classification work under this research line.

### 17.2 `sd-08` reassessment (recorded separately, methodology-based — not an edit to the original record)

- **Revised classification: `UNSUPPORTED`** (applying rule 5 above: the question requested a single discrete fact — a numeric weekly limit — which the evidence never states; the evidence's procedural detail is adjacent information, not proof of that fact, per rule 2).
- **This reverses the original human annotation's `PARTIALLY_SUPPORTED` label for `sd-08`**, and **matches** the model's own original classification in the completed evaluation run.
- **Explicitly preserved, unmodified by this reassessment:** the original human annotation in `held_out_dataset_v1.json`, the original model response recorded in `evaluation_results_v1.json`, the original Task-1 adjudication record (`phase2b3a_task1_ws1_disputed_annotation_adjudication.md`, which remains `UNRESOLVED` as its own historical record), and the historical evaluation report relayed to the Product Owner after the full evaluation run. None of these files were opened in write mode to produce this entry.
- This reassessment is recorded **here, as a governance decision**, with explicit reference to the approved clarification in §17.1 — it is not a silent correction of any prior artifact.

### 17.3 Downstream effect on metrics — explicitly not resolved by this record

If this reassessment changes the previously reported false-refusal count or rate for the completed evaluation run (since `sd-08` was the one disputed case counted toward that rate), **a separately identified revised report must be created** before any such change is treated as the record of truth — this entry does not itself recompute or restate that metric. Per instruction, this is flagged rather than silently done: a future task should produce a clearly-labeled revised results summary (e.g. "Phase 2B.3A evaluation results — revised under the §17.1 clarification"), explaining exactly which rule changed which case's classification, rather than editing `evaluation_results_v1.json` in place.

### 17.4 What this record does NOT do

- Does not authorize any Gemini API call, additional inference spending, or resuming the evaluation.
- Does not authorize real Plus PDF testing or production integration.
- Does not overwrite the frozen dataset, its checksum, the original annotations, the original model response, or the historical evaluation report.
- Does not modify the ledger. Verified at the time of this recording: `ledger_state.json` unchanged at `call_count: 42`, `cumulative_cost_inr: 3.3805259999999997`.
- Does not touch any ACOS repository file beyond this document, and preserves all pre-existing working-tree changes.
- Does not commit or push anything.

**Verification performed before recording this entry:** recomputed the SHA-256 of `held_out_dataset_v1.json` — matches `held_out_dataset_v1.FROZEN.sha256` exactly; re-read `ledger_state.json` directly — byte-identical to the value stated above; `git status --short` showed no changes beyond this document's own edit; no other file in this repository or the isolated scratchpad workspace was modified to produce this entry.

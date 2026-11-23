# CMS-PO-018 — Architecture Conditions-to-Evidence Traceability Matrix

**Type:** Evidence-audit document — **not a governance decision.** This document traces each of the 12 mandatory conditions recorded in §12a of `CMS_PO_018_AI_TUTORING_ARCHITECTURE_EVOLUTION_PO_DECISION.md` to its actual supporting evidence, remaining work, measurable acceptance criteria, implementation ownership, and authorization stage. It does not modify CMS-PO-018's approved conditions, does not close any CMS-PO-017 §13 item, and does not authorize Stage 2 or any later stage.

**Label discipline (carried forward, unchanged):** this document distinguishes, throughout, **Privacy Option B** (Third-Party AI Data Privacy decision — how much learner data may leave ACOS), **Architecture Option B** (CMS-PO-018 — the selected LLM-grounded architecture direction), and **integration-strategy Option D** (CMS-PO-017 — selective reuse of DeepTutor-derived libraries). These are three separate label systems and are never conflated below.

---

## 1. Executive Summary

All 12 conditions in CMS-PO-018 §12a were re-audited directly against the underlying evidence (research reports, the Stage 1/1.1 prototype's own test suite, and the two independent security reviews). **No discrepancy was found between §12a's existing 🟢/🟡/🔴 classifications and what the underlying evidence actually supports** — every classification in §12a held up under this audit; none is weakened or strengthened here. (One clarifying nuance, not a contradiction, is noted under Condition 11: the *general* ACOS auth/entitlement system is multi-user-safe by virtue of serving every other ACOS feature, but the *AI-tutoring-specific* code path — which does not yet exist in production — has zero direct cross-user test coverage, consistent with §12a's own "never tested" classification for this specific feature.)

**Evidence-strength assessment, stated without overclaiming:** 3 of 12 conditions are backed by unmodified, pre-existing, already-in-production ACOS components (auth, entitlement, CMS lifecycle) and require no new validation — only that future work not bypass them. 6 of 12 are backed by a prototype-level demonstration (Stage 1/1.1, independently reviewed twice, zero Critical/Important findings) or a small-sample synthetic research result (Phase 2B.3A V2, 15 scored cases) — real, but neither production-scale nor production-implemented. 1 condition (independent verification) is only partially demonstrated, with a disclosed verifier miss and a disclosed structural error on record. 1 condition (cross-user isolation) has **zero** direct evidence of any kind. 1 condition (reproducibility/cost) is split — reproducibility is well-evidenced, cost/latency is measured only at a scale roughly four orders of magnitude below any realistic production volume. None of this constitutes a production guarantee for any condition; that language is preserved from CMS-PO-018 itself and not softened here.

---

## 2. Source and Evidence Inventory

All files below were read in full or in targeted relevant part for this audit. None was modified.

**ACOS repository (`requirement/`):**
- `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md` (§13's 9 items, §16 model-substitution decision, §17 approved evidence-sufficiency clarification)
- `CMS_PO_017_PHASE2A_TOPIC_SCOPE_VALIDATION_FINDINGS.md`
- `CMS_PO_017_PHASE2A_1_RECALIBRATION_FINDINGS.md`
- `CMS_PO_017_PHASE2B_1_SEMANTIC_RETRIEVAL_RESEARCH_FINDINGS.md`
- `CMS_PO_017_PHASE2B_2_CROSS_ENCODER_RESEARCH_FINDINGS.md`
- `CMS_PO_017_PHASE2B_3_LLM_GROUNDEDNESS_RESEARCH_PLAN.md` (including its §16/§17 PO-decision additions)
- `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` (Privacy Option B, DRAFT — PENDING FORMAL REVIEW)
- `CMS_PO_017_REMAINING_DECISIONS_CLOSURE_PLAN.md`
- `CMS_PO_018_AI_TUTORING_ARCHITECTURE_EVOLUTION_PO_DECISION.md` (§§3, 6-8, 12, 12a — read in full for this audit)

**Isolated scratchpad workspace (`ai-tutor-phase2b3a-preflight/`, outside the ACOS repository):**
- `stage1_allowlist_prototype/IMPLEMENTATION_REPORT.md` (Stage 1: 15 numbered test cases, 22/23 passed, 1 correctly skipped)
- `stage1_allowlist_prototype/STAGE1_1_SECURITY_CORRECTION.md` (Stage 1.1: tests 16-22, closing the forged-`ResolvedScope` finding; 33/34 total, 1 skip unchanged)
- `phase2b3a_security_assessment_topic_scoped_retrieval.md` (the independent security assessment that found the LLM-phase prototype had no retrieval/allow-list mechanism at all prior to Stage 1)
- `phase2b3a_stage2_acos_internal_integration_proposal.md` (maps the design to real ACOS components: `requireUser`, `cmsAccessGate`, `contentItemRepository`; finds zero existing ACOS files need modification)
- `phase2b3a_revised_evaluation_report_v2.md` and `evaluation_results_v2.json` (Version 2 results: 15 scored cases, 100% accuracy, 0% false-answer, 0% false-refusal, under CMS-PO-017 §17's approved clarification)
- `phase2b3a_task1_ws3_verifier_challenge_dataset.json` (the prepared `vc-01`-`vc-06` planted-defect cases — prepared, never executed against a real model)
- `ledger_state.json` (persisted cost/call state)

---

## 3. Complete 12-Condition Traceability Matrix

| Condition ID | Approved condition (verbatim, §12a) | Current status (per §12a) | Existing evidence | Evidence limitations | Remaining work | Acceptance criteria | Responsible component | Authorization stage (earliest satisfiable) | Blocking dependencies |
|---|---|---|---|---|---|---|---|---|---|
| **CMS-PO-018-C01** | "ACOS server-side authentication remains authoritative." | 🟢 Demonstrated | `requireUser`, `packages/core-identity/src/session.ts:78` — existing, unmodified, re-verified live in the Stage 2 proposal | None for the condition itself; it is a "do not bypass" requirement on an already-correct component | None technically — only verify no future implementation routes around it | Any new AI-tutoring route must call `requireUser` (or an equivalent already-authoritative check) before any topic/document resolution; test: unauthenticated request → rejected before any other step runs | `packages/core-identity/src/session.ts` (`requireUser`) | Already satisfied; must be re-demonstrated at Stage 2 integration | None |
| **CMS-PO-018-C02** | "Existing Plus entitlement checks remain authoritative." | 🟢 Demonstrated | `cmsAccessGate`, `apps/web/src/server/cmsAccessGate.ts` — existing, unmodified, re-verified live in the Stage 2 proposal | Same as C01 | Same as C01 | Non-Plus or no-entitlement request → rejected before topic resolution | `apps/web/src/server/cmsAccessGate.ts` | Already satisfied; must be re-demonstrated at Stage 2 integration | None |
| **CMS-PO-018-C03** | "CMS topic resolution and lifecycle-status inheritance remain authoritative." | 🟢 Demonstrated | `packages/core-cms/src/contentItemRepository.ts`, `content_items` schema (migration 0062), ancestor-chain resolution — existing, unmodified, re-verified live in the Stage 2 proposal | Same as C01 | Same as C01; note the Stage 1 prototype's own `find_with_ancestor_chain()` in `topic_catalog.py`/`allowlist.py` is a *synthetic mirror* of this logic, not the real mechanism itself | A production AI-tutoring path must resolve topic status/ancestry only through `contentItemRepository`, never a parallel implementation | `packages/core-cms/src/contentItemRepository.ts` | Already satisfied (real mechanism); the prototype's *mirror* of it is Stage 1-complete | None |
| **CMS-PO-018-C04** | "Strict server-side document allow-list enforcement is mandatory." | 🟡 Needs validation (prototype-only) | `stage1_allowlist_prototype/allowlist.py` + `IMPLEMENTATION_REPORT.md` tests 1-9,11,15; `STAGE1_1_SECURITY_CORRECTION.md` tests 16-22; two independent reviews, zero Critical/Important findings after the second | Pure Python prototype, synthetic catalog, not real ACOS database/content; the prototype's own `weakref` capability-registry mechanism is explicitly disclosed as not the production mechanism | Build the equivalent mechanism as real ACOS backend code (new package/route per the Stage 2 proposal), re-validate against real `content_items` | A production request can only ever retrieve documents in the server-computed allow-list for its resolved topic; test: forged/foreign document ID in a real request → rejected before dispatch | Prototype: `allowlist.py`. Production: not yet built — proposed as a new package per the Stage 2 proposal | Stage 1/1.1 complete (prototype); Stage 2/3 required for production | Stage 2 authorization (not yet granted) |
| **CMS-PO-018-C05** | "Unauthorized chunks must never reach the LLM." | 🟢 Demonstrated (prototype) / 🟡 not yet in a real ACOS code path | `generation_boundary.py`; `IMPLEMENTATION_REPORT.md` test 10 (`retrieve_chunks_SIMULATED_BUG`, defense-in-depth), test 12 (7 parametrized failure modes, `call_count == 0`); `STAGE1_1_SECURITY_CORRECTION.md` tests 16b/17/18/19/20 | Same prototype-only limitation as C04; no real LLM call path exists in ACOS yet to demonstrate this against | Implement the same chunk-level re-validation immediately before any real Gemini call in the production code | A chunk whose `doc_id` is outside the resolved allow-list must raise before any provider call; test: simulated retrieval bug injecting a foreign chunk → caught, zero provider calls | Prototype: `generation_boundary.py`. Production: not yet built | Stage 1/1.1 complete (prototype); Stage 2/3 required for production | Same as C04 |
| **CMS-PO-018-C06** | "Evidence sufficiency classification must precede answer generation." | 🟢 Demonstrated (synthetic) | Phase 2B.3/2B.3A design (prompt/output-contract sequencing) + measured: 15/15 scored cases, 100% accuracy, Version 2 (`evaluation_results_v2.json`, `phase2b3a_revised_evaluation_report_v2.md`) | Synthetic-only, self-authored dataset, 15 scored cases (5 of 20 untested due to a now-resolved rate-limit issue) | Re-validate on real (or approved non-personal) document content, larger sample | Generation is only invoked for questions classified `FULLY_SUPPORTED`/`PARTIALLY_SUPPORTED`; test: `UNSUPPORTED`/`CONTRADICTORY` classification → generation step never called | `run_full_evaluation.py`'s stage-A→stage-B sequencing; `output_contract_v1.py`'s disposition field | Demonstrated pre-Stage-1 (research phase); re-validation can occur offline/via a bounded experiment before Stage 2 | Privacy Option B (blocks real-document content for re-validation) |
| **CMS-PO-018-C07** | "Generated answers must undergo independent verification." | 🟡 Only partially demonstrated | Phase 2B.3A's full run: same-model verification step found one genuine verifier miss (a correctly-hedged partial answer mis-classified `FULLY_SUPPORTED`) and one structural error (citing a claim index that did not exist in the answer's own claim list) — both disclosed in the original run, not hidden | Same-model only; no cross-model (different model/family) verification was ever built or tested; `vc-01`-`vc-06` planted-defect challenge cases exist (`phase2b3a_task1_ws3_verifier_challenge_dataset.json`) but have **never been executed against a real model** | Run the prepared `vc-01`-`vc-06` set against a real model to measure actual precision/recall; decide whether cross-model verification is required (CMS-PO-018 §10 open question, unresolved) | Verifier correctly flags ≥X% of planted defects (recall) with ≤Y% false flags on correct answers (precision) — no numeric target set yet, per CMS-PO-018 §8 | `run_full_evaluation.py`'s stage-C prompt; `output_contract_v1.py`'s `verification_result` field | Can be validated via a separately-authorized bounded live experiment (same pattern as the original 2B.3A live validation) **before** Stage 2; does not itself require ACOS integration | A separate Product Owner decision on whether cross-model verification is required (CMS-PO-018 §10); any such experiment remains gated by Privacy Option B if real content is used |
| **CMS-PO-018-C08** | "PDF page-level citations must be preserved." | 🟢 Demonstrated (synthetic) | 100% citation-literal-match measured in Phase 2B.3A (`evaluation_results_v2.json`); page-aware chunking pattern validated since Phase 1 (no chunk spans two source pages) | Synthetic-only; real PDF page-citation accuracy has never been measured | Re-validate against real (or approved non-personal) PDF content once available under Privacy Option B or an approved exception | Every generated citation's page number matches the actual source location of the cited claim; test: deliberately mis-cited page → caught by citation-accuracy check | Chunking logic (Phase 1 pattern) + `output_contract_v1.py`'s citation fields | Demonstrated (research); re-validation possible offline/bounded-experiment before Stage 2 | Privacy Option B (for real-content re-validation) |
| **CMS-PO-018-C09** | "Unsupported questions must receive explicit no-answer responses." | 🟢 Demonstrated | 0% false-answer rate on Phase 2B.3A V2's 15 scored cases; distinct no-answer/refusal disposition has existed by design since Phase 1.1 | Same 15-scored-case, synthetic-only limitation as C06/C08 | Re-validate at larger scale / real content | `UNSUPPORTED`/`CONTRADICTORY` classification always yields an explicit refusal, never a confident answer; test: genuinely unsupported question → refusal, 0 false answers | `output_contract_v1.py`'s disposition logic | Demonstrated (research); re-validation possible offline/bounded-experiment before Stage 2 | Privacy Option B (for real-content re-validation) |
| **CMS-PO-018-C10** | "Authorization, retrieval and verification failures must fail closed." | 🟢 Demonstrated by design / 🟡 not yet in production code | `ledger.py`'s fail-closed design (refuses on missing/invalid pricing or token data); `allowlist.py`/`generation_boundary.py`'s raise-on-every-failure-mode design (`IMPLEMENTATION_REPORT.md` test 12, 7 parametrized modes); no silent fallback observed in any phase | Prototype/ledger-level only; no ACOS production code implementing this exists yet | Implement equivalent fail-closed handling in the real ACOS AI Gateway route | Every failure mode (auth, entitlement, topic resolution, retrieval, verification) raises/rejects rather than defaulting to permissive or silent-success behavior; test matrix: same 7+ modes re-run against production code | Prototype: `allowlist.py`, `generation_boundary.py`, `ledger.py`. Production: not yet built | Stage 1/1.1 complete (prototype design pattern); Stage 2/3 required for production | Stage 2 authorization |
| **CMS-PO-018-C11** | "Cross-topic and cross-user isolation must be demonstrated." | Cross-topic: 🟢 Demonstrated. Cross-user: 🔴 **Never tested** | Cross-topic: 0 leakage across every phase tested (Phase 1 through Stage 1.1; `IMPLEMENTATION_REPORT.md` test 9 + direct audit-log evidence showing `served_doc_ids` exactly equals `allowed_doc_ids` per topic). Cross-user: **no evidence of any kind exists anywhere in this research line** | Cross-topic evidence is prototype/synthetic-only (same limitation as C04/C05). Cross-user: zero direct test coverage for the AI-tutoring-specific code path — clarifying note, not a contradiction of §12a's classification: the *general* ACOS auth/entitlement system (`requireUser`/`cmsAccessGate`) is multi-user-safe by virtue of serving every other existing ACOS feature, but that general safety has never been directly exercised through this specific feature's request path | Design and execute a multi-user test scenario (two distinct authenticated users, overlapping and non-overlapping topic access) once a production code path exists | Cross-topic: 0 leakage, hard gate (already met in prototype). Cross-user: two different authenticated users' requests never cross-contaminate — no test exists yet to pass or fail | Cross-topic: `scoped_retrieval.py`/`generation_boundary.py` (prototype). Cross-user: no component — requires Stage 2 integration to test meaningfully | Cross-topic: Stage 1/1.1 complete. Cross-user: **must wait for Stage 2** (a single-process prototype cannot meaningfully simulate two real ACOS user sessions) | Stage 2 authorization; this is explicitly listed as a Stage 3 (internal validation) gate item in §6 below |
| **CMS-PO-018-C12** | "Reproducibility, latency and cost must be evaluated." | Reproducibility: 🟢 Demonstrated. Latency/cost: 🟡 Measured only at tiny research scale | Reproducibility: bit-identical reruns confirmed in Phase 2A.1, 2B.1, 2B.2, and 2B.3A (each phase's own report states its repeat-run result). Cost/latency: ≈₹0.08/call average across 42 real calls, `gemini-3.5-flash-lite` pricing, recorded in `ledger_state.json` and `phase2b3a_revised_evaluation_report_v2.md` | Cost/latency figure is from 42 calls total on short synthetic documents — roughly 4 orders of magnitude below any realistic production monthly volume; never modeled at real Plus-PDF content size or concurrency | Build a production cost/latency model at realistic learner volume and real document sizes before any budget/spend-ceiling decision (CMS-PO-017 §13 item #4) | Reproducibility: identical classifications under a frozen configuration (already met). Cost: a production estimate with stated assumptions, reviewed against the eventual CMS-PO-017 §13 item #4 budget decision | `ledger.py` (research-scale cost tracking); no production cost model exists yet | Reproducibility: already demonstrated. Cost/latency: realistic modeling requires at least Stage 2-scale testing, ideally Stage 3 | CMS-PO-017 §13 item #4 (budget ceiling, unresolved) |

---

## 4. Acceptance Criteria Detail

For every condition: test scenario, expected behavior, measurable pass/fail criterion, evidence to retain, required data sensitivity, and whether external LLM inference is needed for that specific test — then categorized into exactly one of the six buckets the governing task defines. **A passing prototype test is not treated as proof of production security anywhere below** — conditions C04/C05/C10 are explicitly categorized as requiring ACOS integration before their production form can be tested, regardless of the prototype's own passing results.

| Condition | Test scenario | Expected behavior | Pass/fail criterion | Evidence to retain | Data sensitivity required | External LLM inference required? | Category |
|---|---|---|---|---|---|---|---|
| C01 | Unauthenticated request to a new AI-tutoring route | Rejected before any topic/document logic runs | HTTP 401/redirect, zero downstream calls | Request log showing rejection point | Synthetic | No | Already demonstrated (component unmodified); re-confirm at ACOS integration |
| C02 | Authenticated, non-Plus request | Rejected before topic resolution | Same as C01 | Request log | Synthetic | No | Already demonstrated; re-confirm at ACOS integration |
| C03 | Topic with a DRAFT ancestor above a PUBLISHED leaf | Entire chain rejected, not just the leaf | `AncestorNotPublishedError`-equivalent raised | Request log / test output | Synthetic | No | Already demonstrated (prototype mirror passed; real mechanism pre-existing) |
| C04 | Caller-supplied foreign document ID in a real request | Rejected before retrieval dispatch | Exception raised, zero chunks returned | Request/audit log | Synthetic or approved non-personal | No | **Requires ACOS integration** (prototype-only today) |
| C05 | Simulated retrieval bug injecting an out-of-scope chunk | Caught at the generation boundary | Exception raised, zero provider calls (`call_count == 0`) | Audit log, provider-call counter | Synthetic or approved non-personal | No (the test itself needs no real call; it proves no call happens) | **Requires ACOS integration** (prototype-only today) |
| C06 | An `UNSUPPORTED`-evidence question | Generation step never invoked | Provider-call log shows 0 generation calls for that case | Stage-A/B call log | Synthetic (can extend to approved non-personal) | Yes, to measure in a live run (already done once for research) | Already demonstrated (research scale); can be re-validated offline/bounded-experiment |
| C07 | The prepared `vc-01`-`vc-06` planted-defect cases | Verifier flags each planted defect | Precision/recall computed against the 6 known-ground-truth cases | Verifier output + ground-truth comparison | Synthetic | Yes — these cases have never been run against a real model | **Requires external inference authorization** (a new, separately-bounded live experiment) |
| C08 | Deliberately mis-cited page number in a synthetic answer | Flagged as a citation error | Citation-accuracy check fails as expected | Verifier/contract output | Synthetic | Yes, to measure in a live run (already done once) | Already demonstrated (research scale) |
| C09 | A genuinely unsupported synthetic question | Explicit refusal, no answer text | 0 false answers | Stage-A classification output | Synthetic | Yes (already done once) | Already demonstrated (research scale) |
| C10 | Missing/invalid pricing or token-count data mid-request | Request refused, reservation retained | No silent "proceed anyway" path; ledger state unchanged on failure | Ledger before/after state | Synthetic | No | Already demonstrated (prototype/ledger design); **requires ACOS integration** for the production route itself |
| C11 (cross-topic) | Two synthetic topics, overlapping question | Served documents never cross topic boundaries | `served_doc_ids ⊆ allowed_doc_ids` for the resolved topic only | Audit log | Synthetic | No | Already demonstrated (prototype) |
| C11 (cross-user) | Two distinct real authenticated ACOS users, one topic each | No cross-contamination of either user's results | A dedicated test that does not yet exist | A test design that must be written first | Approved non-personal (two real test accounts) | Possibly, depending on test design | **Requires ACOS integration** (cannot be meaningfully tested in the single-process prototype) |
| C12 (reproducibility) | Rerun an identical frozen configuration | Identical classifications | Bit-identical output across ≥2 runs | Already captured in every phase's own report | Synthetic | Depends on phase (already done) | Already demonstrated |
| C12 (cost/latency) | Realistic-volume cost projection | A stated, assumption-labeled production estimate | Reviewed against CMS-PO-017 §13 item #4 once that decision is made | A new cost-modeling document (not yet written) | N/A (modeling exercise, no new calls needed) | No | **Can be validated offline** — no new experiment required, just analysis |

---

## 5. Authorization-Stage Mapping

Stages are used exactly as CMS-PO-018's governing task defines them. **No stage beyond Stage 1.1 is currently authorized; this table does not imply otherwise for any condition.**

| Stage | Status | Conditions satisfied at this stage |
|---|---|---|
| **Stage 1** — Prototype-only allow-list proof | **Completed** | C04, C05, C10, C11 (cross-topic half) — all at prototype level only |
| **Stage 1.1** — Prototype security correction, independently reviewed | **Completed** | Closes the one Important finding against C04/C05 (forged scope); no new condition newly satisfied, but C04/C05's prototype-level evidence is strengthened |
| **Stage 2** — ACOS internal integration | **Not authorized** | Where C04, C05, C10 would first become demonstrable in a real ACOS code path; where C11's cross-user half first becomes testable at all |
| **Stage 3** — Integrated security and functional validation | **Not authorized** | Where C01-C12 would all need to be re-demonstrated together, in the real integration, including C11's cross-user test and a realistic (not research-scale) C12 cost/latency model |
| **Stage 4** — Controlled learner pilot | **Not authorized** | Requires all of the above plus the outstanding CMS-PO-017 §13 items (provider, budget, question cap, pilot topics) and any upgrade beyond Privacy Option B if real learner data is to be processed |

Conditions C01, C02, C03, C06, C08, C09 do not require any further stage to reach their *current* (research-scale/pre-existing-component) evidence level — they are already as demonstrated as this research line's own non-production scope allows. Their production-scale re-demonstration still occurs at Stage 2/3 alongside everything else.

---

## 6. Critical Release Blockers

### Blocking Stage 2 implementation authorization

**Technical blockers** (require building/testing, not a human decision):
- No production implementation of the server-side document allow-list exists yet (C04/C05) — the Stage 2 proposal's own file-level plan addresses this, but it is unbuilt.
- No production fail-closed enforcement exists for the AI-tutoring path specifically (C10).

**Unresolved Product Owner decisions** (require a human choice, not building):
- CMS-PO-017 §13 items #1 (production LLM provider), #3 (question cap), #4 (budget ceiling), #5 (pilot topics), #8 (re-ingestion strategy), #9 (production infrastructure) — none resolved by CMS-PO-018 or this audit.
- CMS-PO-018 §10's open question on whether cross-model independent verification is required before proceeding further on C07.
- Stage 2 itself requires its own separate explicit Product Owner authorization, independent of the above (CMS-PO-018 §11).

### Blocking Stage 3 internal validation

**Technical blockers:**
- Cross-user isolation (C11) has no test design yet and cannot be created until a Stage 2 code path exists to test against.
- Verifier precision/recall (C07) has a prepared planted-defect dataset (`vc-01`-`vc-06`) that has never been run against a real model — this is buildable/runnable now as a separately-authorized bounded experiment, but has not happened.
- Document lifecycle / stale-index invalidation (Stage 1's own test 14) remains structurally untestable until a real dynamic retrieval/index step exists — explicitly deferred since Stage 1, not newly discovered here.
- Realistic-scale cost/latency modeling (C12) does not exist — the only figure available is research-scale (42 calls, synthetic content).

**Unresolved Product Owner decisions:**
- Whether real-document (not synthetic) evaluation is sought as a precondition for Stage 3, or deferred to a later gate (CMS-PO-018 §10, unresolved) — this interacts directly with Privacy Option B, since real Plus PDF content cannot be used without a separate privacy authorization.

### Blocking Stage 4 learner pilot approval

**Technical blockers:**
- Everything above, demonstrated at production scale rather than prototype/research scale.
- Citation accuracy (C08) and evidence sufficiency (C06/C09) re-validated against real document content, not only synthetic.

**Unresolved Product Owner decisions:**
- All of CMS-PO-017 §13's still-open items.
- **Privacy Option B is the single most binding constraint on Stage 4 specifically**: it currently prohibits real learner questions and unapproved Plus PDF excerpts from reaching any external provider at all — a learner pilot by definition requires real learner questions, so Stage 4 cannot proceed under Privacy Option B as currently written. This is not a technical blocker; it is a Product Owner decision already made (Option B, restricted) that would need its own separate reconsideration (per the privacy decision record's own §9 "Conditions for reconsidering the policy") before Stage 4 could be approved.
- Provider selection and operational controls (rate limits, spend caps) at production scale — CMS-PO-017 §13 items #1/#3/#4, unresolved.

---

## 7. Unresolved Governance Dependencies

- **CMS-PO-017 remains unchanged** by this audit; its §13 items are listed above exactly as open as the Remaining Decisions Closure Plan describes them — none is closed here.
- **CMS-PO-018's Architecture Option B selection (§12) and its 12 conditions (§12a) remain exactly as approved** — this document traces evidence against them; it does not modify them, even where it identifies a condition (C07, C11-cross-user) with thin or absent evidence. Any such finding is a prompt for future work, not an edit to the approved record.
- **Privacy Option B remains unchanged** and is identified above as the single binding constraint on Stage 4 specifically (and a partial constraint on any real-content re-validation work under C06/C08/C09).
- **Integration-strategy Option D (CMS-PO-017) remains unchanged** and unaffected by any finding in this audit.
- No Stage 2, 3, or 4 authorization is granted, implied, or recommended as already-decided by this document.

---

## 8. Recommended Next Actions

In dependency order, none of which is authorized by this document itself:

1. **Resolve CMS-PO-018 §10's open question** on cross-model independent verification — this determines whether C07's remaining work includes a new provider decision or not.
2. **If desired, separately authorize a small, bounded live experiment** (same pattern as the original Phase 2B.3A validation) to run the existing `vc-01`-`vc-06` planted-defect cases against a real model and finally measure verifier precision/recall for C07 — this does not require ACOS integration and would not need to wait for Stage 2.
3. **Separately authorize Stage 2** (ACOS internal integration) only once the above is addressed and the Product Owner is ready to resolve CMS-PO-017 §13 item #7 (retrieval technology — already characterized by the Closure Plan as "closer to ratify than decide from scratch" given Architecture Option B's selection).
4. **Design the cross-user isolation test (C11)** as part of Stage 2's own scope, since it cannot be meaningfully built or run before a real code path exists.
5. **Build a realistic-volume cost/latency model (C12)** before CMS-PO-017 §13 item #4 (budget ceiling) is decided — this can be done analytically now, without any new API call, using the research-scale figures already on record plus stated production-volume assumptions.
6. **Reconsider Privacy Option B only when Stage 4 is actually being planned**, not before — per the privacy decision record's own §9 conditions for reconsideration.

---

## Preservation Verification

- **Frozen dataset checksum:** recomputed — matches `held_out_dataset_v1.FROZEN.sha256` exactly, before and after this task.
- **Ledger state:** read directly, both before and after — `{"call_count": 42, "cumulative_cost_inr": 3.3805259999999997}` — byte-identical, not modified.
- **CMS-PO-017 (including §13/§16/§17), CMS-PO-018 (including §12a's 12 approved conditions), the Third-Party AI Data Privacy decision record, the Remaining Decisions Closure Plan, and every Phase 2A/2A.1/2B.1/2B.2/2B.3 report** were read only, in full or in targeted relevant part; none was modified.
- **No CMS-PO-017 §13 item was closed.** No CMS-PO-018 condition was altered.
- **`git status --short`:** shows only this one new file beyond the pre-existing repository state (four pre-existing unrelated modified files, and the ten pre-existing untracked `requirement/CMS_PO_017_*`/`CMS_PO_018_*` files from prior work).
- **Zero API/network calls** were made or needed for this task — pure document audit from already-existing records.
- **No commits or pushes** were made.

This document traces evidence to conditions; it authorizes nothing beyond its own existence. Stage 2, 3, and 4 remain unauthorized.

# CMS-PO-018 — C07 Independent Verifier Experiment: Authorization in Principle

**Decision ID:** CMS-PO-018-C07-AUTH (new record; CMS-PO-018 itself is not renumbered or rewritten)
**Status: AUTHORIZED IN PRINCIPLE — NOT YET CLEARED FOR EXECUTION.** Recorded 2026-11-20. This record authorizes, as a governance matter, a future bounded evaluation of condition C07 (independent answer verification) using the existing `vc-01`-`vc-06` challenge set. **No inference call is made by this record. Execution requires the preflight in §5 to pass first, exactly as every prior live-call task in this research line has required.**

**Label discipline (unchanged):** this authorization concerns **CMS-PO-018 Architecture Option B's §12a condition 7** (independent answer verification) specifically. It is distinct from **Privacy Option B**, **integration-strategy Option D**, and **Retrieval Technology Option C** — none of which this record touches.

---

## 1. Objective

Measure, for the first time against a real model, what `CMS_PO_018_CONDITIONS_TO_EVIDENCE_TRACEABILITY_MATRIX.md` found had never been measured: condition C07's verifier **precision and recall**, specifically:

- False acceptance rate of unsupported/defective answers (the verifier wrongly says `ANSWER` when it should `REJECT`).
- False rejection rate of valid answers (the verifier wrongly says `REJECT` when the answer is actually sound) — not applicable to this dataset, since all 6 `vc-` cases are deliberately flawed by design; this experiment measures the false-acceptance side specifically, and recall is computed as (defects correctly caught) / (total planted defects = 6).
- A full confusion matrix and per-case outcome, using the existing dataset at `phase2b3a_task1_ws3_verifier_challenge_dataset.json` (isolated scratchpad) — **6 cases (`vc-01`-`vc-06`), synthetic-only, entirely fictional "Riverside Logistics" content, independently invented and never overlapping with any prior dataset in this research line**, each with a hand-specified `expected_verifier_decision` already recorded.

---

## 2. Data

**Synthetic challenge data only** — the 6 `vc-` cases, as they already exist. No real learner questions, no real Plus PDF content, no personal information. This satisfies Privacy Option B without requiring any change to it.

---

## 3. Model/Provider and Cost Documentation (required before execution, per instruction — documented here, not yet acted on)

- **Exact model/provider:** `gemini-3.5-flash-lite`, via the Google Gemini API — the same model already approved in `CMS_PO_018_AI_TUTORING_ARCHITECTURE_EVOLUTION_PO_DECISION.md` §16/§17's model-substitution chain (Sonnet 5.5 → Gemini 2.5 Pro → `gemini-3.5-flash-lite`, approved and live-validated). No new provider/model selection is made by this record.
- **Call-count ceiling for this experiment:** **15 calls**, carved out of the existing remaining ledger allowance (currently 108 calls remaining of the original 150). This is a sub-budget, not an expansion: 108 − 15 = 93 would remain for any other separately-authorized use after this experiment, if it runs.
  - **Expected number of calls:** 6 (one independent-verification call per `vc-` case, reusing each case's already-specified candidate answer and claim-to-evidence map — this experiment tests the verification stage specifically, not a fresh sufficiency+generation run per case, since the dataset already embeds a fixed candidate answer to verify). A second full run of all 6 cases is included in the 15-call ceiling specifically to test **reproducibility** (bit-identical decisions across two independent runs, consistent with every prior phase's own discipline) — 6 + 6 = 12 calls for two full passes, with a 3-call margin for the possibility that a single case's verification needs more than one call to fully specify (e.g. if a structured-output retry-on-malformed-response path is needed — note: this is not an automatic retry on a *failed* call, which remains prohibited by the ledger's no-retry rule; it is budget headroom only, not a license to retry).
- **Maximum spend for this experiment: ₹5.00**, carved out of the existing remaining budget (currently ≈₹996.62 of the original ₹1,000). At the already-measured research-scale average of ≈₹0.08/call, 15 calls would cost ≈₹1.20 — the ₹5.00 ceiling is a conservative margin, not an estimate of actual expected cost.
- **Input/output token assumptions:** consistent with the existing `ledger.py` design — a conservative 2048-token output reservation per call, actual input tokens estimated from each case's real question/evidence/candidate-answer text (all six cases are short, single-document, single-passage synthetic content, consistent with the token volumes already measured in the Phase 2B.3A live run).
- **Stop conditions:** identical to the existing ledger's design — no automatic retry on a failed or ambiguous call; an uncertain outcome's reservation is never released/refunded (it counts against the 15-call sub-ceiling regardless of outcome); the experiment stops immediately if either the 15-call or ₹5.00 sub-ceiling would be exceeded, or if the underlying ledger's own 150-call/₹1,000 ceiling would be exceeded (it will not be, given the sub-budget's small size relative to the 108/₹996.62 remaining, but the check must still run).
- **Ledger reservation and reconciliation procedure:** reuse the existing `ledger.py`/`gemini_client.py` mechanism **verbatim** — no new reservation logic is designed or authorized by this record. Every call in this experiment must pass through the existing `check_and_reserve()`/`reconcile()` pattern exactly as Stage 1.1 built and the live-validation task exercised it.
- **Provider paid-tier eligibility preflight:** reuse the exact preflight pattern already established for the bounded live-validation task (credential presence check without exposing the value; model/pricing reconfirmation; a non-billed `models.list`-style probe; code-version/ledger-capacity checks) — not a new preflight design.

---

## 4. Measurement Plan

For each of the 6 cases, record: the verifier's actual structured decision, whether it matches the case's pre-specified `expected_verifier_decision`, and — for any mismatch — whether it is a false acceptance (verifier said `ANSWER`/accepted a defect it should have rejected) or an unexpected false rejection (verifier rejected something the case expected it to catch differently, or rejected for the wrong stated reason). Build the full 6-row confusion matrix and compute: false-acceptance rate = (defects wrongly accepted) / 6; recall on planted defects = (defects correctly caught, for any reason matching the case's own `exact_reason_for_rejection` category) / 6. Precision in the classical sense (true positives / all positive verifier flags) is not separately meaningful here since all 6 cases are defective by design and there is no clean-answer control case in this specific dataset — this limitation is disclosed, not hidden; a future, separately-authorized extension could add clean-answer control cases if precision needs a cleaner denominator.

---

## 5. Remaining Execution Prerequisite (explicit, per instruction)

**This experiment is authorized in principle only. It is not cleared to execute.** Before any call under this authorization is made, the exact 10-point preflight already established for the bounded live-validation task must be run fresh and must pass in full, including:

- Confirmation the dedicated isolated Gemini credential is still present and valid (a non-billed probe, not an inference call).
- Reconfirmation of `gemini-3.5-flash-lite`'s current pricing/availability (figures may drift; the existing ₹5.00/15-call ceiling assumes no material change).
- Confirmation the ledger's actual current state still shows sufficient remaining capacity (it does, as of this record: 108 calls/≈₹996.62 remaining — but the preflight must re-read the live file at execution time, not trust this record's snapshot).
- Confirmation of paid-tier eligibility (the prior finding that the account was briefly on the free tier must not have recurred; the resolution recorded earlier in this research line must still hold).

**If the preflight finds the account is not genuinely paid-tier, the credential has expired, or pricing has materially changed, execution must stop and the discrepancy must be reported — exactly as every prior preflight in this research line has required.** This record does not waive that requirement; it exists precisely because that requirement has already been found necessary once in this project.

---

## 6. What This Authorization Does Not Permit

- **No inference call is made or authorized to occur automatically** by this record — it authorizes the experiment "in principle," pending the §5 preflight.
- **No expansion of the existing 150-call/₹1,000 ledger** — this experiment's 15-call/₹5.00 sub-budget is carved out of, not added to, the existing remaining allowance.
- **No change to Privacy Option B** — only synthetic data is used.
- **No Stage 2, Stage 3, or Stage 4 authorization** — this record concerns condition C07 specifically and nothing else.
- **No resolution of CMS-PO-017 §13 items** beyond what is already recorded elsewhere.

---

## 7. Relationship to Governance

- **CMS-PO-017 remains unchanged.**
- **CMS-PO-018 Architecture Option B (§12/§12a) remains unchanged** — condition C07 remains marked "only partially demonstrated" until this experiment, if executed, produces a result; this record does not itself change that classification.
- **Privacy Option B remains unchanged.**
- **This authorization is linked to, but separate from, `CMS_PO_018_STAGE2_IMPLEMENTATION_AUTHORIZATION.md`** — per that document's own §4, Stage 2 implementation authorization does not imply this experiment's authorization, and this experiment's authorization does not imply or expand Stage 2's scope. The two are independent.

---

## 8. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-20 | Initial record created, authorizing in principle a bounded C07 verifier-precision/recall experiment against `vc-01`-`vc-06`, with a 15-call/₹5.00 sub-budget carved from the existing remaining ledger allowance, and documenting the model/cost/stop-condition/preflight requirements. Execution explicitly not cleared pending a fresh preflight. |

---

## Preservation Verification

- **Frozen dataset checksum:** recomputed `e7578407dbb86005c79db5da542848c9bdf6fbd4585e12a72c82e54ec067abeb` — matches `held_out_dataset_v1.FROZEN.sha256` exactly.
- **Ledger state:** read directly — `{"call_count": 42, "cumulative_cost_inr": 3.3805259999999997}` — unchanged. This record makes no reservation and no call.
- **CMS-PO-017 (including §13/§16/§17), CMS-PO-018 (including §12a), the Third-Party AI Data Privacy decision record, the Remaining Decisions Closure Plan, the Traceability Matrix, the Stage 2 Readiness Assessment, and `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md`** were read only; none was modified.
- **The `vc-01`-`vc-06` dataset file** (`phase2b3a_task1_ws3_verifier_challenge_dataset.json`) was read only; not modified.
- **`git status --short`:** unchanged from before this task except for this new file and its two companions (the retrieval-technology decision edit, and `CMS_PO_018_STAGE2_IMPLEMENTATION_AUTHORIZATION.md`).
- **Zero API/network calls** were made.
- **No commits or pushes** were made.

This document authorizes the C07 experiment in principle only. No inference call occurred. Execution remains gated on the §5 preflight.

# CMS-PO-018 Stage 3, WS-2 — Third-Party AI Privacy Decision Review Package

**Document type:** Decision review package, prepared for Product Owner review (not itself a decision — presents options, does not select one).
**Subject record:** `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`, re-read in full this run.
**Current status (verified directly):** DRAFT — PENDING PRODUCT OWNER REVIEW. Selected option in the draft: **B — Restricted External Processing**. Implementation authorization, additional inference authorization, and learner-data processing authorization are all explicitly "Not granted" (§10 of the subject record).

This package does not propose expanding external-data permissions beyond what the draft already proposes. It exists to give the Product Owner what's needed to formally close the DRAFT status — either by approving Option B as drafted, approving it with amendments, or selecting a different option.

---

## 1. What the current draft (Option B) already says

### 1.1 Permitted (§2 of the subject record)
1. Synthetic questions and fictional documents.
2. Synthetic evaluation datasets.
3. Explicitly approved non-personal content.
4. Controlled technical validation using approved test material.

### 1.2 Prohibited, verbatim (§3)
> ACOS must not send the following to external AI providers:
> - Real learner questions or learner-specific conversation history.
> - Personal information or sensitive information.
> - Real learner records.
> - Retrieved document excerpts that have not been explicitly approved for external processing.
> - Confidential or proprietary material without an approved processing basis.
> - Authentication tokens, credentials, secrets or internal security information.
>
> The restriction applies to both prompts and retrieved context supplied to the provider.

### 1.3 Mandatory data-minimization principles (§6)
Send only the minimum required; exclude user identifiers wherever possible; prevent credentials/secrets entering prompts; restrict retrieved content to the approved document allow-list; avoid unnecessary conversation history; minimize provider- and ACOS-side logging; maintain audit metadata without unnecessarily storing document contents or personal information. **"Automated redaction must not be treated as a guarantee that personal information has been removed"** (§6, explicit).

### 1.4 Provider-assessment requirements before any expansion (§5)
API input/output training-use policy; default retention/deletion; abuse-monitoring retention; Zero Data Retention (ZDR) availability and contractual terms; data processing agreement availability; subprocessors; data residency; security/breach-notification commitments; account-tier/contractual distinctions.

Current research observations in the draft (explicitly labeled "research observations, not contractual approval or a determination of legal compliance"):

| Provider | Research finding | Outstanding verification |
|---|---|---|
| Google Gemini API | Paid-tier data reportedly not used for model training | Exact retention/residency terms |
| Anthropic API | 30-day default retention; documented ZDR option exists | Subprocessors, residency, contractual applicability |
| OpenAI API | **Research source inaccessible** | Complete provider assessment |

---

## 2. Unresolved privacy questions this package surfaces for explicit PO decision

These are gaps in the draft itself, not new restrictions being proposed:

1. **OpenAI's assessment is blocked entirely** ("research source inaccessible") — if OpenAI is to remain a candidate for WS-3, this needs a different research path before WS-3 can meaningfully compare it; if it's acceptable to proceed to WS-3 with only Gemini/Anthropic assessed, that should be stated explicitly rather than left implicit.
2. **ZDR is documented as available for Anthropic but not confirmed as a hard requirement.** The draft does not say whether ZDR (or an equivalent no-retention/no-training commitment) is a *precondition* for selecting a provider in WS-3, or merely a preference. This materially changes WS-3's evaluation criteria.
3. **Data residency** is listed as a required assessment area (§5) but the draft states no regional requirement (e.g., India-only processing) one way or the other. If ACOS has a data-residency obligation (contractual, regulatory, or product-promise), it should be stated now, since it would eliminate or qualify candidate providers before WS-3 benchmarking effort is spent on them.
4. **"Explicitly approved non-personal content" (§2 item 3) and "retrieved document excerpts that have ... been explicitly approved for external processing" (§3) both depend on an approval mechanism that doesn't yet exist** — nothing in the draft or elsewhere in this governance chain defines who grants that per-document approval, or how. Left unresolved, every future retrieval-augmented evaluation that wants to use real (non-synthetic) Plus lesson content will stall on an undefined approval step.
5. **Incident-response and immediate-disablement capability** (listed in the overall programme's WS-2 investigation requirements) is not addressed anywhere in the current draft. If external inference is ever authorized later, the draft as written contains no commitment that external processing can be disabled immediately on discovery of a problem — this is a gap worth closing now rather than discovering it during an incident.
6. **Auditability and contractual requirements** (subprocessor flow-down, DPA terms) are listed as required verification (§5) but have no owner or deadline — purely a documentation gap, not a disagreement with the policy itself.

None of these six items requires reopening Option B's substance (the prohibited-data list, the data-minimization principles). They are gaps in what evidence/process needs to exist *before* Option B can be expanded or before WS-3 can proceed efficiently.

---

## 3. Risk analysis

| Risk | If left unresolved | Severity |
|---|---|---|
| Proceeding to WS-3 without closing OpenAI's assessment | WS-3's provider comparison is incomplete by construction; a later "why wasn't OpenAI evaluated" question has no good answer | Low-medium (process risk, not data risk) |
| Treating "non-personal content" approval as self-evident | A well-intentioned engineer could reasonably believe a lesson excerpt is "non-personal" and send it externally without any actual approval step occurring, since none is defined | **Medium-high** — this is the one gap that could lead to an actual Option-B violation, not just a process delay |
| No defined immediate-disablement commitment | If a privacy incident occurs after a future provider is authorized, there's no pre-agreed "kill switch" expectation to point to | Medium (relevant only once/if external inference is ever authorized — not a current-state risk) |
| Residency unresolved | WS-3 benchmarking effort could be spent on a provider later disqualified on residency grounds | Low (wasted effort, not a privacy breach) |

---

## 4. Recommended policy wording (additive only — does not alter the prohibited-data list or data-minimization principles)

Recommend the Product Owner consider adding, when formally approving Option B:

- A named approval mechanism for §2 item 3 ("explicitly approved non-personal content") and the §3 excerpt-approval carve-out — e.g., "non-personal/approved status for any document or content class requires a dated, written Product Owner sign-off naming the specific content, not a general engineering judgment call."
- An explicit statement on whether ZDR (or equivalent) is a *hard requirement* for WS-3 provider selection, or merely preferred.
- An explicit statement on data residency requirements, if any exist.
- A one-line incident-response commitment: "External AI processing must be disableable within [N] without a deployment, via [mechanism]" — even if the mechanism is "an environment variable / feature flag," naming it now avoids inventing it under incident pressure later.

These are suggestions for the Product Owner's wording, not decisions made on the Product Owner's behalf.

---

## 5. Provider eligibility criteria (for use once WS-2 formally closes and WS-3 begins)

Carried forward unchanged from the draft's §5, plus this programme's own evaluation criteria (answer quality, citation reliability, instruction-following, prompt-injection resistance, reliability, cost, rate limits, integration complexity, observability, portability) — not restated in full here to avoid duplicating WS-3's own forthcoming deliverable. The one addition this package proposes: **eligibility is gated on provider-assessment completeness** (§1.4 table above fully populated, including OpenAI) before any provider can be selected, not merely compared.

---

## 6. Evidence required before approval

- A completed (not "research source inaccessible") assessment for every candidate provider against the §5 checklist.
- A named approval mechanism for non-personal/approved content (§2 above).
- An explicit residency and ZDR-requirement position.
- Nothing else — the underlying prohibited-data list and data-minimization principles in the current draft are sound as written and are not blocked by any finding in this package.

---

## 7. Explicit options presented to the Product Owner

1. **Approve Option B exactly as drafted**, leaving the six gaps in §2 above as follow-up items to close before WS-3 benchmarking begins (not before WS-2 formally closes).
2. **Approve Option B with the additive wording in §4** incorporated directly into the formal decision record, closing the approval-mechanism and incident-response gaps at the same time as the status change from DRAFT to APPROVED.
3. **Select a different option** (the draft references two other privacy-processing options considered in an external scratchpad document not in this repository — if the Product Owner wants those re-presented in full, they were not available to re-derive in this run since that scratchpad is outside this repository, and the Product Owner's own prior comparison would need to be the source).
4. **Request further research** before deciding (e.g., resolve OpenAI's blocked assessment first).

This package recommends no option. **Stopping here for formal Product Owner approval**, per the governing programme prompt's explicit instruction for WS-2.

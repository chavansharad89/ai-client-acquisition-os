# CMS-PO-017 — Product Owner Decision Record
## Third-Party AI Data Privacy and Processing Policy

**Decision status:** DRAFT — PENDING PRODUCT OWNER REVIEW
**Decision:** Option B — Restricted External Processing
**Project:** ACOS AI Tutoring MVP
**Related governance:** `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md` (the approved MVP-architecture decision this record does not alter)
**Decision authority:** Product Owner

**Research basis:** this decision follows the three options, provider-comparison research, and data-flow analysis prepared in `phase2b3a_third_party_ai_privacy_po_decision_preparation.md` (isolated research scratchpad, outside this repository — that document's own "Option A/B/C" labels are privacy-processing options and are distinct from the already-approved MVP-architecture "Option A" in `CMS_PO_017_PHASE1_CONSOLIDATED_FINDINGS_AND_MVP_SCOPE_DECISION_PREPARATION.md` §11; this record carries that same disambiguation forward).

---

### 1. Decision

The Product Owner selects **Option B — Restricted External Processing**.

ACOS may use an external AI provider only with synthetic data or explicitly approved non-personal content, subject to applicable provider terms and existing technical safeguards.

Learner-specific questions, personal information and retrieved content that may contain personal or confidential information must not be sent to an external AI provider until separately assessed and explicitly authorized.

This is an interim processing policy for the AI Tutoring MVP.

### 2. Permitted processing

The following processing may be considered:

1. Synthetic questions and fictional documents.
2. Synthetic evaluation datasets.
3. Explicitly approved non-personal content.
4. Controlled technical validation using approved test material.

All external inference remains subject to separate API-execution authorization, budget limits, provider configuration and applicable security controls.

### 3. Prohibited processing

Until further Product Owner authorization, ACOS must not send the following to external AI providers:

- Real learner questions or learner-specific conversation history.
- Personal information or sensitive information.
- Real learner records.
- Retrieved document excerpts that have not been explicitly approved for external processing.
- Confidential or proprietary material without an approved processing basis.
- Authentication tokens, credentials, secrets or internal security information.

The restriction applies to both prompts and retrieved context supplied to the provider.

### 4. Learner access and product behavior

Under this decision:

- Ordinary Plus learning functionality must remain available independently of external AI processing.
- AI tutoring using real learner questions and retrieved course content must remain disabled until the necessary privacy authorization is obtained.
- No learner-facing AI tutoring pilot is authorized by this decision.
- The product must not imply that learner data is processed by an external provider when that processing has not been approved.

### 5. Provider requirements

Before any future expansion to learner-specific processing, the Product Owner must receive a verified provider assessment covering:

- API input and output training-use policies.
- Default retention and deletion provisions.
- Abuse-monitoring retention.
- Zero Data Retention availability and contractual conditions.
- Data processing agreement availability.
- Subprocessors.
- Data residency and international processing.
- Security and breach notification commitments.
- Applicable account-tier and contractual distinctions.

Current research observations:

| Provider | Research finding | Outstanding verification |
|---|---|---|
| Google Gemini API | Paid-tier data is reported not to be used for model training | Exact retention and residency terms |
| Anthropic API | 30-day default retention and a documented Zero Data Retention agreement option | Subprocessors, residency and contractual applicability |
| OpenAI API | Research source inaccessible | Complete provider assessment |

These findings are research observations, not contractual approval or a determination of legal compliance.

### 6. Mandatory data-minimization requirements

Any permitted external processing must follow these principles:

1. Send only the minimum information required.
2. Exclude user identifiers wherever possible.
3. Prevent credentials and secrets from entering prompts.
4. Restrict retrieved content to the approved document allow-list.
5. Avoid unnecessary conversation history.
6. Minimize provider-side and ACOS-side logging.
7. Maintain appropriate audit metadata without unnecessarily storing document contents or personal information.

Automated redaction must not be treated as a guarantee that personal information has been removed.

### 7. Relationship with existing decisions

This decision:

- Does not replace or reverse the approved CMS-PO-017 MVP architecture decision.
- Does not change the selected Option D selective-reuse architecture.
- Does not authorize DeepTutor frontend or authentication reuse.
- Does not change the Stage 1 or Stage 1.1 prototype results.
- Does not authorize ACOS production integration.
- Does not resolve the remaining CMS-PO-017 §13 decisions except the third-party data-processing policy addressed here.

### 8. Authorization boundaries

This decision does not authorize:

- Additional Gemini, Anthropic, OpenAI or other LLM inference calls.
- Any additional API spending.
- Real learner-data processing.
- Real Plus PDF transmission to an external provider.
- ACOS production integration.
- Database migrations or dependency changes.
- Production deployment.
- Internal testing involving real learner data.
- Learner pilot or general availability.

Each activity requires its own applicable authorization and release approval.

### 9. Conditions for reconsidering the policy

Option B may be reconsidered after:

1. Provider contractual and privacy terms are verified.
2. Data-flow and data-minimization controls are documented.
3. Personal-information handling and redaction limitations are assessed.
4. Learner disclosure and consent requirements are reviewed.
5. Applicable legal and compliance obligations are assessed.
6. A revised proposal is submitted for explicit Product Owner approval.

### 10. Decision record status

**Selected option:** B — Restricted External Processing.

**Status:** DRAFT — PENDING FORMAL REVIEW.

The Product Owner's selection is recorded in this draft. It becomes a formal governance decision only after review and approval through the project's established decision-record process.

**Implementation authorization:** Not granted.

**Additional inference authorization:** Not granted.

**Learner-data processing authorization:** Not granted.

---

## 11. Amendment (2026-11-24) — Approved Privacy Decision for Architecture Option D Gemini Tutoring Payload

**Amendment status:** **APPROVED BY PRODUCT OWNER (2026-11-24).** This amendment is additive; §§1–10 above are preserved exactly as originally drafted and remain the governing text for everything they already decided. Option B — Restricted External Processing — remains DRAFT, unchanged, for every data flow other than the one this amendment specifically addresses, which is now approved as described in §11.5.
**Amendment scope:** The Gemini request payload defined in `CMS_PO_019_STAGE3_GENERAL_KNOWLEDGE_TOPIC_SCOPED_TUTORING_PO_DECISION.md` §6, made the active Stage 3 direction by `CMS_PO_020_STAGE3_ARCHITECTURE_OPTION_D_ACTIVE_DIRECTION_PO_DECISION.md`. This amendment was the "revised proposal" contemplated by §9 item 6 above, and is now approved, subject to the still-outstanding conditions in §11.6.
**Decision owner:** Product Owner. **Approved 2026-11-24 — see §11.5.**

### 11.1 Intended Product Owner Direction (Verbatim — As Given for This Amendment)

> Permitted Gemini request payload:
>
> 1. Learner's actual question.
> 2. Selected course name.
> 3. Selected topic name.
>
> Prohibited payload:
>
> * Lesson content.
> * Lesson excerpts or quotations.
> * Retrieved PostgreSQL chunks.
> * Lesson documents.
> * Previous conversation history.
> * Other learners' questions or data.
> * Unnecessary account identifiers or personal information.
> * Internal application metadata not required for generation.
>
> Do not expand this payload without a separate Product Owner decision.

This exactly matches the Gemini input boundary already defined in `CMS_PO_019_STAGE3_GENERAL_KNOWLEDGE_TOPIC_SCOPED_TUTORING_PO_DECISION.md` §6 — verified identical: three permitted fields, no additions.

### 11.2 What This Amendment Changes, Precisely

Original §3 above ("Prohibited processing") states: *"Learner-specific questions, personal information and retrieved content that may contain personal or confidential information must not be sent to an external AI provider until separately assessed and explicitly authorized."* This amendment proposes a narrow, explicit carve-out: the learner's own current question (not conversation history, which remains prohibited) may be sent, together with the course name and topic name only, once this amendment is formally approved and its conditions (§11.6) are satisfied. **Until approved, the original §3 prohibition remains in full force exactly as written — this amendment does not self-execute and does not currently authorize sending any real learner question to Gemini or any other provider.**

### 11.3 Verified Provider Data-Handling Facts (Google Gemini API)

Research conducted 2026-11-24, reading live official pages directly (not search-engine snippets or archived versions); exact URLs and quotes below. This record does not assume Google AI Pro subscription terms govern the Gemini Developer API, and does not assume a ₹0 spend cap or a "Tier 1" display automatically establishes Paid-Services privacy eligibility — both are treated as separate facts requiring independent verification (see uncertainty 1 below).

**Primary source:** `https://ai.google.dev/gemini-api/terms` (redirects to `https://aistudio.google.com/docs/terms`, HTTP 200, read 2026-11-24). Effective date shown on the live page: **March 23, 2026.**

| Question | Finding |
|---|---|
| Paid vs. Unpaid Services definition | "When a Service is being offered for a fee, it is considered to be a paid Service." Gemini API access is Paid **"only when accessing the API through a Cloud Project associated with an active billing account."** Unpaid Services include "unpaid quota in Gemini API." |
| Training use — Paid | "Google doesn't use your prompts" (including system instructions, cached content, and files) "or responses to improve our products." Processing follows the **"Data Processing Addendum for Products Where Google is a Data Processor"** (linked to `https://business.safety.google/processorterms/` — that DPA's own text was not independently fetched/verified in this task; see uncertainty 2). |
| Training use — Unpaid | Google uses submitted content and responses "to provide, improve, and develop Google products and services and machine learning technologies." Human review is disclosed: "human reviewers may read, annotate, and process your API input and output," with data disconnected from the Google Account/API key/Cloud project before review. |
| Abuse/policy-violation monitoring retention | **No exact day-count is stated for either tier on the terms page.** Paid: "Google logs prompts and responses for a limited period of time" (undefined). Unpaid: not stated. (Grounding data from Google Search/Maps tools is separately stored for 30 days — not applicable, since Architecture Option D uses no grounding/search tools.) |
| EEA / Switzerland / UK | "You may use only Paid Services when making API Clients available to users" there, and the Paid-tier data-use terms apply to **all** services in those regions, "including Google AI Studio and unpaid quota in the Gemini API." (Applicability to ACOS depends on whether ACOS serves learners physically in those regions — not assessed in this task.) |
| Data residency / regional processing | **No commitment exists for the Gemini Developer API.** Paid-tier terms state data "may be stored transiently or cached in any country in which Google or its agents maintain facilities." A dedicated residency page (`https://aistudio.google.com/docs/data-residency`) returned HTTP 404. The Available Regions page (`https://aistudio.google.com/docs/available-regions`) only restricts *access* by country, with no processing-location guarantee. |
| DPA applicability | The terms page names only the **"Data Processing Addendum for Products Where Google is a Data Processor"** for the Developer API, and states these terms **"do not govern your direct use of any Google Cloud Platform service."** The standard Google **Cloud** DPA used for Vertex AI/GCP products is not stated to apply to the Gemini Developer API. |
| Deletion | The terms page states nothing about a deletion-request procedure. A separate logging page (`https://aistudio.google.com/docs/logs-policy`, read 2026-11-24) states project-level logs are **"retained for a default maximum period of 55 days,"** adjustable to 7/14/28/55 days, by automatic expiry only (no manual per-item deletion request described). That page explicitly states these logs are **separate from logs held solely for abuse-monitoring purposes**, for which **no retention figure or deletion path was found anywhere in this research.** |
| Model/tier coverage | The live terms page applies generally to "the Gemini API" with no model-specific carve-outs found; `gemini-3.5-flash-lite` (the model verified elsewhere in this engagement) is not named specifically, but nothing found suggests a different policy per model — only per Paid/Unpaid tier. |

**Unresolved uncertainties (explicitly not assumed away, per this task's own instruction):**

1. **Whether ACOS's actual Gemini API project qualifies as "Paid" under Google's own definition above has not been independently confirmed in this task.** The project displays "Tier 1" in AI Studio with a ₹0 monthly spend cap (verified in an earlier, separate task in this engagement); per the terms above, Paid status depends on whether a Cloud Project has **an active billing account linked**, not on the spend cap value. A ₹0 cap does not itself establish or rule out Paid status. This must be independently confirmed by inspecting the actual Google Cloud Console billing-account linkage before relying on the Paid-tier no-training-use terms.
2. The **"Data Processing Addendum for Products Where Google is a Data Processor"** was identified by name and URL but its own contractual text was not fetched or read in this task — its specific protections, subprocessor list, and execution mechanism remain unverified.
3. The **exact abuse-monitoring retention period** (for either tier) is not stated anywhere found in this research — "a limited period of time" is the only language Google's own terms page uses.
4. Whether ACOS serves, or might serve, learners physically located in the EEA/Switzerland/UK was not assessed in this task.
5. No assessment was made of whether India (ACOS's apparent primary market, given the ₹-denominated budget decisions) has any additional data-localization or cross-border-transfer legal requirement applicable to sending learner questions to a US-headquartered provider's globally-distributed infrastructure — a legal question outside this task's scope, listed as follow-up in §11.7.

### 11.4 Privacy Safeguards Evaluated (Proposed Controls, Not Yet Implemented or Approved)

Per this task's own instruction, a prompt instruction alone (e.g., telling the model "do not process sensitive information") is **not treated as sufficient protection** against sensitive-data transmission anywhere below.

| Control area | Proposed control | Status |
|---|---|---|
| Learner disclosure & transparency | Learner-facing UI must disclose, before or at the point a question is submitted, that the question text is sent to an external AI provider (Google Gemini) and that responses are AI-generated from general knowledge (already required by `CMS-PO-019` §8). | Proposed; not implemented; exact copy not specified here. |
| Data minimization | Only the three payload fields (§11.1) leave ACOS — no conversation history, no other learner's data, no account identifiers, no internal metadata. | Proposed; enforcement mechanism (a request-shaping layer that cannot be bypassed) is engineering work, not designed here. |
| Sensitive personal information (SPI) in the question itself | **Unresolved, flagged as a real gap, not assumed solved.** A learner's free-text question may itself contain SPI the learner chose to type. No detection, warning, or blocking mechanism is proposed or assumed to exist. A prompt instruction to the model to ignore such content is explicitly **not** treated as a sufficient control. Listed as a condition precedent in §11.6. |
| Prompt/response logging restrictions (ACOS-side) | ACOS-side logs should not persist raw question text beyond what the existing 30-day answer-content retention policy (`CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`) already governs; no new, longer-lived ACOS log of raw questions is proposed. | Proposed; must be reconciled with the existing retention decision, not a new decision. |
| Retention & deletion (ACOS-side) | Unchanged — the existing 30-day answer-content retention and permanent (de-identified) idempotency-record retention stand as-is; no new ACOS-side retention category is proposed. | No change proposed. |
| Provider-side retention & processing | Governed entirely by Google's own terms (§11.3) — ACOS has no contractual deletion mechanism beyond the 7/14/28/55-day project-log window, and no visibility into or control over the undefined-length abuse-monitoring copy. | Residual, provider-controlled risk; explicitly disclosed, not minimized by assumption. |
| Access controls & operational security | The existing API key must continue to be handled per this engagement's existing secrets-handling practice (never logged, never committed, never exposed client-side). | No change proposed beyond current practice. |
| Incident handling | Not currently defined anywhere in this engagement's records for a provider-side data exposure or breach scenario. | **Gap — unresolved, §11.7.** |
| Failure behavior when privacy controls cannot be enforced | Proposed principle (consistent with the fail-closed pattern already established in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §6): if a future implementation cannot confirm that only the three permitted fields are being sent, the request must fail closed, never proceed with a possibly-expanded payload. | Proposed principle; not yet an implemented control. |
| Consent / legal basis | Not assessed in this task — a legal question outside its scope. | **Unresolved, §11.7.** |

### 11.5 Formal Approval Status

**APPROVED BY PRODUCT OWNER, 2026-11-24.** The exact decision that required, and has now received, the Product Owner's formal confirmation was:

> **Whether to amend §3 of this record ("Prohibited processing") to permit transmission of the learner's own current question — together only with the selected course name and topic name — to the Gemini API, under Architecture Option D, subject to every condition in §11.6 below.**

**Approved.** §3's original prohibition is accordingly narrowed by this specific, explicit carve-out: the learner's own current question, together only with the selected course name and selected topic name — exactly the three-field boundary defined in `CMS_PO_019_STAGE3_GENERAL_KNOWLEDGE_TOPIC_SCOPED_TUTORING_PO_DECISION.md` §6 — may be transmitted to the Gemini API under Architecture Option D. Every other element of §3's prohibition (conversation history, other learners' data, retrieved lesson content/excerpts/chunks/documents, unnecessary identifiers, internal metadata) remains in full force, unchanged, with no exception.

**This approval is of the data-flow boundary and privacy posture only.** It does not, by itself, satisfy the conditions in §11.6 — those remain outstanding and still gate actual external inference with real learner data. See §11.6 and the "Important" clarifications in §11.8.

### 11.6 Conditions That Must Be Satisfied Before External Inference (With Real Learner Data)

1. Explicit Product Owner approval of the exact question in §11.5.
2. Independent confirmation (not inferred from the "Tier 1" display alone) that ACOS's Gemini API project is linked to an active Cloud Billing account, establishing Paid-Services status under Google's own terms (§11.3, uncertainty 1). **Satisfied, 2026-11-30:** confirmed via Google Cloud Console evidence supplied by the Product Owner, through screenshots and a project export, presented and reviewed by the Product Owner on 2026-11-30 — this engagement did not independently fetch this evidence beyond what was presented. The evidence shows: the correct shared project is `gen-lang-client-0113422198`; a project export (`Projects.csv`) shows this project associated with `My Billing Account`; a Google Cloud Billing account-management screenshot shows that billing account with status `Active` and type `Direct`; a Google Cloud Billing Overview screenshot shows a `Paid account` indication for the project; and a November billing overview shows Gemini 3.5 Flash Lite usage with an associated cost, consistent with an active, billed project. The CSV establishes the project-to-account association; the Billing account-management screenshot establishes Active status; the Billing Overview screenshot establishes the Paid-account indication — each does separate evidentiary work, none substituting for another. Consistent with this condition's own parenthetical, the AI Studio `Tier 1` display is noted but **not treated as proof of Paid status on its own.**
3. A design decision — not made in this task — for detecting or otherwise handling sensitive personal information a learner might type into a free-text question, since a prompt instruction alone is not treated as sufficient (§11.4). **Resolved per Product Owner direction (PO-01, 2026-11-30): learner questions are processed unchanged after the informational warning already approved under `CMS-PO-021` §5 (OQ-2 Option C: displayed before the first question, no checkbox/acknowledgement, no blocking action, remains accessible, informational-only, not legal consent) and `CMS-PO-022` §3a (V1 approved product direction: no deterministic or AI/semantic sensitive-input screening). No new SPI-detection mechanism is built. This closes this condition's design-decision requirement; it does not itself make `CMS-PO-022`'s privacy-policy amendment effective, which remains tracked separately under that document's own §5/§6 approval process.**
4. A defined incident-handling procedure for a provider-side data exposure (§11.4 — currently a gap).
5. Independent confirmation that the implementation enforces the exact three-field payload with no possibility of silent expansion — not merely asserted by the implementer. **Satisfied, 2026-11-30:** an independent security review by `octo:droids:octo-security-auditor` (conducted within this engagement's session record; not a separately filed document) verified, against the current implementation in `packages/core-tutoring/src/geminiGeneralKnowledgeGenerator.ts` and its test suite: (a) the three approved fields (`question`, `courseName`, `topicName`) are each read from the caller's input exactly once; (b) the same validated local values — not a re-read of the original input — are used to construct the outbound request; (c) getter- and Proxy-based time-of-check/time-of-use bypass attempts cannot substitute a different value after validation; (d) non-string values for any of the three fields are rejected before any network call is attempted; (e) additional properties and injected canary values cannot enter the serialized payload; and (f) the complete serialized request body is covered by an exact, full-body assertion. The adapter remains unwired into any application route or service. **This closure applies only to the adapter as it exists in the current, uncommitted working tree; any future wiring of this adapter into an application route or service requires its own separate, independent security review before this condition can be considered to extend to that wired state.**
6. Preservation, unchanged, of the existing usage limit (20 accepted questions/user/day), the aggregate monthly spend ceiling (₹500), and the existing retention/idempotency decisions — this amendment does not weaken any of them, and no future implementation may either.

*(Renumbered 2026-11-30 per `AMEND-01`: the former item 5 — "A legal/compliance assessment of the consent/legal-basis question and any applicable data-localization requirement" — is removed as a mandatory internal condition; see §11.9. The former items 6 and 7 are accordingly renumbered 5 and 6 above. Item 3's resolution above is `AMEND-02`. Both amendments were approved by the Product Owner in this conversation on 2026-11-30 — see §12 v1.3.)*

### 11.7 Explicit Non-Authorizations and Follow-Up Decisions

This amendment does **not**:

- Authorize any real learner question to be sent to Gemini (or any provider) today.
- Authorize implementation of any kind.
- Authorize learner-facing exposure, a pilot, or production release.
- Expand the permitted payload beyond the three fields in §11.1 — any expansion requires its own separate Product Owner decision.
- Change, weaken, or reinterpret `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` (₹500/month ceiling, 20 questions/user/day) or `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md` (30-day answer retention, permanent de-identified idempotency protection) — both remain fully in force, unmodified.
- Modify `CMS_PO_019_STAGE3_GENERAL_KNOWLEDGE_TOPIC_SCOPED_TUTORING_PO_DECISION.md` or `CMS_PO_020_STAGE3_ARCHITECTURE_OPTION_D_ACTIVE_DIRECTION_PO_DECISION.md` — neither file is touched; this amendment is consistent with both, proposing exactly the privacy authorization that CMS-PO-019 §11 and CMS-PO-020 §10 already identified as the outstanding blocker.

**Follow-up decisions identified, not performed here:**

1. Confirmation of actual Cloud Billing linkage for the ACOS Gemini project (§11.6 item 2).
2. A sensitive-personal-information handling design decision (§11.6 item 3) — resolved 2026-11-30 by the Product Owner direction recorded directly in §11.6 item 3 above; left listed here, unedited, as the historical record of what this follow-up item originally identified.
3. An incident-handling procedure decision for provider-side data exposure (§11.6 item 4).
4. A legal/compliance review of consent/legal-basis and data-localization questions (formerly §11.6 item 5, removed 2026-11-30 as a mandatory internal condition — see §11.9; this does not mean the underlying legal/compliance question has been answered, only that it is no longer a numbered §11.6 condition).
5. Independent technical verification of payload-construction correctness once (and if) implementation is authorized (§11.6 item 5, renumbered from item 6 on 2026-11-30).

### 11.8 Implementation and Learner-Facing Release Authorization

**The 2026-11-24 Product Owner approval recorded in §11.5 is an approval of the privacy data-flow boundary and posture only. It does not change any of the following:**

**Implementation authorization:** Not granted.
**External inference authorization (with real learner data):** Not granted. Real learner inference remains blocked until every condition in §11.6 is satisfied.
**Learner-facing release authorization:** Not granted.

Any future authorization of implementation, external inference, or learner-facing release requires its own separate, explicit Product Owner decision, referencing this amendment (`CMS-PO-017` §11) and confirming that every condition in §11.6 has been satisfied. **This requirement is unchanged by §11.9 below — removing one §11.6 condition does not relax this bar for the six that remain, and §11.9 does not itself grant any implementation, inference, or release authorization.**

### 11.9 Removal of the Mandatory Internal Legal/Compliance Review Condition (AMEND-01)

Per Product Owner direction (`PO-04`, 2026-11-30), the mandatory internal Legal/Compliance review condition formerly listed as §11.6 item 5 is removed as an ACOS-internal process gate. This removal does not waive, satisfy, or substitute for any statutory, regulatory, or contractual legal obligation ACOS may actually have regarding consent, data processing, or data localization for learner data sent to a third-party AI provider — those obligations, if any, continue to apply in full force regardless of this internal gate's removal, and this record expresses no view on what they are. Any future external legal or regulatory inquiry into this question is unaffected by this amendment.

**This section does not amend, waive, or substitute for any part of `CMS_PO_022_SENSITIVE_INPUT_SCREENING_REMOVAL_PRIVACY_PROPOSAL_PO_DECISION.md`.** That document's own §6 lists seven separate Legal/Compliance items gating its own privacy-policy amendment; all seven remain outstanding on their own approval track, entirely unaffected by this section, which concerns only the internal condition formerly at §11.6 item 5.

Approved by: Product Owner, in the `AI_TUTOR_CONSOLIDATED_GOVERNANCE_AMENDMENT_PACKAGE.md` review, 2026-11-30 (recorded there as `AMEND-01`).

---

## 12. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | (original) | Original Option B — Restricted External Processing — selected, DRAFT — PENDING FORMAL REVIEW. §§1–10 above. |
| v1.1 | 2026-11-24 | Added §11: a proposed amendment addressing Architecture Option D's three-field Gemini payload (learner question + course name + topic name), with verified Google Gemini API data-handling research, proposed privacy safeguards, and explicit conditions. **Status at time of this version: PROPOSED — PENDING PRODUCT OWNER APPROVAL.** §§1–10 preserved unchanged. |
| v1.2 | 2026-11-24 | **§11 APPROVED BY PRODUCT OWNER.** §11.5 updated to record formal approval of the three-field Gemini payload boundary (learner question + course name + topic name) as a narrow, explicit carve-out from §3's prohibition, under Architecture Option D. All other §3 prohibitions (conversation history, other learners' data, lesson content/excerpts/chunks/documents, unnecessary identifiers, internal metadata), all §11.4 privacy safeguards, and all §11.6 conditions precedent are preserved unchanged. §11.8 confirms this approval does not itself authorize implementation, real-learner-data inference, or learner-facing exposure/release — those remain gated by §11.6's outstanding conditions. §§1–10 and §§11.1–11.4, 11.6–11.7 unchanged from v1.1. |
| v1.3 | 2026-11-30 | **AMEND-01 and AMEND-02 approved by the Product Owner** (recorded in `AI_TUTOR_CONSOLIDATED_GOVERNANCE_AMENDMENT_PACKAGE.md`) and applied here. **AMEND-02:** §11.6 item 3 (SPI handling) resolved by appending the Product Owner's Option A direction (PO-01) — reliance on the existing CMS-PO-021 §5 / CMS-PO-022 §3a warning-only approach, no new SPI-detection mechanism built; does not make CMS-PO-022's own privacy-policy amendment effective. **AMEND-01:** former §11.6 item 5 (mandatory internal Legal/Compliance review) removed; §11.6 renumbered from seven items to six (former items 6/7 become 5/6; item 3's position and item 4's position are unchanged, since both precede the removed item 5); new §11.9 added, recording the removal and its explicit non-waiver of any actual legal/regulatory obligation and of CMS-PO-022 §6's own seven separate Legal/Compliance items. §11.7's follow-up list (items 4 and 5) updated only to correct the resulting item-number cross-references — its substantive content is otherwise unchanged. **Explicitly unaffected by this revision:** §11.8's implementation/inference/learner-facing-release authorization bar (still "Not granted" for all three, still requiring a separate, explicit Product Owner decision confirming every remaining §11.6 condition); §11.6 items 1, 2, 4, 5, 6 (post-renumbering) remain exactly as open/satisfied as before; CMS-PO-019, CMS-PO-020, CMS-PO-021, CMS-PO-022, and CMS-PO-023 are not modified. This revision does not authorize implementation, external inference, or learner-facing release for AI Tutor. |
| v1.4 | 2026-11-30 | **§11.6 item 5 marked SATISFIED**, following independent security verification by `octo:droids:octo-security-auditor` (conducted within this engagement's session record, not a separately filed document) against the current, TOCTOU-remediated implementation in `packages/core-tutoring/src/geminiGeneralKnowledgeGenerator.ts`/`.test.ts`. The review confirmed: the three approved fields (`question`, `courseName`, `topicName`) are each read exactly once; the same validated local values — not a re-read of the original input — are used to construct the request; getter- and Proxy-based time-of-check/time-of-use bypass attempts are prevented; non-string inputs are rejected before any network call is attempted; additional properties and injected canary values cannot enter the serialized payload; the complete serialized body is covered by an exact, full-body assertion; and the adapter remains unwired into any application route or service. **This closure is explicitly qualified: it applies only to the adapter as it exists in the current, uncommitted working tree. Any future wiring of this adapter into an application route or service requires its own separate, independent security review before §11.6 item 5 can be considered to extend to that wired state.** **Items 1–4 and 6 are unchanged by this revision** — none is inferred to have improved because item 5 closed. **§11.8's implementation, external-inference, and learner-facing-release authorization bar is unchanged** — all three remain "Not granted," and still require their own separate, explicit Product Owner decision confirming every §11.6 condition. **No implementation, external inference, or learner-facing release authorization is granted by this revision.** |
| v1.5 | 2026-11-30 | **§11.6 item 2 marked SATISFIED**, following Product Owner review of Google Cloud Console and project-export evidence (screenshots and a `Projects.csv` export, presented and reviewed by the Product Owner on 2026-11-30; not independently fetched by this engagement beyond what was presented). The verified project is `gen-lang-client-0113422198`. The evidence shows this project associated with an **Active**, **Direct** Google Cloud Billing account, and the Google Cloud Billing Overview displays a **Paid account** status for it; a November billing overview separately shows Gemini 3.5 Flash Lite usage with an associated cost. **Items 1, 3, 4, 5, and 6 retain their existing statuses** — none is inferred to have changed because item 2 closed. **§11.8's implementation, external-inference, and learner-facing-release authorization bar is unchanged** — all three remain "Not granted." **This update does not authorize Phase 2A implementation, external inference using real learner data, or learner-facing exposure, a pilot, or release — each requires its own separate, explicit Product Owner authorization under §11.8, after every applicable prerequisite is satisfied.** |

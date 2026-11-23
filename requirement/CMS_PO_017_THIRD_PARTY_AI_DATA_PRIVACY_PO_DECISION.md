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

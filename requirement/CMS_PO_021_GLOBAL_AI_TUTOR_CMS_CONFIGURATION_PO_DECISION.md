# CMS-PO-021 — Product Owner Decision Record
## Global AI Tutor CMS Configuration (Scope, Limits, Budget, Cost Controls) and Proposed Privacy Revision

**Decision ID:** CMS-PO-021 (new top-level decision; not a reuse of any existing ID, and not filed as a sub-ID under `CMS-PO-017`, `CMS-PO-018-STAGE3-*`, `CMS-PO-019`, or `CMS-PO-020`).
**Status:** Mixed — see §3 (APPROVED), §4 (PROPOSED / NOT APPROVED), and §5 (APPROVED — Option C, superseding the previously-asserted Option A, see §5's own historical-accuracy note) separately. This record does not carry a single overall status; each decision item below carries its own.
**Scope:** The CMS-configurable operating parameters of the ACOS AI Tutor (token limits, request limits, budget, cost-reservation, and currency-conversion controls) for Architecture Option D (`CMS-PO-019`, active per `CMS-PO-020`), plus a separately tracked, unapproved privacy-revision proposal and two open questions. Does not touch any other initiative.
**Implementation authorization:** This record does **not** authorize Task E implementation, real Gemini provider calls, live learner data processing, learner-facing feature activation, or production deployment or release. See §7.
**Approval date (§3 items only):** 2026-11-24.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no centralized "PO Decision Register" file exists anywhere in `requirement/`. The repository's actual convention, confirmed by direct inspection of `CMS-PO-017` through `CMS-PO-020`, is a per-document "naming/duplication check" paragraph, not a single register file. Performing the equivalent check here: all top-level `CMS-PO-NNN` files in `requirement/` were enumerated directly; the highest in use is `CMS-PO-020`. `CMS-PO-021` is confirmed free and is not reserved anywhere in `requirement/`. This record is filed as a new top-level decision, not a sub-ID, because it establishes platform-wide CMS configuration scope and budget/cost controls — a weight-class matching `CMS-PO-017`'s own "Usage Limits and AI Spend Ceiling" record, not a single task's implementation detail.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch, reinterpret, reopen, or supersede: Privacy Option B (`CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`, including its §11 amendment), Architecture Option B (`CMS-PO-018`), Architecture Option D (`CMS-PO-019`, active per `CMS-PO-020`), Integration Strategy Option D (`CMS-PO-017`), or Retrieval Technology Option C (`CMS-PO-017`) — none is edited by this record. **§3 of this record resolves specific open numeric/behavioral items that `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13 listed as undecided (items 8 and 9) and reframes existing values (`CMS-PO-017-DEC-004`'s ₹500 ceiling) as CMS-configurable, without changing their approved numeric value.** **§3.2's daily-request-limit value does supersede `CMS-PO-017-DEC-003`'s previously approved 20/day figure — see §3.2a and §6 OQ-1 (RESOLVED, 2026-11-24) for exactly what is and is not changed by that supersession, and `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §13 for the corresponding additive cross-reference recorded in that file.**

**v1.1 update banner (2026-11-24):** OQ-1 is resolved by explicit Product Owner decision — see §3.2, §3.2a, §6, and the revision history at §10. OQ-2 remains open and unresolved. The §4 privacy proposal remains PROPOSED / NOT APPROVED, unchanged.

**v1.2 update banner (2026-11-24):** OQ-2 is now resolved by explicit Product Owner decision — Option C, informational warning only, no acknowledgement required — see §5 (rewritten), §6.1, and the revision history at §10. The §4 privacy proposal remains PROPOSED / NOT APPROVED, unchanged. The approved three-field Gemini payload boundary is unchanged. See §5's historical-accuracy note for exactly what this record found, and did not find, in the written governance record regarding a prior "Option A" approval.

**v1.3 update banner (2026-11-27):** `CMS-PO-022` §3a's V1 icon-based presentation (short warning text, icon beside the question input) is now Product-Owner-confirmed as superseding §5.1's wording/display-mechanism specifically for V1 — see §5's new precedence note and the revision history at §10. §5's original text is preserved unchanged, not rewritten. Option C's underlying principle (informational, no acknowledgement, accessible, not legal consent) is unchanged and still governs both records.

**v1.4 update banner (2026-12-01):** New §6a records the Product Owner decision that AI Tutor operational configuration — including, newly, Gemini model selection and request-generation parameters, extending §3's existing scope — is CMS-managed, and reconciles this with independent review finding I-3 (the Option D pipeline currently lacks the existing usage/budget/idempotency protections). §6a explicitly does not mark I-3 resolved, does not change the daily limit (50/day, per §3.2), the monthly ceiling (₹500, per §3.3), or any retention/idempotency policy, and does not alter `CMS-PO-017` §11.8 or waive any outstanding condition. §6a also discloses, as current-implementation findings (not changes made by this revision): `packages/core-tutoring/src/acceptanceTransaction.ts` still hardcodes the pre-§3.2 value of 20/day, not the approved 50/day; `packages/core-tutoring/src/geminiGeneralKnowledgeGenerator.ts` hardcodes a 4,000-token output limit, not the §3.4-approved 300; and no CMS configuration schema, API, or UI exists anywhere in this repository for any operational setting, AI Tutor or otherwise. None of this is changed by this revision — it is reported, not fixed.

**v1.5 update banner (2026-12-01):** Three narrowly scoped documentation clarifications. §7's final paragraph now explicitly recognizes §6a as part of this record's authorized scope, while restating that §6a approves configuration-ownership principles only — not CMS implementation, Option D route integration, real Gemini requests, or learner-facing release. §6a.1 gains explicit fail-closed wording for model selection and generation parameters (never silently fall back to an unapproved model or permissive parameters; the backend remains the enforcement point; this section defines no numerical value or model itself). §6a.4 gains an explicit nine-item request-lifecycle list that any future Option D integration must preserve, with an explicit statement that naming the existing functions does not itself prove those guarantees hold — engineering verification and tests are required at implementation time. No existing approved value (50/day, ₹500/month, 300 output tokens), no retention/idempotency/budget/failure-handling policy, and no part of `CMS-PO-017` §11.6/§11.8 is changed by this revision. I-3 remains explicitly open.

**v1.6 update banner (2026-12-01):** New §6b authorizes Stage 1 — AI Tutor configuration persistence, administrative records only (database migration, append-only table, three admin-only APIs `createAiTutorConfigVersion`/`listAiTutorConfigVersions`/`getAiTutorConfigVersionById`, validation, audit metadata, tests). §6b.6 records Product Owner Decision A: a narrow, explicit exception to `CMS-PO-017` §11.8's implementation restriction, limited exactly to this Stage 1 scope — external-inference and learner-facing-release authorization remain "Not granted" with no exception of any kind. §6b.5 records Decision B: the concurrency acceptance test uses two concurrent submissions of the *identical* approved payload, verifying independent server-generated audit metadata and correct attribution, without requiring distinct creator identity or distinct timestamps between the two resulting records. §6b.2 excludes `effective_at`, activation, scheduling, and current/active-configuration semantics entirely from Stage 1. §6b.4 discloses, rather than resolves, a real database-architecture limitation: this repository has no migration-owner/runtime-role separation, so the proposed append-only triggers protect the application's own code path but not a privileged direct-database actor who disables them first. No existing approved value, no retention/idempotency/budget policy, `CMS-PO-023` §4a, and the Phase 2A internal-wiring carve-out are unaffected. Stage 1 implementation itself is not performed or further authorized by this revision — it records the Product Owner's approved authorization wording only.

---

## 1. Context

Following the Stage 3 Option D configuration and privacy discussions, the Product Owner made a set of decisions about how the AI Tutor's operating parameters (token limits, request limits, budget, and cost controls) should be configured platform-wide through the CMS, and separately selected a direction to pursue revising the existing sensitive-input screening requirement. This record makes both sets of decisions explicit, reviewable, and traceable, and keeps them clearly distinguished by approval status, per the task instruction governing this record.

This record was prepared as a **governance-document task only**. No code, configuration, migration, or test was implemented or changed to produce it. See §8 for repository-safety confirmation.

---

## 2. Governance Records Inspected Before Drafting

Read in full before drafting this record:

- `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` (Privacy Option B, DRAFT §§1–10; §11 amendment, APPROVED 2026-11-24, three-field Gemini payload boundary).
- `CMS_PO_019_STAGE3_GENERAL_KNOWLEDGE_TOPIC_SCOPED_TUTORING_PO_DECISION.md` (Architecture Option D, APPROVED 2026-11-24).
- `CMS_PO_020_STAGE3_ARCHITECTURE_OPTION_D_ACTIVE_DIRECTION_PO_DECISION.md` (Option D made active, APPROVED 2026-11-24).
- `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` (engineering design, v1.1, in particular §5.1a cost-reservation design, §7 sensitive-input design, §13/§13a open-decision register).
- `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` (`CMS-PO-017-DEC-003` per-user daily question limit = 20/day; `CMS-PO-017-DEC-004` monthly spend ceiling = ₹500/month; `Asia/Kolkata` reset timezone — all APPROVED, amended 2026-11-20). **Read specifically because its scope overlaps this record's §3.2 — see the conflict flagged in §3.2 and §6.**
- `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md` and `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` (fail-closed reservation/reconciliation and accounting-month conventions this record's §3.6 is consistent with).

No centralized PO Decision Register file was found; this is reported explicitly per instruction, not assumed to mean no decisions exist — the individual decision files above are the actual register.

---

## 3. APPROVED Decisions — Global AI Tutor CMS Configuration

**Status: APPROVED BY PRODUCT OWNER, 2026-11-24**, except where §3.2 flags a conflict requiring confirmation.

### 3.1 Global configuration scope

- **One platform-wide AI Tutor configuration.** No Plus/Pro/Max-specific AI Tutor settings. (No existing decision was found that requires per-tier AI Tutor configuration; see §2's governance-record check of `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md`, which confirms AI Tutoring was scoped as a single MVP initiative with no tier-differentiated design.)
- **One shared aggregate monthly budget** across the entire platform (not per-tier, not per-user) — consistent with and not altering `CMS-PO-017-DEC-004`'s existing aggregate, service-wide ₹500/month ceiling (§3.3).
- **Mandatory security and privacy controls cannot be disabled through CMS.** This applies to every existing mandatory control, including (but not limited to) Privacy Option B's current restrictions, the approved three-field Gemini payload boundary (`CMS-PO-017` §11.5), and the fail-closed accounting/reservation behavior already approved elsewhere in this research line.
- **Configuration changes must be validated, versioned and audited.** This record does not design the validation/versioning/audit mechanism itself — that is engineering implementation work, not decided here (see §7).

### 3.2 Daily request limit

**Status: APPROVED BY PRODUCT OWNER, 2026-11-24. This decision supersedes `CMS-PO-017-DEC-003`'s previously approved 20-questions-per-user-per-day value — see §3.2a for exactly what is, and is not, changed.**

1. The global AI Tutor daily accepted-request limit is **CMS-configurable**.
2. **Initial default: 50 accepted requests per learner per day.**
3. **Scope: one platform-wide configuration shared across Plus, Pro and Max** — consistent with, and an explicit instance of, the "no Plus/Pro/Max-specific AI Tutor settings" principle already recorded in §3.1.
4. **Reset timezone: `Asia/Kolkata` (IST)** — unchanged from the reset timezone already approved in `CMS-PO-017-DEC-003`'s 2026-11-20 amendment; this record does not alter the timezone or the reset-boundary mechanics (midnight-to-midnight IST), only the numeric limit.
5. **The value can be changed by an authorized CMS administrator, subject to platform-defined safety constraints** — this record does not design the safety-constraint mechanism itself (e.g. minimum/maximum bounds, change-approval workflow); that remains engineering/operational implementation work, not decided here.
6. **Enforcement remains server-side.** CMS configuration must not bypass atomic acceptance, idempotency, or any other mandatory control — consistent with, and not a relaxation of, `CMS-PO-017-DEC-003` §6's existing atomic check-and-reserve requirement, the authenticated-identity-as-sole-accounting-key requirement, and the no-client-supplied-reset requirement, all of which remain in force unchanged for whatever numeric value the CMS holds at a given time.
7. **This is an ACOS application limit, not a guarantee of Google Gemini API quota or availability.** Raising the ACOS-side accepted-request default to 50/day does not itself guarantee that the underlying Gemini API quota, rate limits, or availability can support that volume — that remains a separate, unaddressed operational/provider consideration.

### 3.2a Relationship to `CMS-PO-017-DEC-003` (Resolution of OQ-1)

**This is an explicit Product Owner decision to supersede, not a silent overwrite.** `CMS-PO-017-DEC-003`'s original approved value of 20 questions per user per day is superseded, for the numeric daily-limit value only, by this record's §3.2 (50/day, CMS-configurable, effective 2026-11-24).

**Preserved, unchanged, and not superseded:**
- `CMS-PO-017-DEC-003`'s own text, approval history, and 2026-11-20 amendment (reset timezone, question-counting policy) remain intact and historically accurate in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` — that file is **not rewritten**; see §13 of that file for the additive cross-reference this record's approval required.
- `CMS-PO-017-DEC-004` (the ₹500/month aggregate budget ceiling) is entirely unaffected — only the per-user/per-learner daily *count* limit changes, not the monthly spend ceiling.
- The `Asia/Kolkata` reset timezone, the question-counting policy (§12.2 of that file — counted once on acceptance, outcome-independent), and the mandatory idempotency requirement (§12.3 of that file) are unchanged and continue to govern the daily limit regardless of its numeric value.
- `CMS-PO-017-DEC-003` §6's atomic-accounting, server-side-only, and no-client-manipulation requirements are unchanged (restated in §3.2 item 6 above).

**Cross-references:** this section (§3.2a) and `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §13 are companion entries recording the same supersession from each file's own side, consistent with this repository's existing additive-amendment convention (e.g. that file's own §12, and `CMS-PO-017`'s own §11).

### 3.3 Monthly aggregate budget

- **Globally configurable through CMS.**
- **Initial default: ₹500 across the entire platform.** This is the same numeric value already approved as `CMS-PO-017-DEC-004`'s aggregate monthly spend ceiling (`MONTHLY_BUDGET_CEILING_PAISE = 50_000`, per the engineering specification §5.1a). **No conflict exists here** — this record reframes the existing approved ₹500 ceiling as CMS-configurable rather than hardcoded; it does not change the approved value.
- **Preserve mandatory fail-closed reservation, reconciliation and liability protections** — unchanged from `CMS-PO-017-DEC-004` §6 and `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`'s existing accounting-month conventions.

### 3.4 Maximum output tokens

- **Globally configurable through CMS.**
- **Initial default: 300 tokens.**

This resolves `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13 item 8's previously undecided maximum-output-tokens figure (that document suggested a starting-point range of roughly 200–500 tokens for calibration, without deciding an exact value; 300 falls within that suggested range).

### 3.5 Maximum cost reservation per request

- **Globally configurable through CMS.**
- **Initial value deferred until cost calibration** — no exact figure is decided by this record.
- **Must never bypass the aggregate monthly budget** (§3.3) — a per-request reservation ceiling is a secondary control and does not relax or substitute for the ₹500 aggregate monthly fail-closed enforcement already approved under `CMS-PO-017-DEC-004`.

### 3.6 USD/INR conversion

- **Finance-approved exchange rate**, configurable globally through CMS, updated monthly.
- **Consistent rate for reservations and reconciliation within the accounting period** — consistent with `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`'s existing acceptance-month accounting convention (reservations and actual costs belong to the calendar month in which the question is accepted).
- **Fail closed if no valid approved rate is available.**
- **The actual numerical rate remains pending Finance approval** — not decided by this record. This resolves the *governance framework* for `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13 item 8's FX-rate question (source, cadence, fail-closed behavior); the exact rate itself remains open, exactly as that document already flagged.

### 3.7 Timeout and uncertain-cost liability

- **Retain the full reserved amount when provider outcome or usage is uncertain.**
- **Never assume zero cost.**
- **Do not release the reservation prematurely.**
- **Reconcile only when reliable provider usage or billing evidence becomes available.**

This formally approves the design already *recommended* (but explicitly left pending Finance/PO sign-off) in `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §5.1a and flagged as open in that document's §13 item 9. It is also consistent with, and does not alter, the pre-existing "never release a reservation on an uncertain outcome" principle already built and independently reviewed earlier in this research line (`CMS-PO-017-DEC-004` §6; `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`).

---

## 4. PROPOSED / NOT APPROVED — Sensitive-Input Screening Revision

**Status: PROPOSED — NOT APPROVED.** This is a direction the Product Owner has selected to *pursue*, not a decision that has been made. It is recorded separately from §3 specifically so it is never mistaken for an approved change.

The proposed direction:

- Remove deterministic sensitive-input screening (the Category 1 structural pattern detectors — phone numbers, email addresses, physical addresses, financial identifiers, authentication-secret-like strings — described in `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §7.1).
- Remove AI-based semantic sensitive-input analysis (the Category 3 model-based classifier approach that same document's §7.3 explicitly declined to design or recommend).
- **Preserve the exact three-field Gemini payload boundary** (`CMS-PO-017` §11.5/§11.1 — learner's question, selected course name, selected topic name; no expansion).
- **Require Legal/Compliance assessment before any change to the existing privacy approval** — i.e., before this proposal could ever be adopted in place of the engineering specification's current §7 recommendation (deterministic Category 1 screening, reject-not-redact, fail-closed on detector unavailability).
- **Keep real provider inference blocked pending the necessary approvals** — this proposal does not itself authorize any Gemini call with real learner data; that remains blocked independently by `CMS-PO-017` §3/§11.6 and by §7 of this record.

**This record does not amend `CMS-PO-017` as though this proposal has already been approved.** `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` is unmodified by this record, including its §11.4 table (which currently lists the SPI-detection gap as unresolved, not as "solved by removal") and its §11.6 condition 3 (a sensitive-personal-information handling design decision remains a condition precedent to real inference, unsatisfied by this proposal). `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §7 (the deterministic-screening design) is likewise unmodified; this proposal, if ever approved, would require that document to be revised separately.

**Relationship to the existing engineering recommendation:** the engineering specification's §7 currently *recommends* keeping deterministic Category 1 screening with reject-not-redact, fail-closed behavior. That recommendation was itself never a Product Owner decision — only an engineering design proposal. This record's §4 proposal would, if later approved, replace that recommendation; today, neither this proposal nor the engineering specification's §7 recommendation has Product Owner approval. The engineering specification's §7 design remains the only current written proposal for sensitive-input handling pending any future decision on this item.

---

## 5. RESOLVED — Learner-Facing Sensitive-Information Warning (Option C)

**Status: APPROVED BY PRODUCT OWNER, 2026-11-24.** This resolves OQ-2 (§6.1). The Product Owner has selected **Option C — informational warning only** for the AI Tutor's learner-facing sensitive-information warning, superseding the earlier Option A direction per the task that produced this revision.

**Precedence note (2026-11-27) — V1 presentation superseded, Option C's underlying principle preserved:** `CMS_PO_022_SENSITIVE_INPUT_SCREENING_REMOVAL_PRIVACY_PROPOSAL_PO_DECISION.md` §3a records a Product-Owner-confirmed V1 presentation (a small information icon beside the question input, with a shorter warning text) that **supersedes §5.1's wording and display mechanism specifically for V1** — the §5.1 item 4 wording below is **no longer the controlling V1 presentation** as of 2026-11-27. This section's own text is preserved unchanged below as the historical record of what Option C originally specified; it is not rewritten. What Option C decided at the *principle* level — informational only, no acknowledgement or blocking confirmation, kept accessible, not legal consent, does not prevent transmission (items 1–3, 5–6 below) — remains unchanged and is exactly what `CMS-PO-022` §3a's V1 direction also follows. Only the exact wording (item 4) and the "before first question" display timing (item 1) are superseded for V1 by `CMS-PO-022` §3a; see that section for the controlling V1 text and presentation.

### 5.0 Historical-accuracy note (recorded per this record's own non-fabrication discipline)

Before drafting this section, this record's own prior text (v1.0/v1.1, former §5/§6.2) and every other file in `requirement/` were checked for a documented "Option A" approval of this specific learner-facing warning. **None was found.** The only prior record of this item is this record's own former §5, which stated plainly that the warning "has not yet received explicit Product Owner approval" and was tracked purely as open question OQ-2 — not as an approved Option A. No other `CMS-PO` file, and no other file in `requirement/`, records an "Option A" decision for this specific warning either (a repository-wide search for "Option A" in proximity to "warning"/"sensitive"/"OQ-2"/"learner-facing" found only unrelated uses of that label elsewhere in this research line — e.g. CMS-PO-017's privacy-processing options and CMS-PO-018's recovery-behavior Decision 3 — none of which concern this warning).

This section therefore does not assert that a written Option A approval exists in this repository prior to this revision. Consistent with this record's instruction not to fabricate decision history, it records the facts as follows: (a) the task that produced this revision describes the latest Product Owner direction as changing "the earlier Option A approval" to Option C; (b) this repository's own prior written record shows OQ-2 as open, not Option A-approved, immediately before this revision; (c) whatever the Product Owner decided outside this repository's written record (e.g., in discussion) is not something this record can independently verify, and it does not claim to. What this record does assert, and is confident in, is the decision being made **now**: Option C, as specified in §5.1 below, is the approved direction as of this revision, and it supersedes whatever earlier direction (whether or not previously reduced to writing as "Option A") preceded it. This note is itself part of the permanent historical record and is not to be removed in any future revision of this file.

### 5.1 Approved policy (Option C — informational warning only)

1. Display the sensitive-information warning before the learner submits their first AI Tutor question.
2. Do **not** require acknowledgement, checkbox confirmation, or any blocking confirmation action.
3. Keep the warning accessible afterward (i.e., not a one-time dismissible modal never seen again).
4. **Preserve this approved wording exactly:**

   > **Important: Protect your personal information**
   > AI Tutor uses Google Gemini to generate answers. Do not enter passwords, banking or financial credentials, payment details, or highly sensitive personal information.
   > Your question, course name and topic name may be shared with the AI provider to generate your answer.

5. The warning is **informational guidance, not legal consent or a substitute for an established lawful processing basis.**
6. The warning **does not prevent** sensitive information from being transmitted — it is advisory text shown to the learner, not a technical control. (This is consistent with, and does not change, `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §7.4's existing disclosure that detection/screening — where it exists — has real false-negative gaps; this warning is not a detection or screening mechanism and is not claimed to be one.)

**No exact UI copy placement, component design, or implementation detail beyond the wording in item 4 is decided here** — this is a governance decision about content and behavior (when shown, whether acknowledgement is required, the exact wording), not a UI implementation. See §5.3 for the explicit non-authorization of implementation.

### 5.2 Privacy boundary — what Option C does **not** mean

Approving Option C does **not**:

- Authorize removal of sensitive-input screening. The §4 proposal to remove deterministic and AI-based sensitive-input screening remains **PROPOSED / NOT APPROVED**, exactly as recorded in §4, unchanged by this section. Displaying an informational warning is independent of, and does not substitute for, any decision on screening.
- Authorize transmission of any additional data to Gemini. The approved three-field Gemini payload boundary (`CMS-PO-017` §11.1/§11.5 — learner's question, selected course name, selected topic name; no expansion) is **unchanged**. The warning's own text ("Your question, course name and topic name may be shared...") describes exactly that existing three-field boundary; it does not expand it.
- Constitute legal approval of the data-processing arrangement. Per item 5 above, this is informational guidance only. `CMS-PO-017` §11.6's outstanding conditions precedent (including item 5, the legal/consent-basis review) are **unaffected and unsatisfied** by this warning's approval — a learner-facing warning is not a substitute for the legal/compliance review that condition requires.
- Authorize real Gemini inference, route integration, or any learner-facing exposure. See §5.3 and §7.

### 5.3 Authorization boundary (explicit restatement for this section)

Approving the Option C policy and wording in §5.1 does **not** authorize: implementing the warning in the UI; any application code, test, configuration, or migration change; enabling real Gemini inference; integrating the live provider; or any learner-facing exposure or production release. This section records content and behavior for a future, separately authorized implementation to build — it does not itself build, wire, or release anything. See §7 for the record-wide restatement of this same boundary.

---

## 6. Product Owner Questions

### 6.1 Resolved

| Ref | Question | Resolution |
|---|---|---|
| **OQ-1** — *RESOLVED 2026-11-24* | Does the 50 accepted-requests-per-learner-per-day default in §3.2 supersede/amend `CMS-PO-017-DEC-003`'s approved 20-questions-per-user-per-day limit, or are these two different controls that should coexist? | **Resolved: supersedes.** The Product Owner has explicitly approved the 50/day value as the new daily accepted-request limit, superseding `CMS-PO-017-DEC-003`'s 20/day value for the numeric limit only. See §3.2 and §3.2a for the full resolution, what is preserved unchanged, and the cross-reference recorded in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §13. |
| **OQ-2** — *RESOLVED 2026-11-24* | Is the learner-facing warning against entering passwords, financial credentials, or highly sensitive personal information approved, and if so, with what exact copy? | **Resolved: Option C — informational warning only, approved wording as given, no acknowledgement required.** See §5 for the full policy, the approved wording, the privacy-boundary clarifications (no change to the three-field payload, no screening-removal authorization, no legal-consent substitute), and §5.0's historical-accuracy note on this record's own prior "open, not Option A-approved" status. |

### 6.2 Open

No open Product Owner questions remain in this record as of v1.2. (OQ-1 and OQ-2 are both resolved, per §6.1.) This subsection is retained, empty, for structural consistency with earlier revisions and in case a future revision reopens or adds a question.

---

## 6a. CMS-Managed Operational Configuration — Extension, and Relationship to Independent Review Finding I-3 (APPROVED 2026-12-01)

**Status: APPROVED BY PRODUCT OWNER, 2026-12-01.** This section extends §3's existing CMS-configuration scope and records this record's relationship to a specific engineering finding; it does not re-decide any numeric value §3 already approved.

### 6a.1 Product Owner decision

**ACOS CMS is the administrative source of truth for AI Tutor operational configuration.** Extending §3.1's existing scope statement, the following are CMS-managed:

| Configuration | Status |
|---|---|
| Daily accepted question limit | CMS-managed (already approved, §3.2 — 50/day default) |
| Monthly aggregate budget ceiling | CMS-managed (already approved, §3.3 — ₹500 default) |
| Per-request budget reservation and cost policy | CMS-managed (already approved, §3.5/§3.7) |
| **Gemini model selection** | **CMS-managed — newly approved by this section.** No model has been formally approved for AI Tutor in any governance record prior to this section; this records only that model selection, once decided, is CMS-configurable — it does not itself select or approve a model. |
| **Request generation parameters and output limits** | **CMS-managed — newly approved by this section, extending §3.4** (which already approved max output tokens as CMS-configurable, default 300) to request-generation parameters generally (e.g. any future temperature/sampling setting), on the same CMS-configurable, fail-closed-if-unavailable basis as §3.4. |
| Other approved operational request controls | CMS-managed, on the same basis as the above |

**The backend remains the sole runtime enforcement authority. CMS configuration is never enforcement by itself** — restating and extending §3.1's and §3.2 item 6's existing "enforcement remains server-side" principle to every item in this table, including the two newly added here.

**This does not authorize changing any existing approved value.** §3.2's 50/day default, §3.3's ₹500 default, §3.4's 300-token default, and every other existing §3 value are unchanged by this section.

**Fail-closed behavior for the two newly added items, stated explicitly (clarifying, not replacing, §3.4's existing CMS-configurability/300-token-default decision):**

- Missing, invalid, stale, or otherwise unavailable mandatory operational configuration — including model selection and generation parameters — **must fail closed**: the backend must refuse to proceed with external inference rather than substitute a default of its own choosing.
- **The system must never silently fall back to an unapproved Gemini model or to permissive (unbounded or looser-than-approved) generation parameters** when configuration is missing or invalid. Failing closed means refusing the request, not quietly selecting a model or parameter value nobody approved.
- **The backend remains the authoritative enforcement point** for this fail-closed behavior, exactly as §6a.2 already states — CMS presence or absence of a value does not itself enforce anything.
- An optional parameter may be omitted only where an approved configuration contract explicitly permits that specific omission (for example, a generation parameter with no mandatory value) — omission is never a default substitute for a *mandatory* value such as model selection.
- **This section does not itself define any numerical parameter value, select a model, or introduce a new default.** §3.4's existing 300-token default is the only approved default referenced by this section, and it is unchanged.

### 6a.2 Architecture boundaries (restated and made explicit)

- **CMS:** configuration ownership, administrative controls, validation, and auditability. CMS never holds a secret — the AI Tutor API key (`AI_TUTOR_GEMINI_API_KEY`) remains in the existing secret-management mechanism (`packages/config/src/env.ts`), never in CMS-managed ordinary configuration.
- **Backend:** authoritative runtime enforcement, atomic accounting, request acceptance, budget reservation, idempotency, and retention. This authority already exists for Architecture Option B in `packages/core-tutoring/src/acceptanceTransaction.ts` (`acceptTutoringRequest`/`markTutoringRequestProcessing`/`markTutoringRequestFailed`/`reconcileTutoringRequest`) — see §6a.3.
- **Gemini adapter:** provider communication using only the approved three-field payload (`{ question, courseName, topicName }`, `CMS-PO-017` §11.1/§11.5) — unaffected by this section.

### 6a.3 Current implementation — findings, not changes (per this task's own instruction not to assume capabilities exist)

Direct inspection of the repository, 2026-12-01:

1. **No CMS configuration schema, API, or UI exists anywhere in this repository**, for AI Tutor operational settings or any other platform setting. §3's CMS-configurability decisions (2026-11-24) remain entirely unimplemented at the code level — confirmed by a repository-wide search finding no settings/config table or admin API of this kind.
2. **`packages/core-tutoring/src/acceptanceTransaction.ts` hardcodes `DAILY_QUESTION_LIMIT = 20`** — the pre-§3.2 value, not the approved 50/day default. `MONTHLY_BUDGET_CEILING_PAISE = 50_000` (₹500) does match §3.3's approved value, by coincidence of the figures being unchanged between the old and new regime, not because it is CMS-sourced — it is still a hardcoded constant.
3. **`packages/core-tutoring/src/geminiGeneralKnowledgeGenerator.ts` hardcodes `DEFAULT_MAX_OUTPUT_TOKENS = 4_000`** — not the §3.4-approved 300-token default.
4. **The Option D pipeline (`packages/core-tutoring/src/generalKnowledgePipeline.ts`) has no idempotency, daily-limit, budget-reservation, or retention logic of its own** — its dependencies are limited to `content`, `sensitiveInputScreen`, `generator`, and an optional event callback. All of the actual atomic accounting logic lives only in `acceptanceTransaction.ts`, and only the live `/ask` route (Architecture Option B, `askAboutTopic`) currently calls it.
5. **`packages/core-tutoring/src/usageLedger.ts`'s `InMemoryUsageLedger` is a secondary, process-local, non-persistent check used only inside the Option B pipeline (`pipeline.ts`)** — it is not the authoritative accounting layer (that is `acceptanceTransaction.ts`'s Postgres-backed transaction, which already runs before the pipeline is even called) and should not be treated as a model for Option D's own accounting.

**None of the above is changed by this revision.** These are disclosed findings, consistent with this task's instruction to inspect and report rather than assume.

### 6a.4 Proposed Option D integration architecture (design direction only — not implemented)

`askGeneralKnowledgeAboutTopic` (`generalKnowledgePipeline.ts`) has the identical call signature shape (`deps, userId, productId, topicId, question`) as `askAboutTopic` (Option B, `pipeline.ts`) — the same identity and scoping parameters `acceptTutoringRequest`'s accounting already keys on. This makes the following direction viable without building any new accounting system:

- A future, separately authorized Option D integration point would call `acceptTutoringRequest` (idempotency, daily-limit check, budget reservation — atomic, Postgres-backed) exactly as the live `/ask` route already does for Option B, then call `askGeneralKnowledgeAboutTopic` in place of `askAboutTopic` as the "call pipeline" step, then call `reconcileTutoringRequest` with the outcome — the same three-step control flow the existing route already uses, unchanged.
- `acceptanceTransaction.ts`'s `DAILY_QUESTION_LIMIT` and `MONTHLY_BUDGET_CEILING_PAISE` constants would need to become CMS-sourced values (per §3.2/§3.3), with the existing fail-closed-on-unavailable principle (§3.1) applying to a missing/stale/invalid CMS read exactly as it already applies to every other mandatory control.
- The Gemini adapter's `model` and `maxOutputTokens` would need to be sourced from the same future CMS mechanism (per §3.4 and this section's new model-selection item), not from `AI_TUTOR_GEMINI_MODEL` or a hardcoded constant alone — while the API key itself continues to come only from `AI_TUTOR_GEMINI_API_KEY` via the existing secret-management mechanism, never CMS.
- `usageLedger.ts`'s in-memory ledger is explicitly **not** recommended for reuse by Option D (§6a.3 item 5) — Option D should rely solely on `acceptanceTransaction.ts`'s existing Postgres-backed atomic transaction, avoiding a duplicate or weaker accounting system.

**Complete request-lifecycle preservation, stated explicitly.** Reusing the three named functions is necessary but not, by itself, sufficient — any future, separately authorized Option D integration must preserve and correctly handle the complete lifecycle `acceptTutoringRequest`/`reconcileTutoringRequest` already exist to enforce for Option B, not merely the three steps named above:

1. Atomic request acceptance and budget reservation.
2. Idempotency and replay protection.
3. Processing-state transitions.
4. Successful completion and reconciliation.
5. Provider or pipeline failures.
6. Timeouts and uncertain provider outcomes.
7. Retry and recovery behavior.
8. Existing retention requirements.
9. Accurate release or retention of reserved budget, according to the existing approved accounting rules (§3.7 — never assume zero cost, never release prematurely, reconcile only on reliable evidence).

**Naming the existing functions does not itself prove any of these nine guarantees hold for Option D's actual call pattern.** That requires engineering verification and tests at the time of implementation, not an assumption drawn from this document. This section does not change, weaken, or re-decide any existing retention, idempotency, budget, or failure-handling policy — all nine items above are restatements of protections `acceptanceTransaction.ts` and the existing idempotency/retention decisions already provide for Option B; §6a.4 proposes reusing them for Option D, not altering what they guarantee.

**This is a design direction, not an implementation.** No code implementing it exists, and none is authorized by this section.

### 6a.5 Remaining I-3 engineering work (not performed by this section)

1. Design and build the CMS configuration schema, admin API, and UI for AI Tutor operational settings — currently nonexistent (§6a.3 item 1); the largest remaining gap.
2. Make `acceptanceTransaction.ts`'s limit/ceiling constants CMS-sourced, with the fail-closed behavior §3.1/§3.2 item 5 already requires.
3. Wire a future, separately authorized Option D integration point through `acceptTutoringRequest`/`askGeneralKnowledgeAboutTopic`/`reconcileTutoringRequest`, per §6a.4.
4. Source the adapter's `model` and generation parameters from the same future CMS mechanism.
5. Reconcile the adapter's current hardcoded 4,000-token default against the §3.4-approved 300-token default once CMS sourcing exists (§6a.3 item 3).

### 6a.6 Explicit non-effects of this section

This section does **not**:

- Mark independent review finding I-3 resolved. I-3 remains open; §6a.5 lists the engineering work it still requires.
- Change the daily limit (50/day, §3.2), the monthly ceiling (₹500, §3.3), the maximum-output-tokens default (300, §3.4), or any retention or idempotency policy (`CMS-PO-018-STAGE3-IDEMPOTENCY-REPLAY-AND-RETENTION-PO-DECISION`) — all unchanged.
- Alter `CMS-PO-017` §11.8 or waive any outstanding condition under `CMS-PO-017` §11.6 — all three authorization bars ("Implementation," "External inference," "Learner-facing release") remain exactly as recorded there, "Not granted."
- Authorize Option D live-route integration, real Gemini API requests, external inference with synthetic or real learner data, learner-facing release, production deployment, any secret-storage or credential change, CMS UI or backend implementation, or any change to the current Phase 2A implementation (the internal-wiring carve-out recorded in `AI_TUTOR_STAGE3_V1_SCOPE_BOUNDARY_DECISION_PREPARATION.md` §7).
- Modify any application source code, configuration, test, or migration file. See §8 of this record for repository-safety confirmation of this specific revision.

---

## 6b. Stage 1 — AI Tutor Configuration Persistence (Administrative Records Only)

**Status: APPROVED BY PRODUCT OWNER, 2026-12-01.** This subsection authorizes a narrow, implementation-specific Stage 1 scope extending §6a's already-approved configuration-ownership principle. It does not amend §3's approved values, §6a's own text, `CMS-PO-017`, or `CMS-PO-023`.

### 6b.1 What this authorization covers

1. One additive database migration creating a new AI Tutor configuration-version table. No existing table is altered.
2. Append-only configuration version persistence — a change is a new row; no existing row is ever updated, deleted, or removed via truncation (see §6b.4).
3. Admin-only APIs limited to exactly three operations: `createAiTutorConfigVersion`, `listAiTutorConfigVersions`, `getAiTutorConfigVersionById`. No `getCurrentAiTutorConfig` or any equivalent "active configuration" API.
4. Reuse of the existing CMS admin authentication/authorization (`requireUser` + `requireCmsAdmin`) — no new auth mechanism.
5. Strict input validation per §6b.3.
6. Server-generated creator identity, creation timestamp, and audit metadata on every record — never client-supplied.
7. Unit tests and real-PostgreSQL integration tests (reusing the existing `tests/integration/` + `docker-compose.test.yml` harness).
8. Documentation describing the Stage 1 capability as built.

### 6b.2 Explicitly excluded — no activation or scheduling concept

No `effective_at` column, no configuration activation, no scheduled activation, no effective-time selection, no current/active-configuration semantics, no runtime configuration resolution. Creating a record never activates, schedules, or supersedes any other record. These concepts require their own, separate future design and authorization.

### 6b.3 Configuration completeness and exact validation rules

A created record must represent a **complete** configuration for every mandatory field — never partially populated and presented as complete.

**Mandatory fields — exact required values:**

| Field | Required value | Rejected if |
|---|---:|---|
| Daily accepted request limit | **exactly 50** | Any other value, missing, non-integer, non-positive |
| Monthly aggregate budget | **exactly 50,000 paise (₹500)** | Any other value, missing, non-integer, non-positive |
| Maximum output token ceiling | **exactly 300** | Any other value, missing, non-integer, non-positive |

These are **reference values in administrative records only** — Stage 1 creates no path by which they become active runtime controls (§6b.2, §6b.6).

**Explicitly permitted unset fields — must remain null, never an arbitrary value:**

- Gemini model — reject any non-null value; no model is approved anywhere in this repository's governance records.
- FX rate and its update metadata — reject any non-null value; no rate is Finance-approved.
- Per-request reservation amount — reject any non-null value; no figure is approved.

**Validation must reject, explicitly:** a daily limit, monthly budget, or token ceiling differing from the exact approved values above; any non-null value for Gemini model, FX rate, or reservation amount; a request missing any mandatory field; a request containing any field not named in this schema; any field of the wrong data type. No default is invented for any field.

### 6b.4 Append-only enforcement — UPDATE, DELETE, and TRUNCATE

**Database architecture actually inspected, not assumed:** this repository's `packages/db/package.json` and `packages/config/src/env.ts` confirm a single `DATABASE_URL`, used both to run `prisma migrate deploy` and by the application's own runtime Prisma client — there is no existing separation between a migration-owner database role and an application-runtime database role anywhere in this repository's actual configuration.

- **UPDATE and DELETE** are prevented against the application's own normal code path using this repository's actual existing precedent — `packages/db/prisma/migrations/0030_research_signal_authorization_evidence/migration.sql` (lines 46-70): a `BEFORE UPDATE ... FOR EACH ROW EXECUTE FUNCTION` trigger raising `RAISE EXCEPTION ... USING ERRCODE = '23514'`. Stage 1's table requires the same pattern with no column list (every column frozen) plus a matching `BEFORE DELETE` trigger.
- **TRUNCATE** requires a separate, statement-level `BEFORE TRUNCATE ... FOR EACH STATEMENT` trigger (a valid PostgreSQL mechanism), raising the same kind of exception.
- **Disclosed limitation, not resolved here:** because this repository has no migration-owner/runtime-role separation, the single database role Stage 1 would use is also the table's owner, and PostgreSQL ownership carries an inherent ability to disable triggers before performing an otherwise-blocked operation. **These triggers protect against the application's own ordinary code path and against accidental misuse — they do not protect against a privileged actor with direct database access and ALTER rights who deliberately disables them first.** Genuine protection against that stronger threat would require a distinct, lower-privileged runtime database role separate from the migration-owner role — a database-infrastructure change this repository does not have today, and one outside Stage 1's scope. This limitation is reported, not silently accepted as solved.

**Required tests:** integration tests attempting a raw `UPDATE`, `DELETE`, and `TRUNCATE` against the table through the application's actual data-access layer, each confirming rejection at the database level.

### 6b.5 Concurrent record creation (Decision B)

The concurrency acceptance test uses **two concurrent submissions of the same valid, approved configuration payload** — identical field values (daily limit 50, monthly budget 50,000 paise, maximum output tokens 300, and the same null fields), not two submissions with different values.

The test must verify:

- Both `createAiTutorConfigVersion` calls succeed.
- Two distinct configuration-version records are persisted — not collapsed into one, despite carrying identical field content.
- Each record has its own distinct, server-generated ID.
- Each record has its own, **independently server-generated** audit metadata — each record's creator-identity and creation-timestamp fields are populated by the server's own resolution for that specific call, not copied, inherited, or substituted from the other call.
- Both records correctly identify the authenticated creator who made the request — **which may legitimately be the same identity for both calls**, since both calls in this test come from the same authenticated admin session; this is not a failure.
- Both records have server-generated creation timestamps — **no distinctness between the two timestamp values is required or assumed**; two near-simultaneous calls may legitimately receive the same or very close timestamp values.
- Neither record's audit metadata is copied from, overwritten by, or substituted for the other record's metadata — this is the actual correctness property under test, not timestamp or identity uniqueness.
- No record is lost, and no record is silently deduplicated because its content (configuration values or audit metadata) happens to match another.
- Ordinary database lock contention or brief waiting during concurrent commits is not itself a failure.
- **No uniqueness constraint exists on the configuration field values or on audit metadata values themselves** — only a generated primary key distinguishes records.

**Required test:** a real-PostgreSQL integration test issuing two concurrent `createAiTutorConfigVersion` calls with the identical approved payload, from the same authenticated admin, confirming both commit as two separate rows with distinct IDs, each independently carrying its own correctly-attributed, server-generated audit metadata — without asserting that the two records' creator identity or timestamp values differ from each other.

### 6b.6 Explicit non-effects and the CMS-PO-017 §11.8 exception (Decision A)

**Product Owner Decision A, explicitly approved:** Stage 1's narrowly bounded administrative configuration-persistence work (§6b.1) is authorized as **a specific, narrow exception to `CMS-PO-017` §11.8's existing implementation restriction** — not as a reading already unambiguously established by §11.8's existing wording. This is an explicit Product Owner clarification of §11.8's scope, made here, now, for the first time — it does not claim to have always been the correct reading of that section.

**The general restriction, and its one exception, stated without contradiction:**

- `CMS-PO-017` §11.8's general implementation restriction **remains in force.**
- **The only exception to it** is the Stage 1 administrative-persistence scope, exactly as defined in §6b.1 — named specifically, and no broader.
- **All implementation outside that exact scope remains unauthorized** under the general restriction, exactly as before this clarification.

**What this exception does NOT do:**

- It does **not** authorize or relax any restriction on runtime AI Tutor implementation, or any configuration selection or resolution logic (§6b.2's exclusions are unaffected and unchanged).
- It does **not** authorize or relax any restriction on external Gemini inference, or any other external inference.
- It does **not** authorize or relax any restriction on transmission of learner data to any external provider.
- It does **not** authorize or relax any restriction on learner-facing exposure or a pilot of any kind.
- It does **not** authorize or relax any restriction on deployment or production release.
- It does **not** relax any other restriction or authorization requirement beyond the one named exception above.

**The three §11.8 bars, stated precisely — not uniformly, since they are not symmetrically affected:**

- **Implementation authorization:** Not granted **in general — with the one named exception above, and no other.**
- **External inference authorization:** Not granted, **with no exception of any kind.**
- **Learner-facing release authorization:** Not granted, **with no exception of any kind.**

`CMS-PO-023` §4a's prerequisites, the Phase 2A internal-wiring carve-out, and §3's approved configuration values are all unaffected and unchanged by this exception.

### 6b.7 Acceptance criteria

1. A record can be created and read back unchanged via `getAiTutorConfigVersionById`.
2. `listAiTutorConfigVersions` returns every created record, paginated and deterministically ordered, with no record ever labeled current or active.
3. An unauthenticated caller is rejected (401); an authenticated non-admin caller is rejected (403).
4. A record violating §6b.3's exact validation rules (wrong reference value, non-null unresolved field, missing field, unknown field, wrong type) is rejected with zero rows created.
5. A raw `UPDATE`, `DELETE`, or `TRUNCATE` against the table, issued through the application's own data-access layer, is rejected at the database level (with the limitation in §6b.4 disclosed, not hidden).
6. Two concurrent `createAiTutorConfigVersion` calls submitting the **same, identical, approved payload** both commit as two distinct records with distinct generated IDs, per §6b.5. Each record's audit metadata (creator identity, creation timestamp) is independently server-generated and correctly attributed to the actual request that created it — neither record's metadata is copied from, overwritten by, or substituted for the other's. The test does not require the two records' creator identity or timestamp values to differ, since both calls originate from the same authenticated session and near-simultaneous timestamps are expected, not a defect.
7. Creator identity and creation timestamp are always server-resolved.
8. No existing route, function, or test outside this new module references the new table or API.
9. No Gemini API call occurs in any test or code path added under this subsection.

---

## 7. Authorization Boundaries (Explicit Restatement)

Recording the decisions in §3, and the proposal in §4, does **not** authorize:

- Task E implementation.
- Real Gemini provider calls.
- Live learner data processing.
- Learner-facing feature activation.
- Production deployment or release.

Existing privacy and operational gates remain effective, specifically and without limitation: Privacy Option B's §3 prohibition (as narrowed only by the §11.5 three-field carve-out) on real learner questions reaching an external provider; `CMS-PO-017` §11.6's seven conditions precedent (none of which this record satisfies); and `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §11's gate table (conditions 2, 4, 5, 6, 7b, 7c remain fully open; this record does not change any gate's status).

This record authorizes only: (a) the exact CMS-configuration values and principles listed in §3, as Product Owner decisions governing what a future, separately authorized implementation must configure and enforce; (b) recording, as explicitly unapproved, the sensitive-input-screening revision direction in §4 and the open questions in §5/§6; and (c) §6a's extension of that same CMS-configuration-ownership decision to Gemini model selection and request-generation parameters, and its reconciliation with independent review finding I-3. Nothing else.

**§6a, specifically, is an approval of configuration-ownership and administrative principles only** — the same kind of decision §3 already records, extended to two new configuration areas. Exactly as for §3, approving §6a's principles does **not** authorize: implementing any CMS schema, API, or UI functionality; integrating Architecture Option D into the live `/ask` route or any other learner-facing path; making a real Gemini API request or processing real or synthetic learner data through one; or any learner-facing exposure or production release. Each of these remains gated exactly as §7's own list above already states, unchanged and unexpanded by §6a.

---

## 8. Repository Safety

**Branch/HEAD/status captured before any change (per task instruction):**

- Branch: `feature/client-intent-discovery-complete`
- HEAD: `2180993e2d1b27d0adf41880b942ff0a6dfa1cc8`
- `git status --short` at start: 18 modified files and 12 untracked paths already present before this task began (full list preserved in the task's own working notes; not reproduced here to avoid duplicating `git status` output in a governance document). None of these pre-existing modified/untracked files were touched by this task.

**Only this new file was created.** No code, configuration, test, or migration file was modified or created. No existing governance document (`CMS-PO-017`, `CMS-PO-019`, `CMS-PO-020`, or the engineering specification) was edited. Nothing was committed, pushed, deployed, or released.

---

## 9. Traceability Summary

- **Supersedes nothing by edit.** No existing approved decision record — `CMS-PO-017` (including its §11 amendment), `CMS-PO-018` and its Stage 3 sub-decisions, `CMS-PO-019`, `CMS-PO-020`, or the engineering specification — is modified by this document.
- **Resolves, as newly approved CMS-configuration decisions:** `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13 item 8 (maximum output tokens default = 300, within the suggested 200–500 range; USD/INR conversion governance framework, exact rate still pending Finance) and item 9 (timeout/uncertain-cost liability = retain full reserved amount, formally approving that document's §5.1a recommendation).
- **Reframes without changing value:** `CMS-PO-017-DEC-004`'s ₹500/month aggregate ceiling, now also declared CMS-configurable (§3.3) — the approved figure itself is unchanged.
- **Supersedes, by explicit Product Owner decision (not an edit to the superseded file):** `CMS-PO-017-DEC-003`'s approved daily-limit *value* (20/day → 50/day), per §3.2/§3.2a. OQ-1 (§6.1) is resolved. `CMS-PO-017-DEC-003`'s own text, approval history, and 2026-11-20 amendment remain intact in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md`; that file's §13 carries the companion cross-reference. `CMS-PO-017-DEC-004`, the reset timezone, the question-counting policy, and all atomic/idempotency/server-side-enforcement requirements are unaffected.
- **Records as explicitly unapproved:** the sensitive-input-screening-removal proposal (§4), pending further Product Owner and Legal/Compliance decision.
- **Resolves, as an explicit Product Owner decision:** OQ-2 (§6.1) — the learner-facing sensitive-information warning, Option C (informational only, no acknowledgement required, approved wording per §5.1), superseding whatever earlier direction (asserted by the task producing this revision as "Option A," not independently found in this repository's prior written record — see §5.0) preceded it. This resolution does not change the three-field Gemini payload boundary, does not approve removing sensitive-input screening (§4 remains PROPOSED/NOT APPROVED), and does not substitute for the legal/consent-basis review still required by `CMS-PO-017` §11.6 item 5.
- **Leaves fully controlling and unaffected:** Privacy Option B's §3 prohibition and §11.5–§11.8 conditions/boundaries; Architecture Option D (`CMS-PO-019`) and its active-direction status (`CMS-PO-020`); `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §7's current deterministic-screening design recommendation (neither approved nor withdrawn by this record) and its §11 gate table.
- **Superseded for V1 presentation only (2026-11-27), by a different record, not by edit here:** §5.1's exact wording and "before first question" display mechanism are no longer the controlling V1 presentation — `CMS-PO-022` §3a is. §5's text is preserved unchanged; see §5's precedence note and §10 v1.3.

---

## 10. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-24 | Initial record. §3 approved Global AI Tutor CMS Configuration decisions (scope, daily request limit default, monthly budget, max output tokens, max cost reservation, USD/INR conversion, timeout/uncertain-cost liability). §4 proposed/not-approved sensitive-input screening revision. §5 open question on the learner-facing sensitive-data warning. §6 consolidates OQ-1 (daily-limit conflict with `CMS-PO-017-DEC-003`) and OQ-2 (warning copy approval). No existing decision record modified. |
| v1.1 | 2026-11-24 | **OQ-1 resolved.** §3.2 rewritten: 50 accepted-requests-per-learner-per-day is now explicitly approved as superseding `CMS-PO-017-DEC-003`'s 20/day value, with the full approved policy (CMS-configurable, shared platform-wide across Plus/Pro/Max, `Asia/Kolkata` reset unchanged, administrator-changeable subject to platform-defined safety constraints, server-side enforcement with atomic acceptance/idempotency/other mandatory controls not bypassable by CMS configuration, and an explicit disclaimer that this is an ACOS application limit, not a Gemini API quota guarantee). New §3.2a records exactly what is superseded and what is preserved unchanged (`CMS-PO-017-DEC-004`, the reset timezone, the question-counting policy, the idempotency requirement, atomic/server-side enforcement). §6 restructured into Resolved (OQ-1) and Open (OQ-2, unchanged) subsections. §9 updated to describe the supersession instead of an unresolved conflict. Companion additive cross-reference recorded in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §13 (that file's §§1–12 are preserved unchanged, per task instruction not to rewrite history). §4 (privacy proposal, PROPOSED/NOT APPROVED) and §5/OQ-2 (learner-facing sensitive-data warning) are unchanged by this revision. No implementation, inference, route-integration, or learner-exposure authorization is introduced by this revision. |
| v1.2 | 2026-11-24 | **OQ-2 resolved.** Former §5 ("Open Question — Learner-Facing Sensitive-Data Warning") replaced with "§5. RESOLVED — Learner-Facing Sensitive-Information Warning (Option C)": approved policy (warning shown before the learner's first question, no acknowledgement/checkbox/blocking confirmation, kept accessible afterward, exact approved wording preserved verbatim, informational-guidance-not-legal-consent framing, explicit statement that the warning does not prevent transmission), a privacy-boundary subsection (§5.2) confirming this does not authorize removing sensitive-input screening, does not expand the three-field Gemini payload, and is not a substitute for the still-required legal/consent-basis review, and an explicit authorization-boundary restatement (§5.3: no UI implementation, no code/test/config/migration change, no real inference, no learner exposure). New §5.0 historical-accuracy note: a repository-wide search found no prior written "Option A" approval of this warning anywhere in `requirement/` — this record's own prior text showed OQ-2 as open, not approved; the note records this honestly rather than fabricating a documented Option A entry that does not exist, while still recording the Option C decision now being made and its supersession of whatever earlier (possibly undocumented) direction preceded it. §6 updated: OQ-2 moved to Resolved (§6.1); §6.2 (Open) now empty. §9 updated accordingly. §4 (privacy proposal, PROPOSED/NOT APPROVED) and the three-field Gemini payload boundary are unchanged. No implementation, inference, route-integration, or learner-exposure authorization is introduced by this revision. |
| v1.3 | 2026-11-27 | **Precedence note added to §5** (and a matching v1.3 banner at the top): per Product-Owner-confirmed direction, `CMS-PO-022` §3a's V1 icon-based presentation (shorter warning text, icon beside the question input, not a pre-submission interstitial) now supersedes §5.1's exact wording and display-mechanism specifically for V1 — `CMS-PO-022` §3a is the controlling V1 presentation going forward. §5's own original text (the full Option C policy, including the verbatim-preserved wording in §5.1 item 4) is **preserved unchanged, not rewritten** — it remains the historical record of what Option C originally specified, and continues to govern the underlying principle (informational only, no acknowledgement, accessible, not legal consent, does not prevent transmission) that both records share. §6.1's OQ-2 resolution, §7's authorization boundaries, §9's prior traceability entries, `CMS-PO-022`'s own APPROVED-product-direction/PROPOSED-privacy-amendment distinction (§3a/§5/§6 of that record), and `CMS-PO-017`'s controlling status are all unaffected and unchanged by this addition. No implementation, UI change, Gemini integration, real inference, learner exposure, or release is authorized by this revision. |
| v1.4 | 2026-12-01 | **New §6a added**, approved by the Product Owner: extends §3's CMS-configuration scope to Gemini model selection and request-generation parameters generally (newly approved), restates the CMS/Backend/Adapter architecture boundary, and reconciles this record with independent review finding I-3 (the Phase 2A-reviewed Option D pipeline lacks the existing usage/budget/idempotency protections). §6a.3 discloses, as current-implementation findings rather than changes: no CMS configuration schema/API/UI exists anywhere in this repository; `acceptanceTransaction.ts` still hardcodes the pre-§3.2 daily limit (20, not the approved 50); and `geminiGeneralKnowledgeGenerator.ts` hardcodes a 4,000-token output limit, not the §3.4-approved 300. §6a.4 records a design direction (not an implementation) for reusing `acceptTutoringRequest`/`reconcileTutoringRequest` unchanged for Option D, mirroring the live route's existing control flow. **§6a.6 explicitly does not mark I-3 resolved, does not change any existing §3 value (daily limit, monthly ceiling, max output tokens) or retention/idempotency policy, and does not alter `CMS-PO-017` §11.8 or waive any outstanding §11.6 condition.** No code, configuration, test, or migration file was modified by this revision — see §8. |
| v1.5 | 2026-12-01 | **Three narrowly scoped documentation clarifications**, approved by the Product Owner. **(A)** §7's final paragraph updated to explicitly include §6a in this record's authorized scope, with an added paragraph restating that §6a approves configuration-ownership and administrative principles only — not CMS implementation, Option D route integration, real Gemini requests/learner-data processing, or learner-facing exposure/release; §7's existing authorization-boundary list is otherwise unchanged. **(B)** §6a.1 gains explicit fail-closed wording: missing/invalid/stale/unavailable mandatory configuration must fail closed; the system must never silently fall back to an unapproved model or permissive generation parameters; the backend remains the enforcement point; an optional parameter may be omitted only where an approved configuration contract explicitly permits it; this section defines no numerical value or model itself. §3.4's existing 300-token default is unchanged and is the only default this clarification references. **(C)** §6a.4 gains an explicit nine-item request-lifecycle list (atomic acceptance/reservation, idempotency/replay, processing-state transitions, completion/reconciliation, provider/pipeline failures, timeouts/uncertain outcomes, retry/recovery, retention, accurate reservation release per §3.7) that any future Option D integration must preserve, with an explicit statement that reusing the named functions does not itself prove these guarantees hold — engineering verification and tests are required at implementation time, not assumed from this document. **None of the three corrections changes any existing approved value, retention/idempotency/budget/failure-handling policy, or any part of `CMS-PO-017` §11.6/§11.8 — I-3 remains explicitly open.** No code, configuration, test, or migration file was modified by this revision. |
| v1.6 | 2026-12-01 | **New §6b added**, approved by the Product Owner: authorizes Stage 1 — AI Tutor configuration persistence (administrative records only) — one additive append-only database migration, three admin-only APIs (`createAiTutorConfigVersion`, `listAiTutorConfigVersions`, `getAiTutorConfigVersionById`, explicitly excluding any "current configuration" API), reuse of existing `requireUser`/`requireCmsAdmin` authorization, exact validation against the approved reference values (50/day, 50,000 paise, 300 output tokens) with Gemini model/FX rate/per-request reservation amount required to remain null, database-level append-only enforcement (UPDATE/DELETE via row-level triggers modeled on the existing `0030_research_signal_authorization_evidence` precedent, TRUNCATE via a statement-level trigger), and unit/real-PostgreSQL integration tests. **§6b.6 records Product Owner Decision A**: a narrow, explicit exception to `CMS-PO-017` §11.8's implementation restriction, limited exactly to this Stage 1 scope — the general implementation restriction otherwise remains in force, and external-inference/learner-facing-release authorization remain "Not granted" with no exception of any kind. **§6b.5 records Decision B**: the concurrency acceptance test uses two concurrent submissions of the identical approved payload, requiring independently server-generated and correctly-attributed audit metadata on each resulting record, without requiring the two records' creator identity or timestamps to differ. **§6b.2 excludes `effective_at`, activation, scheduling, and current/active-configuration semantics entirely.** **§6b.4 discloses, rather than resolves, a real limitation**: this repository has no migration-owner/runtime-role database separation, so the append-only triggers protect the application's own code path, not a privileged direct-database actor who disables them first. No existing approved value, retention/idempotency/budget policy, `CMS-PO-023` §4a prerequisite, or the Phase 2A internal-wiring carve-out is affected. This revision records the Product Owner's approved authorization wording only — it does not itself perform or further authorize Stage 1 implementation, runtime configuration selection/enforcement, accounting integration, Gemini adapter changes, Option D integration, model selection/approval, external inference, learner-data transmission, feature-flag activation, learner-facing exposure, or deployment/release. No application source code, migration, test, environment file, or infrastructure setting was modified by this revision. |

# CMS-PO-021 — Product Owner Decision Record
## Global AI Tutor CMS Configuration (Scope, Limits, Budget, Cost Controls) and Proposed Privacy Revision

**Decision ID:** CMS-PO-021 (new top-level decision; not a reuse of any existing ID, and not filed as a sub-ID under `CMS-PO-017`, `CMS-PO-018-STAGE3-*`, `CMS-PO-019`, or `CMS-PO-020`).
**Status:** Mixed — see §3 (APPROVED) and §4 (PROPOSED / NOT APPROVED) separately. This record does not carry a single overall status; each decision item below carries its own.
**Scope:** The CMS-configurable operating parameters of the ACOS AI Tutor (token limits, request limits, budget, cost-reservation, and currency-conversion controls) for Architecture Option D (`CMS-PO-019`, active per `CMS-PO-020`), plus a separately tracked, unapproved privacy-revision proposal and two open questions. Does not touch any other initiative.
**Implementation authorization:** This record does **not** authorize Task E implementation, real Gemini provider calls, live learner data processing, learner-facing feature activation, or production deployment or release. See §7.
**Approval date (§3 items only):** 2026-11-24.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no centralized "PO Decision Register" file exists anywhere in `requirement/`. The repository's actual convention, confirmed by direct inspection of `CMS-PO-017` through `CMS-PO-020`, is a per-document "naming/duplication check" paragraph, not a single register file. Performing the equivalent check here: all top-level `CMS-PO-NNN` files in `requirement/` were enumerated directly; the highest in use is `CMS-PO-020`. `CMS-PO-021` is confirmed free and is not reserved anywhere in `requirement/`. This record is filed as a new top-level decision, not a sub-ID, because it establishes platform-wide CMS configuration scope and budget/cost controls — a weight-class matching `CMS-PO-017`'s own "Usage Limits and AI Spend Ceiling" record, not a single task's implementation detail.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch, reinterpret, reopen, or supersede: Privacy Option B (`CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`, including its §11 amendment), Architecture Option B (`CMS-PO-018`), Architecture Option D (`CMS-PO-019`, active per `CMS-PO-020`), Integration Strategy Option D (`CMS-PO-017`), or Retrieval Technology Option C (`CMS-PO-017`) — none is edited by this record. **§3 of this record resolves specific open numeric/behavioral items that `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13 listed as undecided (items 8 and 9) and reframes existing values (`CMS-PO-017-DEC-004`'s ₹500 ceiling) as CMS-configurable, without changing their approved numeric value.** **§3.2's daily-request-limit value does supersede `CMS-PO-017-DEC-003`'s previously approved 20/day figure — see §3.2a and §6 OQ-1 (RESOLVED, 2026-11-24) for exactly what is and is not changed by that supersession, and `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §13 for the corresponding additive cross-reference recorded in that file.**

**v1.1 update banner (2026-11-24):** OQ-1 is resolved by explicit Product Owner decision — see §3.2, §3.2a, §6, and the revision history at §10. OQ-2 remains open and unresolved. The §4 privacy proposal remains PROPOSED / NOT APPROVED, unchanged.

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

## 5. Open Question — Learner-Facing Sensitive-Data Warning (Not a Decision)

The learner-facing warning asking users not to enter passwords, financial credentials, or highly sensitive personal information has **not** yet received explicit Product Owner approval. It is recorded here as an **open question (OQ-2, see §6)**, not as a decision, approved or otherwise. No existing governance record approves specific warning copy of this kind; `CMS-PO-017` §11.4's "Learner disclosure & transparency" row addresses disclosure that a question is sent to an external provider, not a warning against entering specific categories of sensitive data, and `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §7.6 addresses the rejection message for already-detected Category 1 patterns, not a preventive warning shown before submission. Neither constitutes approval of the warning described here.

---

## 6. Product Owner Questions

### 6.1 Resolved

| Ref | Question | Resolution |
|---|---|---|
| **OQ-1** — *RESOLVED 2026-11-24* | Does the 50 accepted-requests-per-learner-per-day default in §3.2 supersede/amend `CMS-PO-017-DEC-003`'s approved 20-questions-per-user-per-day limit, or are these two different controls that should coexist? | **Resolved: supersedes.** The Product Owner has explicitly approved the 50/day value as the new daily accepted-request limit, superseding `CMS-PO-017-DEC-003`'s 20/day value for the numeric limit only. See §3.2 and §3.2a for the full resolution, what is preserved unchanged, and the cross-reference recorded in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §13. |

### 6.2 Open

| Ref | Question | Why it is open |
|---|---|---|
| **OQ-2** | Is the learner-facing warning against entering passwords, financial credentials, or highly sensitive personal information approved, and if so, with what exact copy? | Per §5 — not yet approved by the Product Owner; recorded here as open, not decided. This record does not resolve OQ-2. |

---

## 7. Authorization Boundaries (Explicit Restatement)

Recording the decisions in §3, and the proposal in §4, does **not** authorize:

- Task E implementation.
- Real Gemini provider calls.
- Live learner data processing.
- Learner-facing feature activation.
- Production deployment or release.

Existing privacy and operational gates remain effective, specifically and without limitation: Privacy Option B's §3 prohibition (as narrowed only by the §11.5 three-field carve-out) on real learner questions reaching an external provider; `CMS-PO-017` §11.6's seven conditions precedent (none of which this record satisfies); and `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §11's gate table (conditions 2, 4, 5, 6, 7b, 7c remain fully open; this record does not change any gate's status).

This record authorizes only: (a) the exact CMS-configuration values and principles listed in §3, as Product Owner decisions governing what a future, separately authorized implementation must configure and enforce; and (b) recording, as explicitly unapproved, the sensitive-input-screening revision direction in §4 and the open questions in §5/§6. Nothing else.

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
- **Records as explicitly unapproved:** the sensitive-input-screening-removal proposal (§4) and the learner-facing sensitive-data warning (§5), both pending further Product Owner (and, for §4, Legal/Compliance) decision.
- **Leaves fully controlling and unaffected:** Privacy Option B's §3 prohibition and §11.5–§11.8 conditions/boundaries; Architecture Option D (`CMS-PO-019`) and its active-direction status (`CMS-PO-020`); `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §7's current deterministic-screening design recommendation (neither approved nor withdrawn by this record) and its §11 gate table.

---

## 10. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-24 | Initial record. §3 approved Global AI Tutor CMS Configuration decisions (scope, daily request limit default, monthly budget, max output tokens, max cost reservation, USD/INR conversion, timeout/uncertain-cost liability). §4 proposed/not-approved sensitive-input screening revision. §5 open question on the learner-facing sensitive-data warning. §6 consolidates OQ-1 (daily-limit conflict with `CMS-PO-017-DEC-003`) and OQ-2 (warning copy approval). No existing decision record modified. |
| v1.1 | 2026-11-24 | **OQ-1 resolved.** §3.2 rewritten: 50 accepted-requests-per-learner-per-day is now explicitly approved as superseding `CMS-PO-017-DEC-003`'s 20/day value, with the full approved policy (CMS-configurable, shared platform-wide across Plus/Pro/Max, `Asia/Kolkata` reset unchanged, administrator-changeable subject to platform-defined safety constraints, server-side enforcement with atomic acceptance/idempotency/other mandatory controls not bypassable by CMS configuration, and an explicit disclaimer that this is an ACOS application limit, not a Gemini API quota guarantee). New §3.2a records exactly what is superseded and what is preserved unchanged (`CMS-PO-017-DEC-004`, the reset timezone, the question-counting policy, the idempotency requirement, atomic/server-side enforcement). §6 restructured into Resolved (OQ-1) and Open (OQ-2, unchanged) subsections. §9 updated to describe the supersession instead of an unresolved conflict. Companion additive cross-reference recorded in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` §13 (that file's §§1–12 are preserved unchanged, per task instruction not to rewrite history). §4 (privacy proposal, PROPOSED/NOT APPROVED) and §5/OQ-2 (learner-facing sensitive-data warning) are unchanged by this revision. No implementation, inference, route-integration, or learner-exposure authorization is introduced by this revision. |

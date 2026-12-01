# ACOS Stage 3 AI Tutor — Incident-Handling Procedure (Proposed, V1)

**Document version: v1.5 (2026-11-29). Status: PROPOSED — NOT APPROVED** — unchanged by this revision; see §13 for what changed. This is a draft procedure prepared for Security, Legal/Compliance, and Product Owner review. No part of it is adopted, effective, or operational until each is explicitly approved by the roles named in §3; many roles, deadlines, and capabilities below are deliberately marked **OPEN / TO BE CONFIRMED** rather than assumed. This revision does not approve or operationalize the procedure.

**Naming/duplication check performed first:** no file matching `*INCIDENT*` exists anywhere in `requirement/` prior to this document. This is a new document, not a decision record in the `CMS-PO-NNN` numbering series — consistent with this repository's own convention (see `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13a's explicit note that unapproved items are never assigned a `CMS-PO` ID) of reserving that series for Product-Owner-recorded decisions. This document is a procedure *proposal*; it becomes operative only if and when the roles in §3 approve it, at which point a separate governance record may formally adopt it.

---

## 0. Authority and Governance Boundaries (Read First)

This document:

- **Does not amend or supersede `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`. `CMS-PO-017` remains the controlling privacy decision.**
- **Does not make `CMS_PO_022_SENSITIVE_INPUT_SCREENING_REMOVAL_PRIVACY_PROPOSAL_PO_DECISION.md`'s privacy-policy amendment effective.** That amendment remains **PROPOSED / NOT EFFECTIVE**. `CMS-PO-022` §3a's V1 *product direction* (icon warning, no acknowledgement, three-field payload) is approved product design — this document assumes that design for the purpose of describing incident scenarios, but approving this procedure does not itself authorize removing sensitive-input screening.
- **Does not authorize** removing sensitive-input screening, Gemini integration, live inference, learner-facing exposure, or production release. Those remain gated exactly as every prior record in this research line (`CMS-PO-017` §11.8, `CMS-PO-019` §12, `CMS-PO-020` §9, `CMS-PO-021` §7, `CMS-PO-022` §7) already states.
- **Claims no operational capability that was not directly verified in this repository.** Every capability below is marked either **VERIFIED (exists in code today)** or **OPEN / TO BE CONFIRMED (does not exist, or existence/ownership is unknown)**. See §1 for what was checked and found.
- **Treats the detailed DPA review and detailed provider-retention review as DEFERRED, not WAIVED** — consistent with the standing direction recorded in the prior assessment turn. Nothing in this document resolves either.
- **Response targets in the §5 severity classification and response-target table are PROPOSED only — not legal deadlines, not contractual SLAs, not commitments Google has made.** None is adopted until Legal/Compliance and the Product Owner approve it.

---

## 1. Evidence Base — What Was Verified Before Drafting

Read/checked before drafting (this session, not assumed from the prior read-only assessment alone):

- `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` §3, §11.3 (verified Gemini terms citations), §11.4 (incident handling listed as "Gap — unresolved"), §11.6 condition 4 (incident procedure as a condition precedent), §11.7.
- `CMS_PO_018_STAGE3_WS2_PRIVACY_DECISION_REVIEW_PACKAGE.md` §5/§67/§79 — recommended a one-line disablement commitment "now rather than inventing one under incident pressure"; **never adopted**.
- `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md` and `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` — existing fail-closed budget/reservation and 30-day answer-retention/idempotency design, reused unmodified by every later record.
- `CMS_PO_021_GLOBAL_AI_TUTOR_CMS_CONFIGURATION_PO_DECISION.md` §3.7 (timeout/uncertain-cost liability — retain full reservation, never assume zero) and §5/§3a-cross-reference (V1 warning, informational only, not legal consent).
- `CMS_PO_022_SENSITIVE_INPUT_SCREENING_REMOVAL_PRIVACY_PROPOSAL_PO_DECISION.md` §3a (V1 approved direction), §5/§6 (PROPOSED/NOT EFFECTIVE; seven Legal/Compliance items, all still open).
- `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §7 (current sensitive-input design, deterministic screen retained in code), §7.9 (incident handling explicitly out of scope), §8.2/§8.3 (the `recoverStaleProcessingRequests`/`redactExpiredAnswers` operational gaps — see below).
- **Code, re-verified this session (not assumed from memory):**
  - `packages/config/src/env.ts:259` and `apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts:223` — **`AI_TUTOR_INTERNAL_ENABLED` is a VERIFIED, existing, server-side kill switch.** Confirmed by the route's own comment: an independent security review (finding I-1) required this flag to gate whether the route is *reachable at all*, not merely whether the UI shows it — checked before rate limiting, accounting, or retrieval, and collapsed into the route's existing uniform 404 response. Setting it to `false` and redeploying disables the entire AI Tutor route, and therefore any current or future Gemini call made through it. **This is today's only verified kill-switch mechanism — it requires an environment-variable change and redeploy; no faster, no-redeploy runtime toggle was found.**
  - `packages/core-tutoring/src/sensitiveInputScreen.ts` — the deterministic Category-1 screen is present and wired into the (not-route-wired) Option D pipeline; unchanged, unremoved.
  - `apps/worker/src/staleProcessingRecovery/` and `apps/worker/src/answerRetention/` — both have poll-loop wiring **invoked from `apps/worker/src/index.ts`** (repository/code evidence only; production-deployment confirmation was not available in this task).
  - A repository-wide search for data-subject-rights handling (`data subject`, `erasure`, `GDPR`, etc.) in `packages/`/`apps/` found **no code implementing any DSR process** — confirms §6 below is entirely OPEN.
  - A repository-wide search for any other feature-flag/kill-switch pattern beyond `AI_TUTOR_INTERNAL_ENABLED` found none specific to Gemini processing alone.

**Not re-verified in this task** (relied on the prior session's direct fetches, same working session, no time elapsed that would change them): the live Google Gemini API terms and logs-policy pages (`aistudio.google.com/docs/terms`, effective 2026-03-23; `aistudio.google.com/docs/logs-policy`), both fetched 2026-11-26 — confirming no breach-notification/SLA commitment exists on Google's side, and an undefined abuse-monitoring retention window.

**Shared Gemini project, separate API keys (v1.5 — records formal architecture approval; see §13 for the exact prior wording):** the architecture is: shared Google Cloud project `gen-lang-client-0113422198` (v1.3 and earlier stated `acos-515915`, which the Product Owner confirmed, 2026-11-29, was incorrect — see §13); Client Finder continues using `GEMINI_API_KEY`; AI Tutor uses a new, separate `AI_TUTOR_GEMINI_API_KEY`, which the Product Owner has confirmed (2026-11-29) has already been created within `gen-lang-client-0113422198` (still confirmed by repository search not to be wired into any code, env file, or configuration anywhere in this repository today). Sharing a project is not the same as sharing a key — rotating one key does not require rotating the other. **This architecture is now an approved decision, `CMS-PO-023` (2026-11-29, see `CMS_PO_023_AI_TUTOR_CREDENTIAL_ARCHITECTURE_PO_DECISION.md`), superseding the prior PROPOSED/PENDING status of `CMS_STAGE3_AI_TUTOR_CREDENTIAL_ARCHITECTURE_RESOLUTION_PROPOSAL.md` for the architecture itself.** Approval is architecture-only — it does not independently re-verify `gen-lang-client-0113422198`'s billing/Console status beyond the Product-Owner statement already recorded in that proposal's §4.3 (which distinguishes PO-evidenced Paid Service eligibility from not-reverified current active status), and it does not approve, or change the status of, this incident-handling procedure itself, which remains **PROPOSED — NOT APPROVED** (§3). Consistent with `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §5.1/§13 item 2's own recommendation for a distinct env var. **What this document still does not claim:** that AI Tutor is already making any Gemini API call — confirmed unchanged in code (§4.D.2 below; `route.ts` wires only `DeterministicFake*` generators, no AI Tutor file reads any Gemini credential) — **nor does the key's creation constitute, or get treated as, authorization for any such call.**

---

## 2. Purpose and Scope

**Purpose:** provide a proposed, repeatable procedure for detecting, classifying, containing, and closing incidents involving ACOS AI Tutor's handling of learner questions and its (currently not-live) use of a third-party AI provider (Google Gemini), for whenever any such processing is separately authorized.

**In scope (incident classification — §4.A):**

1. Unauthorized disclosure of learner questions or personal information.
2. Accidental transmission of sensitive information (e.g., a learner's free-text disclosure the deterministic screen did not catch, or — if the `CMS-PO-022` privacy amendment is ever made effective — any sensitive content sent because no screen exists).
3. Unauthorized access or credential compromise (the Gemini API key, or any future Tutor-specific credential).
4. Incorrect Gemini payload or violation of the approved three-field boundary (`{ question, courseName, topicName }` — `CMS-PO-017` §11.5, `CMS-PO-019` §6).
5. Provider-side incidents or suspected misuse (a Gemini-side breach, policy violation, or anomalous behavior).
6. Retention, deletion, and data-subject-rights failures (e.g., the answer-retention poll loop failing silently; a learner DSR request with no defined handling path).
7. Budget abuse or unexpected provider activity where relevant to security (e.g., a reservation/reconciliation failure leaving a request stuck `PROCESSING` indefinitely).

**Out of scope:** this document does not cover incidents unrelated to AI Tutor or third-party AI processing (e.g., unrelated payment, auth, or infrastructure incidents), which are presumably covered by the organization's general incident procedures — **existence and content of any such general procedure was not verified in this task; OPEN.**

---

## 3. Status and Authority

| Field | Value |
|---|---|
| Status | **PROPOSED — NOT APPROVED** |
| Document owner (drafting) | This task (governance-document drafting only) |
| Approval required from | Security/Privacy owner, Legal/Compliance, Product Owner — **named individuals: OPEN / TO BE CONFIRMED** |
| Supersedes | Nothing — no prior incident procedure exists anywhere in this repository (confirmed §1) |
| Governing privacy decision | `CMS-PO-017` (controlling, unchanged) |
| Related, not superseded | `CMS-PO-018` WS2 package §79 (recommendation never adopted), `CMS-PO-021`, `CMS-PO-022` |

---

## 4. Procedure

### A. Scope and Incident Classification

See §2 above for the seven in-scope categories. Each maps to a severity band in §5's matrix.

### B. Detection and Reporting

**How incidents may be detected (proposed, not all verified as currently monitored):**

- Automated: budget-ceiling fail-closed rejection firing unexpectedly often (existing mechanism, `CMS-PO-017-DEC-004`/`CMS-PO-021` §3.7 — the ledger itself is verified in code; whether an *alert* fires on this event is **OPEN / TO BE CONFIRMED**, not verified).
- Automated: a spike in `SENSITIVE_INPUT_REJECTED` pipeline events (the event type exists in code — `generalKnowledgePipeline.ts`'s `GeneralKnowledgePipelineEvent` — but no consumer/alerting on it was found; **OPEN**).
- Automated: stuck-`PROCESSING` rows recovered by `recoverStaleProcessingRequests` (poll loop verified wired — §1) at a rate suggesting a systemic failure, not isolated incidents — **alerting on this rate: OPEN.**
- Manual: a learner report, a support escalation, or a Security/Legal-initiated review.
- Manual: a Google-side notification — **given Google's own terms provide no notification commitment (§1), this cannot be relied upon as a detection path; treat its absence as the default case, not the exception.**

**Internal reporting channel:** **OPEN / TO BE CONFIRMED** — no existing incident-reporting channel for this feature was found or is proposed here as more than a placeholder. Proposed interim: whoever detects a suspected incident notifies the Incident Owner (§4.C) directly; a durable channel (ticketing system, on-call alert, etc.) is an operational decision outside this document's scope.

**Minimum information to record at first report:**
- Date/time detected (and, if different, date/time of suspected occurrence).
- Detection source (automated signal name, or manual reporter).
- Affected scope, to the extent known: how many learners/requests, which time window.
- **Never** the raw content of a learner's question or any sensitive data itself, in the general incident record's summary fields — per the existing "no raw question text beyond the 30-day answer lifecycle" principle (`CMS-PO-017` §11.4). This separation is deliberate and is not to be collapsed: the general incident record (§4.G) stays content-free; any raw content inspection is confined to the narrower evidence-access path in §4.D.4, which has its own, stricter access rules.

**Handling of suspected incidents where facts are incomplete:** classify provisionally at the *higher* of the plausible severities (fail closed on classification, mirroring the existing fail-closed accounting principle) and escalate at that level until facts narrow the classification down — never wait for full certainty before escalating.

### C. Ownership and Responsibilities (Proposed Roles — Not Named Individuals)

| Role | Proposed responsibility | Assigned to |
|---|---|---|
| Incident Owner | Owns the incident end-to-end: coordinates response, tracks the record (§4.G), decides when to close | **OPEN / TO BE CONFIRMED** |
| **Emergency Shutdown Authority (new in v1.1)** | May **immediately** authorize disabling AI Tutor (`AI_TUTOR_INTERNAL_ENABLED=false` + redeploy — the existing mechanism, §1/§4.D; no faster runtime toggle exists or is proposed) during a suspected serious incident, **without waiting for prior Product Owner approval.** Does not replace Product Owner approval for *re-enablement* (§4.D.6) | **OPEN / TO BE CONFIRMED** — may or may not be the same individual(s) as Incident Owner; not decided here |
| Engineering/Technical Responder | Executes containment actions (§4.D): flag toggle, credential rotation, isolation | **OPEN / TO BE CONFIRMED** |
| Security/Privacy Owner | Assesses scope/severity, determines whether sensitive data was exposed, leads root-cause analysis | **OPEN / TO BE CONFIRMED** |
| Legal/Compliance | Determines external reporting obligations, data-subject-rights obligations, and whether/what to tell learners | **OPEN / TO BE CONFIRMED** |
| Product Owner | Approves re-enablement after containment; approves any product-facing change arising from the incident | **OPEN / TO BE CONFIRMED** |
| Communications / Learner Notification | Drafts and sends any learner-facing communication, only after Legal/Compliance approval | **OPEN / TO BE CONFIRMED** |

**No employee names are assigned above, and none should be inferred.** This table proposes role *functions* only.

### D. Containment and Response

**Containment is risk-based, not severity-gated.** Immediate containment (disabling the feature per item 1 below) may be warranted at **any** severity level where the facts known at the time indicate real risk — it is not reserved for Severity 1–2, and Severity 3–4 classification does **not** mean containment must wait for investigation to finish. Severity 1–2 incidents require immediate containment **by default** (§4.C); for Severity 3–4, a responder may still contain immediately if their risk assessment warrants it, and is not required to investigate first. See §5 and §7 for how this is reflected in the severity table and workflow.

1. **Authority and process to disable Gemini processing.** **VERIFIED existing mechanism:** set `AI_TUTOR_INTERNAL_ENABLED=false` and redeploy — this disables the entire `/ask` route server-side (§1), and therefore any Gemini processing reachable through it, current or future. **Who holds authority to make this call, and the exact redeploy mechanism/turnaround time, are OPEN / TO BE CONFIRMED.** A faster, no-redeploy runtime toggle (e.g., a database-backed flag) does **not** currently exist and is **not authorized by this revision** — if operationally required, this remains a **proposed implementation dependency** (§9 item 4), not something this document builds, assumes exists, or authorizes building.
   - **Emergency shutdown authority (proposed, new in v1.1):** for a suspected serious incident, the proposed **Emergency Shutdown Authority** role (§4.C) may invoke this mechanism **immediately, without waiting for prior Product Owner approval.** Product Owner approval is required for *re-enablement* (§4.D.6 below), not for the initial emergency disable. **Which individual(s) hold this role is OPEN / TO BE CONFIRMED** — this proposes the authority's existence and scope, not an assignment.
2. **Credential revocation and rotation.** No Tutor-specific Gemini credential or project exists in the running code today — confirmed: `route.ts` wires only `DeterministicFake*` generators, and no file under `packages/core-tutoring` reads any Gemini credential. The one `GEMINI_API_KEY` that exists in this repository is consumed today only by the Client Finder research/discovery feature (`packages/core-research`, `apps/worker/src/searchWorker/worker.ts`).

   **Per `CMS-PO-023` (approved architecture decision, 2026-11-29; see `CMS_STAGE3_AI_TUTOR_CREDENTIAL_ARCHITECTURE_RESOLUTION_PROPOSAL.md` for the underlying proposal it adopts), the planned AI Tutor integration shares the project (`gen-lang-client-0113422198`) but uses its own separate key, `AI_TUTOR_GEMINI_API_KEY`** — not the existing `GEMINI_API_KEY`. This does not mean AI Tutor is currently calling Gemini — it is not, per the code evidence above — only that, per this now-approved architecture, a future, separately authorized Tutor integration would use a distinct key within the shared project, not reuse Client Finder's key. The existing key's project/billing status, and `AI_TUTOR_GEMINI_API_KEY`'s existence, have Product-Owner-supplied evidentiary support (not this session's own Console check) — see that proposal's §4.3; neither key's billing/quota/eligibility status has been independently re-verified by this session, and `AI_TUTOR_GEMINI_API_KEY`'s creation is not treated as authorization for its use (`CMS-PO-023` §5).

   **Consequence for this section, if the shared-*project*, separate-*key* direction governs:** rotating the **project's** billing/access configuration (e.g., the Cloud Billing account itself) could still affect both products, since both keys live in `gen-lang-client-0113422198` — but rotating **either key individually** would, by design, affect only its own consumer: rotating `AI_TUTOR_GEMINI_API_KEY` would not require touching `GEMINI_API_KEY` or Client Finder, and vice versa. The points below still apply at the project level and for any project-wide configuration change, as proposed requirements — **none of which is built or verified to exist today:**
   - **Impact assessment** before rotation: identify every consumer of the credential (today: Client Finder's research/discovery worker; in future, potentially AI Tutor) and the effect of rotation on each.
   - **Coordinated rotation**: the new credential must be deployed to every consumer's configuration (`.env`/secrets store) in a single coordinated change, not staggered in a way that leaves one consumer on a revoked key.
   - **Verification of dependent services** after rotation: confirm Client Finder's research/discovery functionality still works with the new credential before considering rotation complete; confirm the same for AI Tutor once/if it is ever live.
   - **Controlled recovery**: a rollback path (e.g., a still-valid prior credential) in case the new credential fails verification for any consumer.

   **No automated or expedited rotation tooling, impact-assessment checklist, or coordination mechanism was found in this repository; this is a standard manual operational process, not a built capability.**
3. **Isolation of affected functionality.** If the incident is scoped to a sub-part of the feature (e.g., only the Option D pipeline, were it ever wired live) rather than the whole route, isolating just that part has **no verified mechanism** beyond the single route-wide flag in item 1 — **OPEN**, a possible future refinement, not assumed to exist.
4. **Preservation of relevant evidence.** Proposed: snapshot (not screenshot/export containing raw sensitive content) the relevant `tutoring_requests` rows' metadata (timestamps, status, idempotency keys — never the `answer_text`/question content itself, per the existing minimal-logging principle) and any pipeline-event records, before any remediation that could alter them. **A formal evidence-preservation procedure/tooling does not currently exist; OPEN.**

   **Access, audit, and disposal — all proposed, none currently built or verified to exist:**
   - **Who may access incident evidence:** proposed — limited to the Incident Owner, Engineering/Technical Responder, and Security/Privacy Owner (§4.C) for the specific incident they are working; Legal/Compliance on request. **Exact access-control mechanism to enforce this: OPEN / TO BE CONFIRMED** — no existing tooling for scoping evidence access was found.
   - **Least-privilege access:** proposed principle — access is granted per-incident, not standing, and only to the data needed for that incident. **No current mechanism verified to enforce this; OPEN.**
   - **Access audit trail:** proposed — every access to raw evidence (especially anything containing question content) should itself be logged (who, when, what was accessed). **No existing audit-trail capability for this was found in the repository; this document does not claim one exists.**
   - **Avoidance of raw learner question content in general incident records:** restated from §4.B above — the general incident register (§4.G) never carries raw content; only the narrower evidence-access path here may, and only under the access controls above.
   - **Evidence retention and disposal:** **ownership of deciding retention duration and disposal method is OPEN and must be confirmed jointly by Security/Privacy and Legal/Compliance** — this document does not invent a retention period or assume one follows automatically from the existing 30-day answer-retention policy (`CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`), which governs ordinary answer content, not incident evidence specifically.
5. **Investigation and root-cause analysis.** Security/Privacy Owner leads; Engineering supports. No existing incident-investigation runbook was found; this document does not create one beyond the steps listed here.
6. **Recovery and controlled re-enablement.** Re-enabling (`AI_TUTOR_INTERNAL_ENABLED=true` again) is proposed to require **all six** of the following, as proposed governance requirements — **none of these is an existing automated control; the flag itself has no approval workflow attached to its toggle today, it is a plain env var, and this list does not claim otherwise:**
   1. Root cause identified.
   2. Containment verified effective.
   3. Engineering confirms technical readiness.
   4. Security/Privacy confirms the residual risk is acceptable.
   5. Product Owner approves re-enablement.
   6. Legal/Compliance confirms there are no outstanding obligations (e.g., an unresolved external reporting duty, §4.E) that prevent re-enablement.

   Enforcing this as an actual gate (rather than a documented expectation) would require building an approval workflow around the flag toggle — **not built, not authorized by this document; proposed implementation dependency (§9).**

### E. Notification and Escalation

- **Internal escalation:** per §4.B/§4.C — Incident Owner notifies Security/Privacy Owner and Legal/Compliance immediately on classification at Severity 1–2 (§5); Product Owner notified for all severities.
- **External reporting obligations:** **Legal/Compliance determines whether any statutory or contractual external-reporting obligation applies.** This document does **not** invent a reporting deadline — none is assumed, and any specific statutory timeframe (e.g., a data-protection-authority notification window) must be confirmed by Legal/Compliance at the time of an actual incident, not assumed from this document.
- **Learner notification:** decision and approval rest with Legal/Compliance and Product Owner jointly; Communications drafts only after that approval (§4.C). No learner-notification template exists today; drafting one is future work, not produced here.
- **Provider escalation:** Google's own terms (verified §1) provide **no stated support/escalation path or SLA** for incident response. Proposed interim: escalate through whatever standard Google Cloud support channel the organization's existing Cloud account provides — **the existence and tier of that support channel is OPEN / TO BE CONFIRMED**, not assumed.
- **Absence of a confirmed provider notification SLA:** treated as the default operating assumption, not an edge case — this procedure assumes Google will **not** proactively notify ACOS of a provider-side incident, and that any provider-side detection must come from ACOS's own monitoring (itself largely OPEN, per §4.B) or a learner/public report.

### F. Data-Subject Rights

- **Intake and ownership:** **OPEN / TO BE CONFIRMED.** No existing process, form, or ownership assignment for a learner's access/correction/deletion request concerning AI Tutor data was found in this repository.
- **Applicable requests:** access, correction, deletion — proposed as the baseline set; which specific rights apply depends on the still-undetermined lawful basis (`CMS-PO-022` §6 item 2, open) and jurisdiction, neither resolved here.
- **Legal/Compliance pre-deletion review (proposed, new in v1.1):** before any ACOS-side record is deleted or changed in response to a data-subject request, **Legal/Compliance must review for:** (a) conflicting retention obligations (e.g., financial or audit-record retention requirements not yet inventoried in this document), (b) any active legal hold, and (c) whether the record is needed as evidence for an open incident investigation (§4.D.4/§4.G). If any of these applies, the request is not actioned by deletion alone until Legal/Compliance resolves the conflict — **this is a proposed governance requirement, not an existing automated control; no such review workflow currently exists in code.**
- **Coordination between ACOS records and provider-side data:** ACOS-side, the existing 30-day answer-retention and permanent de-identified idempotency record (`CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`) are the only verified retention mechanisms. Provider-side, Google's own terms (§1) describe only automatic log expiry (55-day default, no manual deletion) — **ACOS has no verified mechanism to force earlier provider-side deletion on a learner's request, and this document does not claim one exists or is available.** This gap is explicitly disclosed, not minimized. The distinction between what ACOS can action (its own records) and what it cannot (provider-side data) is preserved throughout this section and is not to be conflated.
- **Handling where provider-side deletion is unavailable or unconfirmed:** proposed default: record the request, action everything within ACOS's own control (delete/redact ACOS-side records per existing retention mechanisms), and disclose to the learner (via Legal/Compliance-approved language) that provider-side deletion cannot be independently confirmed — **exact disclosure language: OPEN.**
- **Evidence and closure records:** every DSR request and its resolution should be logged in the incident/DSR register (§4.G) — **a dedicated DSR register distinct from the general incident register does not currently exist; proposed, not built.**

### G. Incident Records and Post-Incident Review

- **Incident register:** proposed fields — incident ID, detection date/time, classification/severity, affected scope (counts, not content), roles engaged, containment actions taken and when, root cause, closure date, corrective actions with owners. **No such register currently exists; this is a proposed data structure, not an implemented one.**
- **Timeline and evidence:** a chronological record of every action taken, cross-referenced to the evidence preserved under §4.D.4.
- **Decisions and approvals:** every containment, re-enablement, and notification decision recorded with who approved it and when (role, not necessarily name, consistent with §4.C's role-only framing unless the organization decides otherwise).
- **Corrective actions and owners:** tracked to closure; an open corrective action blocks incident closure (proposed rule).
- **Closure criteria:** root cause identified and addressed (or explicitly accepted as a residual risk by Security/Privacy Owner and Product Owner), all corrective actions closed or explicitly deferred with owner and date, and Legal/Compliance confirms no outstanding external obligation.
- **Lessons learned:** a brief post-incident note feeding back into this procedure's own revision history (§8) — proposed practice, not yet exercised since no incident has occurred under this (unapproved) procedure.

---

## 5. Severity Classification Matrix (Table 1 — Proposed)

| Severity | Description | Example (from §2's categories) | Proposed initial response target* |
|---|---|---|---|
| **1 — Critical** | Confirmed or highly likely exposure of sensitive personal information (passwords, financial credentials) to the provider or a third party; confirmed credential compromise | Category 2/3: accidental sensitive transmission with confirmed PII; credential compromise | Acknowledge **PROPOSED <1 hour**; Incident Owner + Security engaged **PROPOSED <2 hours** |
| **2 — High** | Suspected but unconfirmed sensitive-data exposure; payload-boundary violation (more than the three approved fields sent); provider-side incident affecting ACOS data | Category 4: payload violation; Category 5: provider-side incident | Acknowledge **PROPOSED <4 hours** |
| **3 — Medium** | Retention/deletion failure (e.g., retention poll loop found not running) with no confirmed data exposure; budget anomaly with security relevance | Category 6/7 | Acknowledge **PROPOSED <1 business day** |
| **4 — Low** | Isolated, contained anomaly with no learner-data implication (e.g., a single stuck-`PROCESSING` row recovered automatically) | Operational noise within existing fail-closed design | **OPEN / TO BE CONFIRMED** — no organizational SLA is assumed. Proposed interim practice: logged and reviewed at the next scheduled operational review; the review cadence itself is also OPEN / TO BE CONFIRMED, not an existing capability |

*Every target in this column is **PROPOSED**, pending Legal/Compliance and Product Owner approval — not a contractual or statutory deadline. Severity 4's target is additionally left explicitly OPEN rather than given even a proposed numeric figure, since no basis for one exists in this repository.

**Note on containment vs. severity (added v1.1):** this table's "response target" column describes *acknowledgement/review* timing, not containment authority. Per §4.D, containment is risk-based and may occur at any severity immediately if warranted — a Severity 3–4 classification does not mean containment waits for the response target above to elapse, or for investigation to conclude.

## 6. Incident Response and Escalation Responsibility Matrix (Table 2 — Proposed)

| Action | Incident Owner | **Emergency Shutdown Authority** | Eng. Responder | Security/Privacy | Legal/Compliance | Product Owner | Communications |
|---|---|---|---|---|---|---|---|
| Detect & classify | Confirms | — | Supports | Advises | — | Informed | — |
| **Emergency contain (flag disable, any severity, risk-based — §4.D)** | Informed | **Approves — no prior PO approval required** | Executes | Advises | — | Informed | — |
| Root-cause analysis | Tracks | — | Supports | Leads | Informed | Informed | — |
| External reporting decision | — | — | — | Advises | **Decides** | Informed | — |
| Learner notification decision | — | — | — | Advises | **Decides (joint)** | **Decides (joint)** | Drafts after approval |
| **Re-enable feature (all six §4.D.6 conditions)** | Tracks | — | **Confirms technical readiness** | **Confirms residual risk acceptable** | **Confirms no outstanding obligations** | **Approves** | — |
| Close incident | **Decides** | — | — | Confirms | Confirms (no outstanding obligation) | Confirms | — |

All cells above are **proposed assignments of function**, not of named individuals (§4.C). The Emergency Shutdown Authority column may or may not be the same individual(s) as Incident Owner — not decided here (§4.C, new in v1.1).

## 7. Response Workflow with Decision Points (Table 3 — Proposed, Narrative)

1. **Detect** (§4.B) → 2. **Provisional classify at highest plausible severity** (§4.B) → 3. **Decision point (risk-based, not severity-gated):** does risk assessment indicate immediate containment is warranted *right now*, independent of severity label? Severity 1–2 incidents require immediate containment **by default**. A Severity 3–4 classification does **not** require waiting for investigation to finish before containing — a responder may contain immediately if the facts warrant it, using the Emergency Shutdown Authority (§4.C/§4.D) where a suspected serious incident calls for it, without needing prior Product Owner approval for this step. → 4. **Contain** (§4.D) if decided, at any point this becomes warranted — not only at this step → 5. **Investigate / root cause** (§4.D.5), proceeding in parallel with containment where containment has already occurred → 6. **Decision point:** does Legal/Compliance identify an external reporting or learner-notification obligation? If yes: escalate per §4.E before any public-facing action. → 7. **Corrective action** → 8. **Decision point:** are all six re-enablement conditions in §4.D.6 satisfied (root cause, containment verified, Engineering readiness, Security/Privacy residual-risk acceptance, Product Owner approval, Legal/Compliance no-outstanding-obligations confirmation)? If no, do not re-enable — return to step 5. If yes: → 9. **Re-enable per §4.D.6** → 10. **Record and close** (§4.G).

## 8. Notification Decision Matrix (Table 4 — Proposed)

| Question | If YES | If NO / UNKNOWN |
|---|---|---|
| Is there confirmed or likely exposure of a learner's sensitive personal information? | Legal/Compliance evaluates external reporting obligation (§4.E) | Continue internal investigation; re-evaluate as facts develop |
| Does applicable law require notifying a regulator or data-protection authority? | **Legal/Compliance confirms exact obligation and deadline — not invented here** | No external regulatory notification proposed at this time |
| Does the incident warrant notifying affected learners? | Legal/Compliance + Product Owner approve; Communications drafts | No learner notification at this time; re-evaluate if facts change |
| Did the incident originate on Google's side? | Escalate via available Google Cloud support channel (existence/tier: OPEN) | Treat as ACOS-side; no provider escalation needed |

## 9. Open Dependencies and Approval Register (Table 5)

| # | Item | Status | Owner |
|---|---|---|---|
| 1 | Named individuals for every role in §4.C | OPEN / TO BE CONFIRMED | Product Owner / Security |
| 2 | Internal incident-reporting channel | OPEN / TO BE CONFIRMED | Security/Ops |
| 3 | Alerting on `SENSITIVE_INPUT_REJECTED` rate, budget-rejection rate, stale-recovery rate | OPEN — proposed implementation dependency, not built | Engineering |
| 4 | Faster (no-redeploy) kill-switch toggle, if required operationally | OPEN — proposed implementation dependency, not built; today's only verified mechanism is the env-var flag + redeploy | Engineering / Product Owner |
| 5 | Evidence-preservation tooling/procedure | OPEN — not built | Engineering / Security |
| 6 | DSR intake process and register | OPEN — not built | Legal/Compliance / Product Owner |
| 7 | Learner-notification template and disclosure language | OPEN — not drafted | Communications / Legal |
| 8 | Google Cloud support-channel existence/tier for provider escalation | OPEN / TO BE CONFIRMED | Engineering/Ops |
| 9 | Exact statutory/contractual external-reporting deadlines | OPEN — Legal/Compliance must confirm; not invented here | Legal/Compliance |
| 10 | DPA full-text review and detailed provider-retention review | **DEFERRED** (standing direction) — not waived | Legal/Compliance |
| 11 | This document's own approval by Security, Legal/Compliance, and Product Owner | OPEN — this document is PROPOSED only | All three |
| 12 | Emergency Shutdown Authority role assignment (new in v1.1, §4.C/§4.D) | OPEN / TO BE CONFIRMED | Product Owner / Security |
| 13 | Evidence access-control and audit-trail mechanism (§4.D.4) | OPEN — not built, no existing tooling found | Engineering / Security |
| 14 | Evidence retention duration and disposal method/ownership (§4.D.4) | OPEN — joint confirmation required; not inherited from the existing 30-day answer-retention policy | Security/Privacy / Legal/Compliance |
| 15 | Legal/Compliance pre-deletion review workflow for data-subject requests (§4.F) | OPEN — not built | Legal/Compliance |
| 16 | Engineering technical-readiness confirmation process for re-enablement (§4.D.6) | OPEN — proposed requirement, no existing checklist/process | Engineering |
| 17 | Severity 4 review cadence (§5) | OPEN / TO BE CONFIRMED — no organizational SLA assumed | Security/Ops |
| 18 | Env-var naming for the Tutor's Gemini credential vs. the engineering specification's own recommendation | **Resolved and approved under `CMS-PO-023`** (2026-11-29): `AI_TUTOR_GEMINI_API_KEY`, within project `gen-lang-client-0113422198`. The underlying Google Cloud key has already been created per Product-Owner confirmation. **Architecture approval only — not implementation; see `CMS_PO_023_AI_TUTOR_CREDENTIAL_ARCHITECTURE_PO_DECISION.md` §5. This procedure document's own approval (§12) is unaffected and remains separately pending.** | Engineering / Product Owner |
| 19 | Credential-rotation impact-assessment checklist and coordination mechanism across Client Finder and (future) AI Tutor consumers (§4.D.2) | OPEN — not built | Engineering/Ops |

---

## 10. Explicit Non-Authorizations (Restated)

Approving or adopting this procedure does **not**:

- Amend or supersede `CMS-PO-017`, which remains controlling.
- Make `CMS-PO-022`'s privacy-policy amendment effective.
- Authorize removing sensitive-input screening, Gemini integration, live inference, learner-facing exposure, or production release.
- Build any of the "OPEN — proposed implementation dependency" items in §9 — each requires its own separate implementation decision and authorization.
- Waive the deferred DPA/provider-retention reviews (item 10 above).

---

## 11. Open Questions (Consolidated)

See §9's full register. The three most load-bearing, in order: (a) who holds the roles in §4.C, (b) whether a faster kill-switch than env-var-plus-redeploy is operationally required, (c) what DSR process applies given no provider-side deletion mechanism exists.

## 12. Approval Checklist

- [ ] Security/Privacy Owner reviewed and approved
- [ ] Legal/Compliance reviewed and approved (including confirming whether any §9 item changes their seven-item `CMS-PO-022` assessment)
- [ ] Product Owner reviewed and approved
- [ ] All severity/response targets in §5 either approved as-is or revised, including Severity 4's explicitly OPEN target
- [ ] Role assignments in §4.C filled in with actual ownership (not names, unless the organization decides otherwise), **including the new Emergency Shutdown Authority role**
- [ ] Risk-based containment principle (§4.D/§5/§7) reviewed and approved — confirm Severity 3–4 incidents are not required to wait for investigation before containment
- [ ] All six §4.D.6 re-enablement conditions reviewed and approved as the governance gate (noting none is currently an automated control)
- [ ] Legal/Compliance pre-deletion review requirement for data-subject requests (§4.F) reviewed and approved
- [ ] Evidence access, least-privilege, audit-trail, and retention/disposal-ownership proposals (§4.D.4) reviewed and approved
- [ ] This document re-issued with an updated status line once any box above is checked

## 13. Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-27 | Initial proposed draft. Status PROPOSED / NOT APPROVED. Covers scope/classification (§4.A), detection/reporting (§4.B), proposed roles (§4.C), containment/response including the verified `AI_TUTOR_INTERNAL_ENABLED` kill switch (§4.D), notification/escalation with no invented statutory deadlines (§4.E), data-subject rights (§4.F), incident records (§4.G), and five required tables (§§5–9). No existing decision record (`CMS-PO-017`, `CMS-PO-018`, `CMS-PO-021`, `CMS-PO-022`, or the engineering specification) modified. |
| v1.1 | 2026-11-27 | Status remains PROPOSED — NOT APPROVED. Six revisions from review: **(A)** §4.D/§5/§7 clarified that containment is risk-based, not severity-gated — Severity 3–4 no longer implies "investigate before containing"; Severity 1–2 immediate containment preserved. **(B)** New proposed "Emergency Shutdown Authority" role (§4.C, §4.D, §6) may invoke the existing `AI_TUTOR_INTERNAL_ENABLED=false`+redeploy mechanism immediately for a suspected serious incident without prior Product Owner approval; role assignment left OPEN; no faster runtime toggle claimed or authorized. **(C)** §4.D.6 re-enablement expanded to six explicit proposed governance conditions (root cause, containment verified, Engineering readiness, Security/Privacy residual-risk acceptance, Product Owner approval, Legal/Compliance no-outstanding-obligations confirmation) — marked as proposed, not existing automated controls; §6 and §7 updated to match. **(D)** §4.F adds a proposed Legal/Compliance pre-deletion review (retention obligations, legal holds, investigation-evidence conflicts) before any data-subject-request deletion/change; ACOS-side vs. provider-side deletion distinction reinforced, provider-side deletion still not claimed available. **(E)** §4.B/§4.D.4 add proposed evidence-access scoping, least-privilege, and audit-trail principles (none built or verified to exist) and leave evidence retention/disposal ownership OPEN for joint Security/Privacy + Legal/Compliance confirmation; the no-raw-content-in-general-records principle is restated, not weakened. **(F)** §5's Severity 4 response target changed from an implicit cadence to explicitly OPEN / TO BE CONFIRMED, with no organizational SLA invented. §9 gained six new open-dependency rows (12–17) and §12's approval checklist gained matching items. §§1–3, 4.A, 4.B's detection content, 4.G, and all governance boundaries (§0/§10) are otherwise unchanged from v1.0. No existing decision record (`CMS-PO-017`, `CMS-PO-018`, `CMS-PO-021`, `CMS-PO-022`, or the engineering specification) modified. This revision does not approve or operationalize the procedure. |
| v1.2 | 2026-11-27 | Status remains PROPOSED — NOT APPROVED. Two corrections: **(A)** §0's reference to a non-existent "§3a tables" (an artifact of this document's own drafting, not a cross-document reference) corrected to "the §5 severity classification and response-target table" — the preserved statement that all targets are proposed and require approval is unchanged. **(B)** §1 and §4.D.2 updated to record, per this revision's task instruction, that ACOS uses the same Google Cloud project (`acos-515915`) and Gemini API key for the existing Client Finder feature and the planned AI Tutor integration, and that a separate Tutor-specific project/key is not required by the stated architecture direction. **This document discloses, rather than silently accepts, that it could not independently corroborate `acos-515915` or this specific shared-credential direction anywhere in the repository, and that it appears to differ from `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §5.1/§13 item 2's own recommendation for a distinct Tutor env var** — both facts are recorded; reconciling them is out of scope here and tracked as new open item §9.18. §4.D.2 is rewritten to make explicit that AI Tutor is **not** currently making any Gemini call (unchanged code evidence), and that credential rotation — if the shared-credential direction governs — must include impact assessment, coordinated rotation, verification of dependent services (Client Finder today; AI Tutor if/when live), and controlled recovery, all marked as proposed requirements with no existing tooling (new open item §9.19). **Unchanged by this revision:** all governance boundaries (§0/§10) — `CMS-PO-017` still controlling, `CMS-PO-022` still PROPOSED/NOT EFFECTIVE, this procedure still PROPOSED — NOT APPROVED, no screening-removal/Gemini-integration/live-inference/learner-exposure/release/new-credential/new-project/faster-kill-switch authorization introduced; §§2–3, 4.A–4.C, 4.D.1/.D.3–.D.6, 4.E–4.G, §§5–8, 11–12 and the v1.0/v1.1 history rows above. No other decision record (`CMS-PO-017`, `CMS-PO-018`, `CMS-PO-021`, `CMS-PO-022`, or the engineering specification) was modified. This revision only corrects the proposal; it does not approve or operationalize it. |
| v1.3 | 2026-11-27 | Correction, per `CMS_STAGE3_AI_TUTOR_CREDENTIAL_ARCHITECTURE_RESOLUTION_PROPOSAL.md`: v1.2 stated "ACOS uses the same Google Cloud project (`acos-515915`) **and Gemini API key**..." — incorrect. **Corrected:** project shared, key not — Client Finder keeps `GEMINI_API_KEY`, AI Tutor would get a new, separate `AI_TUTOR_GEMINI_API_KEY` (confirmed absent from the repository by search). Further corrected following Product-Owner-supplied billing evidence (project shown under PO's billing account, classified Paid, existing key confirmed, November Gemini charges) — see that proposal's §4.3 for sourcing and what remains independently unverified (current active status; full eligibility, which remains subject to confirmation). §1 and §4.D.2 rewritten to state the corrected direction directly; v1.2's exact prior wording is preserved only in this revision-history row, not reproduced in §1. §9 item 18 reworded to distinguish naming-addressed (by the new proposal) from formal-approval-still-pending. Still PROPOSED ARCHITECTURE RESOLUTION — PENDING FORMAL DECISION GOVERNANCE (that proposal's own status); this procedure remains PROPOSED — NOT APPROVED. No implementation, credential creation, environment configuration, live inference, or deployment authorized. All other governance boundaries (§0/§10) and the v1.0–v1.2 history rows above unchanged. |
| v1.4 | 2026-11-29 | **Correction**, per Product-Owner confirmation and `CMS_STAGE3_AI_TUTOR_CREDENTIAL_ARCHITECTURE_RESOLUTION_PROPOSAL.md` v1.1: v1.3's identification of the shared project as `acos-515915` was incorrect. Verified shared project: `gen-lang-client-0113422198`. The Product Owner further confirmed `AI_TUTOR_GEMINI_API_KEY` has already been created within this project (still not wired into any code/config in this repository). §1 and §4.D.2 updated; §9 item 18 annotated to note the key's creation without treating formal architecture approval as complete. v1.0–v1.3 text above preserved unchanged as the historical record. Credential creation is not treated as implementation/live-inference/learner-exposure authorization. This procedure remains PROPOSED — NOT APPROVED; this correction does not approve or operationalize it. All governance boundaries (§0/§10) unchanged. No other decision record modified. |
| v1.5 | 2026-11-29 | **Status update, documentation-only:** the credential architecture described in §1/§4.D.2 is now a formally approved decision, `CMS-PO-023` (`CMS_PO_023_AI_TUTOR_CREDENTIAL_ARCHITECTURE_PO_DECISION.md`), superseding the prior PROPOSED/PENDING status of `CMS_STAGE3_AI_TUTOR_CREDENTIAL_ARCHITECTURE_RESOLUTION_PROPOSAL.md` for the architecture itself. §1, §4.D.2, and §9 item 18 updated to cite `CMS-PO-023`. **This procedure's own approval status is unaffected and remains PROPOSED — NOT APPROVED** (§3, §12) — `CMS-PO-023` approves only the credential architecture, not this incident procedure, and does not operationalize any part of it. No implementation, environment configuration, live inference, or deployment authorized. All other governance boundaries (§0/§10) and v1.0–v1.4 history rows unchanged. |

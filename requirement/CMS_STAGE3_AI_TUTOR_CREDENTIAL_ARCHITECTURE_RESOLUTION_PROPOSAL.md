# ACOS Stage 3 AI Tutor — Credential Architecture Resolution

**Status: APPROVED (architecture decision only) — see `CMS_PO_023_AI_TUTOR_CREDENTIAL_ARCHITECTURE_PO_DECISION.md`, approved by the Product Owner 2026-11-29.** This proposal's architecture (§1, §2) is adopted as stated by `CMS-PO-023`. Approval is architecture-only: implementation, environment configuration, credential wiring, live Gemini inference, and deployment remain unauthorized exactly as described in §3 below, which is unchanged by this status update.

**Naming/duplication check performed first:** no file matching `*CREDENTIAL_ARCHITECTURE*` or recording this specific resolution exists anywhere in `requirement/` prior to this document.

---

## 0. Authority and Governance Boundaries (Read First)

- **This is a proposal, not a decision.** It records a Product-Owner-proposed direction dated 2026-11-27, pending formal review and approval.
- **Implementation, credential creation/configuration, live Gemini inference, and deployment remain unauthorized.** Recording this proposal authorizes none of them.
- **Does not amend or supersede `CMS-PO-017`**, which remains the controlling privacy decision.
- **Does not make `CMS-PO-022`'s privacy-policy amendment effective.**
- **Does not authorize** sensitive-input-screening removal, Gemini integration, learner exposure, or production release.
- **Preserves, does not overwrite, existing decision history** — see §4 for exactly what this reconciles, and what it leaves untouched.

---

## 1. Proposed Direction (Verbatim, as Given)

1. Use the existing shared Google Cloud project: `gen-lang-client-0113422198` (originally stated as `acos-515915`; corrected per Product-Owner confirmation, 2026-11-29 — see §7 for the historical record of what was originally said).
2. Client Finder continues using `GEMINI_API_KEY`.
3. AI Tutor will use a separate API key exposed through `AI_TUTOR_GEMINI_API_KEY`.
4. Both API keys belong to the same Google Cloud project.
5. Separate credentials enable independent rotation and reduce cross-product operational impact.
6. The AI Tutor key (`AI_TUTOR_GEMINI_API_KEY`) has already been created within this project, per Product-Owner confirmation (2026-11-29). This records existence only — it does not authorize use (see §3).

**Repository check performed before drafting:** `AI_TUTOR_GEMINI_API_KEY` does not currently appear anywhere in this repository (code, `.env*`, or documentation) — it is a new name this proposal introduces, not one already wired into this codebase. This is independent of, and unaffected by, the Product-Owner-confirmed fact (2026-11-29) that the underlying Google Cloud key has already been created outside the repository.

---

## 2. The Critical Distinction This Proposal Establishes

**Sharing a Google Cloud project is not the same as sharing an API key.** This proposal shares the former (`gen-lang-client-0113422198`) while keeping the latter **separate** (`GEMINI_API_KEY` for Client Finder, `AI_TUTOR_GEMINI_API_KEY` for AI Tutor).

**Established, per Product-Owner-supplied evidence — not independently re-verified via Console by this session:**
- The existing `GEMINI_API_KEY` belongs to project `gen-lang-client-0113422198` (originally misidentified as `acos-515915` on 2026-11-27; corrected by Product-Owner confirmation on 2026-11-29 — see §7).
- That project is shown under the Product Owner's billing account.
- That billing account is classified **Paid**.
- November billing usage showed actual Gemini API charges on that account.

**Still not established, and not inferred from the above:**
- **Current (today's) active billing status** — the November usage is strong practical evidence the account was active then; it is not a live re-check as of now.
- **Quota/billing-sharing behavior for a second key added to the same project** — the PO's evidence describes the existing key's status, not how Google Cloud would behave once a second (`AI_TUTOR_GEMINI_API_KEY`) key is added; this document does not assume quota is shared or isolated between keys without that being separately confirmed.
- **`AI_TUTOR_GEMINI_API_KEY`'s existence and status** — its creation is Product-Owner-confirmed (2026-11-29) only, not independently verified by this session (no Console tool available, and repository inspection cannot confirm a Google-Cloud-side key); its billing, quota, and eligibility status is likewise not independently verified.

**Preserved, without overstating it:** the proposed benefit in §1 item 5 — that separate keys allow independent rotation — is an accurate structural description of how Google Cloud API keys work (a key can be individually revoked/rotated without affecting a sibling key in the same project); it does not depend on, or get stronger or weaker because of, the billing evidence above.

---

## 3. What This Does Not Authorize

Recording this proposal does **not** authorize:

- Creating `AI_TUTOR_GEMINI_API_KEY` in Google Cloud Console.
- Adding `AI_TUTOR_GEMINI_API_KEY` to `packages/config/src/env.ts`, `.env`, `.env.example`, or any deployment configuration.
- Any code change wiring a real Gemini adapter to either key.
- Real Gemini inference, with either key.
- Learner-facing exposure or production release.
- Formal closure of any open Legal/Compliance item in `CMS-PO-022` §6, or of the Google Cloud Billing gate — both remain exactly as previously recorded.

Each of the above requires its own separate, explicit authorization, referencing this proposal once (and if) it is formally approved.

---

## 4. Reconciliation With Existing Governance Documents

### 4.1 `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md`

That document's v1.2 revision (§1, §4.D.2) recorded, per its own task's instruction at the time, that Client Finder and AI Tutor would share **the same Google Cloud project *and* the same Gemini API key**. **This proposal corrects that specific framing**: the project is shared; the key is not. A companion correction is proposed, additively, in that document's own v1.3, preserving its v1.0–v1.2 text as the historical record of what was said at each point, not rewriting it. That document's open item §9.18 is **addressed by naming, not fully closed** — it remains tracked as open until this proposal itself is formally approved.

### 4.2 `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md`

That document's §5.1 and §13 item 2 left open "a new, distinct env var... recommended" for the Tutor, without deciding its exact name or confirming it would share the Client Finder project. **This proposal is consistent with, and proposes to resolve, that open item**: the distinct env var is `AI_TUTOR_GEMINI_API_KEY`, sharing `gen-lang-client-0113422198` with Client Finder's `GEMINI_API_KEY`. A one-sentence companion note is proposed, additively, for that document's §13 item 2.

### 4.3 Google Cloud Billing Verification

The prior session turn's independent verification attempt concluded **BLOCKED — EXACT GEMINI PROJECT NOT IDENTIFIED**, for two reasons: no project ID was known to this session for any feature, and no Google Cloud Console access tool exists in this environment.

**This has since changed for the existing key only.** The Product Owner originally supplied evidence (this conversation, 2026-11-27) identifying project `acos-515915`; that identification has since been corrected by further Product-Owner confirmation (2026-11-29): the correct shared project is `gen-lang-client-0113422198`, that project is shown under the PO's billing account, that account is classified Paid, and November usage shows actual Gemini charges. The Product Owner has further confirmed that `AI_TUTOR_GEMINI_API_KEY` has already been created within this same project. **This is Product-Owner-supplied evidence — a legitimate source distinct from, and not the same as, this session's own independent Console verification, which still has not occurred (no console tool exists in this environment).**

Distinguishing the five facts precisely, each with its own evidentiary status:
- **Project identification (`gen-lang-client-0113422198`):** PO-supplied — originally misstated as `acos-515915` on 2026-11-27, corrected by the Product Owner on 2026-11-29.
- **Billing-account linkage:** PO-supplied — the project is shown under their account.
- **Account classification (Paid):** PO-supplied.
- **Current active billing status (as of today):** **not independently reverified** — November usage is evidence of activity in that period, not a live check.
- **Paid Service eligibility:** Product-Owner-supplied evidence supports that the project had Paid billing classification and Gemini API usage in November 2026. However, current eligibility under Google's terms has not been independently reverified and remains subject to confirmation of active billing status and applicable requirements.

**This document no longer states that no project's billing/Paid-tier status has ever been verified — that was an overstatement given the PO evidence above.** It does maintain that this session has not itself performed Console verification, and that none of the above (independent Console verification, current active-billing reverification) has been performed for `AI_TUTOR_GEMINI_API_KEY` — which, per Product-Owner confirmation (2026-11-29), has been created within `gen-lang-client-0113422198`, but whose billing/quota/eligibility status has not been independently verified by this session.

### 4.4 `CMS-PO-017`, `CMS-PO-021`, `CMS-PO-022`

None of these is touched or reinterpreted. `CMS-PO-017` remains controlling; `CMS-PO-021`'s V1 warning direction and `CMS-PO-022`'s PROPOSED/NOT EFFECTIVE privacy-policy amendment status are unaffected.

---

## 5. Repository Safety

Branch: `feature/client-intent-discovery-complete`. HEAD: `9ccdbda096bc273b4f2988840dfc661930db7df7`. `git status --short` confirmed unchanged across every review round of this proposal (36 pre-existing entries, unchanged). This document and the companion updates to `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md` and `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` were applied only after explicit Product Owner authorization of the final reviewed patch.

---

## 6. Open Items

1. **Formal approval of this proposal itself** — not decided here.
2. Google Cloud Console verification of `gen-lang-client-0113422198`, independent of Product-Owner-supplied evidence — still not performed by this session (no console tool available). The existing key's project/billing/Paid status now has PO-supplied evidentiary support (§4.3); `AI_TUTOR_GEMINI_API_KEY` has been created in this project per Product-Owner confirmation (2026-11-29), but its own billing/quota/eligibility status has not been independently verified.
3. Key-level access scoping/restrictions for `AI_TUTOR_GEMINI_API_KEY` within the shared project, if approved.
4. **Three distinct things must not be conflated when closing related items elsewhere:**
   - The **env-var naming question** (engineering specification §13 item 2) is **addressed** by this proposal's naming (`AI_TUTOR_GEMINI_API_KEY`).
   - **Formal architecture-decision approval is still entirely pending** — "addressed" does not mean "approved."
   - **Formal closure of any governance item** (incident-procedure §9.18, engineering-spec §13 item 2, or the Billing gate) **remains subject to whatever approval process governs each of those documents.**

---

## 7. Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-27 | Initial proposed record of the Product-Owner-stated credential architecture direction (shared project `acos-515915`, separate `GEMINI_API_KEY`/`AI_TUTOR_GEMINI_API_KEY`). §2/§4.3/§6 reflect Product-Owner-supplied billing evidence (project/billing-account linkage, Paid classification, November Gemini usage) distinguished from independent Console verification (not performed; no console tool available) and from `AI_TUTOR_GEMINI_API_KEY`'s status (nonexistent). §6 distinguishes naming-addressed / approval-pending / closure-subject-to-process. Status PROPOSED ARCHITECTURE RESOLUTION — PENDING FORMAL DECISION GOVERNANCE; no `CMS-PO` ID assigned. Reconciles with, and applies additive corrections to, `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md` and `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md`. No existing decision record (`CMS-PO-017`, `CMS-PO-021`, `CMS-PO-022`) modified. No implementation, credential creation, live inference, or deployment authorized. |
| v1.1 | 2026-11-29 | **Correction**, per Product-Owner confirmation: v1.0's identification of the shared Google Cloud project as `acos-515915` was incorrect. The verified shared project is `gen-lang-client-0113422198`; both `GEMINI_API_KEY` (Client Finder) and `AI_TUTOR_GEMINI_API_KEY` (AI Tutor) belong to it. The Product Owner further confirmed that `AI_TUTOR_GEMINI_API_KEY` has already been created within this project. §1, §2, §4.2, §4.3, and §6 updated to state the corrected project ID and the key's creation status; v1.0's text above is preserved unchanged as the historical record of what was stated on 2026-11-27. **Credential creation is not treated as implementation, live-inference, or learner-exposure authorization** (§3 unchanged). Status remains PROPOSED ARCHITECTURE RESOLUTION — PENDING FORMAL DECISION GOVERNANCE; no `CMS-PO` ID assigned. Companion corrections applied, additively, to `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md` (v1.4) and `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13 item 2 (v1.2). No existing decision record (`CMS-PO-017`, `CMS-PO-021`, `CMS-PO-022`) modified. No implementation, live inference, or deployment authorized. |
| v1.2 | 2026-11-29 | **Status update:** this proposal's architecture (§1, §2) was formally reviewed and approved by the Product Owner as `CMS-PO-023` (`CMS_PO_023_AI_TUTOR_CREDENTIAL_ARCHITECTURE_PO_DECISION.md`). Status banner updated from PROPOSED ARCHITECTURE RESOLUTION — PENDING FORMAL DECISION GOVERNANCE to APPROVED (architecture decision only); §1–§7 content unchanged except the status line. **Approval is architecture-only** — §3's non-authorization list (implementation, environment configuration, credential wiring, live inference, learner exposure, production deployment) is unchanged and still governs. Companion status updates applied to `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md` (v1.5, its own approval unaffected and still pending) and `CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13 item 2 (v1.3). No existing decision record (`CMS-PO-017`, `CMS-PO-021`, `CMS-PO-022`) modified. |

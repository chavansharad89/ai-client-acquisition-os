# CMS-PO-023 — AI Tutor Credential Architecture: Shared Project, Separate Keys

**Status: APPROVED (architecture decision only).** Approved by the Product Owner, 2026-11-29, in response to the decision draft prepared under the credential-architecture governance task. This is the first `CMS-PO` ID assigned to this subject — no prior decision record existed for it (see §6).

**Naming/duplication check performed first:** no file matching `CMS_PO_023*` or recording this specific decision existed in `requirement/` prior to this document.

---

## 0. Authority and Governance Boundaries (Read First)

- **This decision approves an architecture, not an implementation.** It authorizes none of the items listed in §5.
- **Does not amend or supersede `CMS-PO-017`**, which remains the controlling privacy decision.
- **Does not make `CMS-PO-022`'s privacy-policy amendment effective.**
- **Does not approve, and has no bearing on the approval status of,** `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md`, which remains **PROPOSED — NOT APPROVED** under its own, separate Security/Legal/Product-Owner approval process.
- **Does not change** the approved Gemini payload boundary `{ question, courseName, topicName }` (`CMS-PO-017` §11.5, `CMS-PO-019` §6) or the existing Option D tutoring direction (`CMS-PO-020`).

---

## 1. Decision Statement and Scope

The Product Owner approves, as the Stage 3 AI Tutor credential architecture: a single shared Google Cloud project holding two independently-managed Gemini API keys, one per consuming feature. This decision's scope is architecture approval only — it governs no code, deployment, or inference (§5).

## 2. Approved Architecture

- Shared Google Cloud project `gen-lang-client-0113422198` **[Product-Owner-confirmed]**.
- Client Finder continues using `GEMINI_API_KEY` **[repository-verified: `packages/config/src/env.ts:94,283`; consumed by `packages/core-research`, `apps/worker/src/searchWorker/worker.ts`]** — unchanged.
- AI Tutor will use a new, separate `AI_TUTOR_GEMINI_API_KEY` **[Product-Owner-confirmed: already created in Google Cloud]** **[repository-verified: absent from all code, `.env*`, and documentation in this repository as of this decision — confirmed by repository-wide search]**.
- Both keys belong to the same Google Cloud project **[Product-Owner-confirmed]**; neither key is wired into application code as of this decision **[repository-verified]**.

## 3. Rationale and Alternatives Considered

- **Rationale:** reuses the existing project/billing setup (no new project-creation or billing-enrollment step) while still giving each feature an independently revocable/rotatable credential.
- **Alternative A — fully separate project per feature:** would give stronger isolation (project-level quota/billing separation too) but requires new project creation and billing enrollment; not evaluated against Google's eligibility requirements for a second project. **Not adopted; not re-opened by future implementation work without a separate decision.**
- **Alternative B — single shared key for both features:** rejected — would prevent revoking/rotating one feature's access without affecting the other.
- No formal cost/quota comparison between Alternative A and the approved architecture was performed. This gap is accepted as a known limitation of this decision, not resolved by it.

## 4. Security, Isolation, Rotation, and Secret-Configuration Implications

- **Credential isolation:** each key can typically be scoped/restricted and rotated independently of its sibling in the same project. This is general Google Cloud key-restriction mechanics, not independently confirmed for this specific project via Console inspection (no Console access tool is available in this environment).
- **Project-level configuration is not isolated:** the Cloud Billing account, project-wide API enablement, and project-wide quota changes could affect both Client Finder and AI Tutor simultaneously. Any change at that level requires a cross-feature impact assessment regardless of which key initiated the need for it.
- **Rotation/revocation:** rotating `AI_TUTOR_GEMINI_API_KEY` is intended not to require touching `GEMINI_API_KEY` or redeploying Client Finder, and vice versa. No rotation tooling, impact-assessment checklist, or coordinated-rotation mechanism exists in this repository today for either key — building one is a separate, unauthorized-by-this-decision implementation item.
- **Secret storage/env boundaries:** today only `GEMINI_API_KEY` is declared in `packages/config/src/env.ts` (line 94, recognized-keys list line 283). Adding `AI_TUTOR_GEMINI_API_KEY` to that schema, to `.env.example`, or to any deployment configuration is **not authorized by this decision** (§5).

## 4a. Mandatory Prerequisite Gate for Any Future Live-Inference Authorization

**This decision (`CMS-PO-023`) approves the credential architecture only (§1–§4). It does not authorize, and does not itself move any item below toward, implementation, environment configuration, live inference, learner exposure, deployment, or release (§5).**

The following must each be completed and evidenced — in a future, separate authorization decision — before AI Tutor live-inference authorization can be considered. None is satisfied today; each remains open exactly as carried forward in §7:

1. **Verification of API key restrictions and applicable security controls** for `AI_TUTOR_GEMINI_API_KEY` (and re-confirmation of `GEMINI_API_KEY`'s, if scoping changes as a result).
2. **Approved secret storage and deployment configuration** for `AI_TUTOR_GEMINI_API_KEY` (e.g., the `packages/config/src/env.ts` schema entry, `.env.example`, and deployment secrets — none of which this decision authorizes adding; see §5).
3. **Documented independent key-rotation and revocation procedures**, covering both the per-key rotation described in §4 and the project-level (shared-billing/quota/API-enablement) impact assessment also described in §4.
4. **Named operational ownership for credential incidents** — an actual assigned individual or role, not the placeholder "OPEN / TO BE CONFIRMED" roles currently recorded in `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md` §4.C.
5. **Documented handling of shared-project incidents** that may affect both Client Finder and AI Tutor simultaneously (project-level billing/quota/API-enablement changes, per §4), distinct from a single-key-scoped incident.

**This gate does not approve, operationalize, or change the status of `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md`, which remains PROPOSED — NOT APPROVED** under its own separate Security/Legal/Product-Owner approval process (§0). Satisfying items 3–5 above may draw on that procedure's content once it is itself approved, but this gate does not require, assume, or substitute for that approval.

## 5. Explicit Non-Authorization

This decision does **not** authorize:

- Any change to `packages/config/src/env.ts`, `.env`, `.env.example`, or any deployment/secrets configuration.
- Any code change wiring a Gemini adapter to either key.
- Live Gemini inference by AI Tutor, with either key.
- Learner-facing exposure or production release.
- Any change to `CMS-PO-017`, `CMS-PO-021`, or `CMS-PO-022`.
- Any change to the approved Gemini payload boundary or the existing Option D tutoring direction.
- Approval, or formal closure of any open item, of `CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md`, which remains on its own separate approval track.

Each of the above requires its own separate, explicit authorization referencing this decision (`CMS-PO-023`).

## 6. Reconciliation With Existing Documents

- **`CMS_STAGE3_AI_TUTOR_CREDENTIAL_ARCHITECTURE_RESOLUTION_PROPOSAL.md`** — this decision formally approves that proposal's v1.1 architecture as stated. That document is updated (its own revision history) to record this approval and point to `CMS-PO-023`; its substantive content is not altered.
- **`CMS_STAGE3_ARCHITECTURE_OPTION_D_ENGINEERING_SPECIFICATION.md` §13 item 2** — updated to record that the env-var naming and shared-project/separate-key architecture is now approved under `CMS-PO-023`; the item's other open sub-questions (model/provider selection, pricing re-verification, etc.) are unaffected and remain open.
- **`CMS_STAGE3_AI_TUTOR_INCIDENT_HANDLING_PROCEDURE_PROPOSAL.md`** — its references to the credential proposal's approval status (§1, §4.D.2, §9 item 18) are updated to reflect that the architecture is now approved under `CMS-PO-023`. The procedure document's own status (**PROPOSED — NOT APPROVED**) is unchanged by this decision.
- **`CMS-PO-017`, `CMS-PO-021`, `CMS-PO-022`** — none touched or reinterpreted.

## 7. Dependencies and Unresolved Questions (Carried Forward, Not Resolved Here)

1. No independent Google Cloud Console verification of either key's billing/quota/eligibility status has been performed — both remain Product-Owner-supplied facts.
2. Key-level access scoping/restrictions for `AI_TUTOR_GEMINI_API_KEY` are undecided.
3. Alternative A (fully separate project) was not comparatively evaluated on cost/quota grounds.
4. Rotation/impact-assessment tooling does not exist and is not scoped by this decision.
5. This decision does not resolve, and is not blocked by, `CMS-PO-022`'s open Legal/Compliance items or the incident-handling procedure's open dependencies — those remain on their own tracks and should land before any live-inference authorization.

## 8. Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-29 | Initial decision record. Approves the shared-project (`gen-lang-client-0113422198`), separate-key (`GEMINI_API_KEY` / `AI_TUTOR_GEMINI_API_KEY`) architecture as an architecture decision only. No code, environment configuration, credential wiring, live inference, learner exposure, or production deployment authorized. `CMS-PO-017`, `CMS-PO-021`, `CMS-PO-022` unmodified. The incident-handling procedure's own approval is unaffected and remains separately pending. |
| v1.1 | 2026-11-29 | **Clarification, documentation-only — no application code, configuration, tests, or migrations changed; the v1.0 decision and its 2026-11-29 approval date are unchanged.** Added §4a: a named mandatory prerequisite gate (API key restrictions/security controls, approved secret storage/deployment configuration, documented independent rotation/revocation procedures, named operational ownership for credential incidents, documented shared-project-incident handling) that must be completed and evidenced before any future AI Tutor live-inference authorization — distinct from, and carried forward from, the already-open items in §7. This decision continues to approve the credential architecture only; it still does not authorize implementation, environment changes, live inference, learner exposure, deployment, or release, and the incident-handling procedure continues to retain its separate PROPOSED — NOT APPROVED status. |

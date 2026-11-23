# CMS-PO-018 — Stage 2 ACOS Internal Integration: Final Authorization Proposal

**Type:** Authorization proposal — **not itself an authorization.** This document finalizes the Stage 2 scope recommended in `CMS_PO_018_STAGE2_READINESS_ASSESSMENT.md` §10 (Recommendation B — READY WITH CONDITIONS) into a concrete proposal the Product Owner may approve, modify, or reject. It does not authorize Stage 2 implementation, any code change, or any API spend.

**Label discipline (carried forward, unchanged):** **Privacy Option B** (Third-Party AI Data Privacy), **Architecture Option B** (CMS-PO-018 §12/§12a — the selected LLM-grounded architecture), and **integration-strategy Option D** (CMS-PO-017 §3) are three separate label systems, never conflated below. This document's retrieval-candidate-generation method is governed by the separate, still-pending `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md` — this proposal's own design does not hard-code a specific retrieval option; see §3.

---

## 1. Status of Inputs

- `phase2b3a_stage2_acos_internal_integration_proposal.md` (isolated scratchpad, outside this repository) — the original engineering proposal; re-verified below, not duplicated.
- `CMS_PO_018_STAGE2_READINESS_ASSESSMENT.md` — concluded **B — READY WITH CONDITIONS**; its §10 minimum-authorization-boundary section is this document's direct basis.
- `CMS_PO_018_CONDITIONS_TO_EVIDENCE_TRACEABILITY_MATRIX.md` — the underlying C01–C12 evidence audit this proposal's scope decisions rely on.
- `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md` — **companion document, PROPOSED, PENDING PRODUCT OWNER APPROVAL.** This proposal's §3 retrieval step is deliberately designed to accommodate whichever option that document's eventual approval selects.

---

## 2. Re-Verified File-Change Scope (not assumed unchanged from the earlier proposal)

The earlier engineering proposal concluded zero existing ACOS files need modification. This proposal re-checks that conclusion against the actual current repository rather than repeating it unchecked, per instruction.

**Re-confirmed to exist at the cited paths** (filesystem check performed for this document): `packages/core-identity/src/session.ts`, `apps/web/src/server/cmsAccessGate.ts`, `packages/core-cms/src/contentItemRepository.ts`, `packages/core-research/src/geminiModel.ts`.

**New check performed specifically for this document:** whether registering a new internal API route requires editing any existing routing/configuration file. `apps/web/app/api/` confirmed to use Next.js App Router file-based routing (existing route directories include `auth/`, `category-plausibility/`, `claim/`, `cms/`, `downloads/`) — Next.js auto-discovers any new `route.ts` placed under `apps/web/app/api/<new-path>/`, with **no central router file to register it in.** `apps/web/middleware.ts` was also checked: it runs only against a specific path matcher (`/upsell/:path*`, `/api/payments/create-order`, `/opportunities/:path*`, per its existing, unmodified scope) that would not include a new AI-tutoring-internal path unless the new route were deliberately added to that matcher — which this proposal does **not** require, since the new route will enforce its own authentication/entitlement checks directly (reusing `requireUser`/`cmsAccessGate`), not rely on `middleware.ts`.

**Conclusion, re-verified rather than assumed: zero existing ACOS files require modification.** This holds under the current repository state as of this document's preparation.

---

## 3. Scoped Integration

**The 11 components, each marked with its design source and its dependency on the companion retrieval-technology decision:**

1. **ACOS authentication** — reuse `requireUser` (`packages/core-identity/src/session.ts`) unmodified. No dependency on the retrieval-technology decision.
2. **Plus entitlement enforcement** — reuse `cmsAccessGate` (`apps/web/src/server/cmsAccessGate.ts`) unmodified. No dependency on the retrieval-technology decision.
3. **CMS topic and ancestor-status validation** — reuse `contentItemRepository`/`content_items` ancestor-chain resolution (`packages/core-cms/src/contentItemRepository.ts`) unmodified. No dependency on the retrieval-technology decision.
4. **Server-side topic-to-document allow-list** — new code, modeled on the Stage 1/1.1 prototype's `allowlist.py` design (re-implemented in ACOS's own language/runtime, not a port of the Python prototype itself), using the real `contentItemRepository` for the topic→document mapping instead of the prototype's synthetic `topic_catalog.py`. No dependency on the retrieval-technology decision — the allow-list governs *which documents*, not *how a document's chunks are ranked*.
5. **Document-scoped retrieval** — new code, implemented behind a swappable interface so that whichever option `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md` eventually selects (lexical, semantic/hybrid, or a deferred-selection interface) can be the concrete implementation without changing anything else in this list. **If that decision selects Retrieval Option A or C, this component needs no new dependency.** If it selects Retrieval Option B, a new dependency (embedding library) would be added at that point, not by this document.
6. **Chunk-level document authorization** — new code, modeled on the Stage 1/1.1 prototype's `generation_boundary.py` defense-in-depth re-check immediately before any generation call. No dependency on the retrieval-technology decision.
7. **Evidence sufficiency classification** — new code, implementing the already-researched Prompt A design (Phase 2B.3/2B.3A) against real ACOS-sourced content instead of synthetic test fixtures.
8. **Grounded answer generation** — new code, implementing the already-researched Prompt B design.
9. **Independent answer verification** — new code, implementing the already-researched Prompt C design (same-model, per CMS-PO-018 §12a condition 7's current status — a cross-model decision remains a separate open question per CMS-PO-018 §10, not resolved here).
10. **PDF page-level citations** — reuse the page-aware chunking pattern validated since Phase 1; no new design needed, only application to real content.
11. **Usage, rate and cost controls** — new code, modeled on the Stage 1/1.1 prototype's `ledger.py` (persistent, concurrency-safe, fail-closed reservation pattern), re-implemented against ACOS's own persistence layer rather than a local JSON file, with a placeholder question-cap/budget figure pending CMS-PO-017 §13 items 3/4.

**New files/packages permitted:** one new internal-only API route under `apps/web/app/api/<new-path>/route.ts` (exact path to be named at implementation time, outside learner-facing navigation); one new package (e.g. `packages/core-tutoring`, following `packages/core-research`'s existing adapter/factory pattern for the provider-call layer) containing components 4–9, 11 above.

**Dependencies permitted:** none beyond what Stage 1/2B.3A's isolated prototype already used (a Gemini client library equivalent, reused rather than newly chosen), **unless** `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md` selects Retrieval Option B, in which case an embedding library would be added at that point as its own, separately-justified change.

**Database changes:** none required — `content_items`'s existing schema already supports the topic→document mapping (re-confirmed by the original engineering proposal and not contradicted by anything found in this re-verification).

**Test files required:** a test suite for the new package mirroring the Stage 1/1.1 prototype's own test structure (boundary conditions, concurrency, retries, restart persistence, fail-closed behavior, the defense-in-depth chunk check) plus new tests specific to real ACOS integration: an actual `requireUser`/`cmsAccessGate` call path, a real `content_items` DRAFT-ancestor case, and — the first point in this entire research line where this becomes buildable — a genuine two-real-user cross-contamination test (CMS-PO-018 §12a condition 11, cross-user half).

**Components explicitly excluded:** any existing ACOS learner-facing UI (including `apps/web/components/access/TopicDetailView.tsx`); any existing auth/entitlement/CMS/payment file; any database migration; any Pro (Build) or Max (Earn) product code; any real provider SDK call outside the explicit bounded-experiment pattern described in §6.

---

## 4. Testing and Acceptance Requirements

Per the task's full list, **every row below explicitly separates prototype evidence (already exists) from ACOS integration evidence (does not exist yet, since no production code has been written):**

| Test category | Prototype evidence | ACOS integration evidence |
|---|---|---|
| Anonymous / unauthorized users | N/A — prototype has no auth concept | **None yet** — must be built; `requireUser` itself is proven, its use in this new route is not |
| Plus entitlement enforcement | N/A — prototype has no entitlement concept | **None yet** — must be built; `cmsAccessGate` itself is proven, its use in this new route is not |
| Cross-user isolation | **None — zero evidence anywhere in this research line** | **None yet** — this is the first point this becomes testable at all |
| Cross-topic isolation | Stage 1 test 9 + Stage 1.1, 0 leakage, direct audit-log evidence | **None yet** — must be re-demonstrated against real `content_items` |
| Invalid / unpublished topics | Stage 1 synthetic fixtures | **None yet** |
| DRAFT ancestors | Stage 1 synthetic fixture (a synthetic mirror of the real ancestor-chain logic) | **None yet** — must be re-demonstrated against a real DRAFT-ancestor case in `content_items` |
| Archived / replaced documents | Stage 1 synthetic fixture for archived; document *replacement* was Stage 1's own disclosed, structurally-untestable skip (test 14) | **None yet** for either |
| Empty / manipulated allow-lists | Stage 1/1.1, including the forged-`ResolvedScope` exploit and its closure | **None yet** |
| Unauthorized chunks reaching generation boundary | Stage 1 test 10 (simulated bug, defense-in-depth), Stage 1.1 tests 17–19 | **None yet** |
| No generation after authorization failure | Stage 1 test 12 (7 parametrized modes, `call_count == 0`) | **None yet** |
| Evidence sufficiency | Phase 2B.3A V2, 15/15 scored, 100%, synthetic-only | **None yet** against real/approved content |
| Grounded generation | Phase 2B.3A, 100% groundedness/claim-to-evidence traceability, synthetic-only | **None yet** |
| Verifier precision and recall | **Not cleanly measured** — `vc-01`–`vc-06` prepared, never run against a real model | **None yet**; this gap exists independent of ACOS integration and can be closed by a separate bounded experiment (§6) before or alongside Stage 2 |
| Citation accuracy | 100% literal-match, Phase 2B.3A, synthetic-only | **None yet** |
| No-answer behavior | 0% false-answer, Phase 2B.3A V2, synthetic-only | **None yet** |
| Provider failure handling | Ledger's fail-closed design; a real free-tier rate-limit event was encountered and handled correctly mid-research | **None yet** in production code |
| Reproducibility | Bit-identical reruns, every phase | **None yet** — must be re-confirmed in the real integration |
| Cost and latency | ≈₹0.08/call average, 42 calls, synthetic content — roughly 4 orders of magnitude below realistic production volume | **None** — no production-scale model exists |

**A passing prototype test is not treated as proof of production security or correctness anywhere in this document**, consistent with every prior record in this chain.

---

## 5. Privacy and Execution Restrictions

**Privacy Option B — Restricted External Processing** — restated precisely, not reframed as Architecture Option B or integration-strategy Option D: synthetic and explicitly-approved non-personal content only; no real learner questions; no learner-specific conversation history; no unapproved Plus PDF excerpts; external inference requires its own separate execution authorization and applicable budget controls.

**Stage 2, as scoped above, may use only:** synthetic content; explicitly-approved non-personal content; deterministic fake generation (a stub provider client, mirroring the Stage 1 prototype's `FakeGenerationClient`) as the default for all structural/security testing (components 4, 6, 10, 11 and most of the cross-user/cross-topic test matrix need no real model call at all).

**Real inference requires separate, bounded authorization** — mirroring the pattern already established in this chain (Stage 1 → bounded live validation → Stage 1.1 fix → independent re-review): any test of components 7–9 (sufficiency, generation, verification) against a real model, including the still-unmeasured C07 verifier precision/recall experiment, needs its own explicit call-count/budget ceiling, granted separately from Stage 2's implementation authorization.

**No learner-data processing or learner rollout is authorized by this document, under any circumstances.**

---

## 6. Authorization Gates (four, explicitly distinct)

1. **Stage 2 implementation authorization** — builds components 4–11 above as real ACOS code, using only synthetic/approved-non-personal content and deterministic fake generation by default. **Not granted by this document.**
2. **External inference authorization** — a separate, bounded grant (its own call-count/budget ceiling) permitting any real model call within or alongside Stage 2 (e.g. the C07 verifier experiment, or a final smoke test of the new integration). **Approving gate 1 does not imply gate 2 is also approved.** **Not granted by this document.**
3. **Stage 3 — integrated security and functional validation** — re-demonstrating all of C01–C12 together against the real Stage 2 build, including the cross-user test that only becomes possible once Stage 2 exists. **Not granted by this document; requires Stage 2 to be substantially complete first.**
4. **Stage 4 — controlled learner pilot** — requires Stage 3 completion, resolution of the remaining CMS-PO-017 §13 items (provider, budget, question cap, pilot topics), and — per `CMS_PO_018_CONDITIONS_TO_EVIDENCE_TRACEABILITY_MATRIX.md` §6's own finding — a **separate reconsideration of Privacy Option B itself**, since a learner pilot by definition requires real learner questions, which Option B currently prohibits from reaching any external provider. **Not granted by this document.**

**Explicit statement, per instruction:** approval of `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md`'s retrieval-technology selection does **not** automatically authorize this document's Stage 2 implementation — they are two separate approvals, even though this document's design depends on that decision's outcome for component 5. Approval of this document's Stage 2 implementation (gate 1) does **not** automatically authorize gate 2 (API spending / real inference) or any real learner-data processing.

---

## 7. Independent Review Requirement

A reviewer genuinely independent of whoever implements Stage 2 must reproduce the key security tests (the forged-scope-equivalent exploit attempt, the cross-topic and — newly possible — cross-user isolation tests, the defense-in-depth chunk-boundary check) and sign off before Stage 2 is considered complete, mirroring the Stage 1 → Stage 1.1 pattern this entire research line has used throughout. Stage 2 must not be self-certified by its own implementer.

---

## 8. Acceptance Criteria

Reuse `CMS_PO_018_CONDITIONS_TO_EVIDENCE_TRACEABILITY_MATRIX.md` §3/§4's per-condition criteria, now demonstrated against real ACOS code rather than the isolated prototype. No new criteria are invented here; none of the existing criteria is weakened.

---

## 9. Stop Conditions

Stop immediately and report if: any real learner data or unapproved Plus PDF content enters the integration path at any point; any existing ACOS file needs modification beyond what §2/§3 describe; the independent reviewer finds any Critical or Important security finding; any new experimental ledger/budget (if separately authorized for a bounded live test under gate 2) is at risk of being exceeded; the retrieval-technology decision remains unresolved and component 5's interface boundary cannot be cleanly implemented without presupposing an answer.

---

## 10. Preservation Requirements

Do not modify CMS-PO-017 (including §13/§16/§17), CMS-PO-018 (including §12a), the Privacy Option B decision record, the Remaining Decisions Closure Plan, the Traceability Matrix, the Stage 2 Readiness Assessment, the companion Retrieval Technology decision record, any frozen dataset or historical evaluation report, or the existing research-scale ledger. Preserve all pre-existing modified and untracked repository files. No commits or pushes without separate explicit instruction.

---

## Cross-Document Summary

- **Is retrieval technology ready for selection?** Yes — the evidence is mature (6 phases of testing) and the decision is now "closer to ratify than decide from scratch," per `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md`, which presents 3 options without selecting one.
- **Is Stage 2 ready for authorization?** READY WITH CONDITIONS, per `CMS_PO_018_STAGE2_READINESS_ASSESSMENT.md` — no structural blocker, but no ACOS production code exists yet and several conditions (C07, C11 cross-user) have thin-to-zero direct evidence.
- **Remaining technical blockers:** production implementation of the allow-list/chunk-validation/fail-closed logic (does not exist yet); the cross-user isolation test (cannot be built before Stage 2 provides a code path); the C07 verifier precision/recall measurement (never run against a real model).
- **Remaining governance blockers:** CMS-PO-017 §13 items 1 (provider), 3 (question cap), 4 (budget), 5 (pilot topics), 7 (retrieval technology — this document's companion), 8 (re-ingestion), 9 (infrastructure); CMS-PO-018 §10's open cross-model-verification question; Privacy Option B's restriction on Stage 4 specifically.
- **Exact decisions required from the Product Owner now:** (1) select Retrieval Option A, B, or C in the companion document; (2) decide whether to authorize Stage 2 implementation (gate 1) under the conditions in §9 of the Readiness Assessment and §3–§9 above; (3) separately decide whether to authorize a bounded C07 verifier experiment (gate 2) before, during, or after Stage 2.

---

## Preservation Verification

- **Frozen dataset checksum:** recomputed `e7578407dbb86005c79db5da542848c9bdf6fbd4585e12a72c82e54ec067abeb` — matches `held_out_dataset_v1.FROZEN.sha256` exactly, before and after this task.
- **Ledger state:** read directly — `{"call_count": 42, "cumulative_cost_inr": 3.3805259999999997}` — byte-identical before and after. Not modified.
- **CMS-PO-017 (including §13/§16/§17), CMS-PO-018 (including §12a), the Third-Party AI Data Privacy decision record, the Remaining Decisions Closure Plan, the Stage 2 Readiness Assessment, and the Conditions-to-Evidence Traceability Matrix** were read only; none was modified.
- **`git status --short`:** unchanged from before this task except for this new file and its companion, `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md`.
- **Zero API/network calls** were made — the file-existence and Next.js-routing checks in §2 were local filesystem reads only.
- **No commits or pushes** were made.

This document authorizes nothing beyond its own existence. Stage 2, Stage 3, and Stage 4 remain unauthorized.

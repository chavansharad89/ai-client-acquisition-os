# CMS-PO-018 — Stage 2 Gate 1 Completion Record

**Type:** Implementation completion record — **recorded, not a new Product Owner decision.** This document reports what the authorized Stage 2 Gate 1 implementation (per `CMS_PO_018_STAGE2_IMPLEMENTATION_AUTHORIZATION.md`, exact scope from `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md`) actually did, with verification evidence stated precisely as it was reported during that work, not re-run or re-verified in the course of writing this record.

**Status: Stage 2 Gate 1 — COMPLETE, per the evidence recorded below.** Stage 3 and Stage 4 are not authorized by this record — see §4.

**Naming/duplication check performed first:** inspected `requirement/`'s existing `CMS_PO_018_*` files (`AI_TUTORING_ARCHITECTURE_EVOLUTION_PO_DECISION`, `C07_VERIFIER_EXPERIMENT_AUTHORIZATION`, `CONDITIONS_TO_EVIDENCE_TRACEABILITY_MATRIX`, `STAGE2_FINAL_AUTHORIZATION_PROPOSAL`, `STAGE2_IMPLEMENTATION_AUTHORIZATION`, `STAGE2_READINESS_ASSESSMENT`) — none of these is a post-implementation completion/closure record; all predate the actual Gate 1 work. No duplicate exists. This is a new document.

---

## 1. Implementation Summary

The following was implemented as new files only, inside the real ACOS repository, with zero existing-file modifications beyond the three explicitly authorized in Phase 3 (see §2):

- **`packages/core-tutoring/`** (new package, 21 files: `package.json`, `tsconfig.json`, `vitest.config.ts`, 18 `src/*.ts`/`*.test.ts` files) — implements the 11 approved Stage 2 components: server-side topic/document scope resolution (`scope.ts`), document-scoped lexical retrieval behind a replaceable interface per Retrieval Technology Option C (`retrieval.ts`), chunk-level authorization re-check before generation (`chunkAuthorization.ts`), deterministic-fake evidence sufficiency/generation/verification (`sufficiency.ts`/`generation.ts`/`verification.ts`), page-aware chunking (`chunking.ts`), a process-local usage ledger (`usageLedger.ts`), and the composed pipeline (`pipeline.ts`).
- **WeakSet identity backstop in `scope.ts`:** `ResolvedScope`'s authorization check now requires both a module-private `Symbol` brand *and* membership in a module-private `WeakSet<object>`, populated only by `resolveTopicDocumentScope()`. This closes a reflectable-Symbol-brand bypass an independent reviewer demonstrated against the original brand-only design (see §2 for review disposition).
- **Reflection-based forged-scope regression coverage:** `scope.test.ts` includes a dedicated test reproducing the reviewer's exact attack (mint a legitimate scope, extract its brand `Symbol` via `Object.getOwnPropertySymbols`, attach it to a forged object with attacker-controlled fields) and asserting it is now rejected, plus a "clone attack" test (`{ ...legitimateScope }`) proving the check is identity-based, not shape/value-based.
- **API route wiring:** `apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts` (+ co-located `route.test.ts`) — authenticates via the existing real ACOS session mechanism (`requireUser`, same pattern as sibling `progress/{view,complete}` routes); reads `userId` only from the server-resolved session, `productId`/`topicId` only from the URL path, and `question` only from the body; **never accepts a client-supplied document/chunk ID as authorization** (a dedicated test confirms forged `documentId`/`allowedDocumentIds` fields in the request body are inert); enforces Plus entitlement and CMS ancestor-lifecycle status via `@acos/core-tutoring`'s `resolveTopicDocumentScope` (itself reusing the real, unmodified `permittedContentPlans`/`getPublishedContentItemForPlans` composition — the same canonical check `apps/web/src/server/cmsContentService.ts`'s `getAccessibleCmsContentItem` already uses); collapses every rejection reason (unauthenticated, wrong entitlement, nonexistent/unpublished topic, cross-product, empty allow-list) to an **identical** `404 {error:"Not found"}` response, matching the established no-existence-leak convention; applies **rate-limiting before scope resolution** (keyed by the server-resolved `userId`, never IP or any client-supplied value); and uses **only the package's deterministic fake sufficiency/generation/verification implementations — zero live inference, zero external API call, zero credential anywhere in the code path.**

---

## 2. Verification Evidence (as reported during the implementation and review work; not re-run in the course of writing this record)

| Item | Reported result |
|---|---|
| WeakSet security fix — independent review | **GO: zero Critical, zero Important findings.** A separate reviewing agent (not the implementer) reproduced the original reflection-based bypass against the fixed code, confirmed it now fails, attempted a clone-attack variant (also rejected), reasoned through WeakSet-exposure/JSON-round-trip/concurrency concerns, and confirmed the fix via its own independent test run. |
| WeakSet-package (`packages/core-tutoring`) tests | **37/37 passed** (8 test files). |
| `packages/core-tutoring` typecheck | **Clean**, zero errors. |
| Route (`apps/web/app/api/learn/.../ask/route.test.ts`) tests | **12/12 passed** — covering auth redirect, Content-Type/Origin rejection, missing/empty/oversized question, nonexistent topic, cross-user/cross-plan rejection, cross-topic rejection, client-supplied-id-is-ignored, happy path, empty-corpus correctly REFUSEs, rate-limit 429 and its independent-per-user behavior. |
| Route wiring — independent review | **GO: zero Critical, zero Important findings.** A second, separate reviewing agent (distinct from both the implementer and the WeakSet reviewer) independently confirmed the authentication/entitlement/scope-enforcement claims above by reading the route code directly, re-ran the route's own test suite, re-ran the `apps/web` typecheck, and confirmed the rate-limit-before-scope-resolution ordering and the uniform-404 convention. One Minor/Informational note was recorded: the "client-supplied-id-is-ignored" route-level test can only prove the fields are inert at the route layer (the actual document-authorization guarantee is proven one layer down, in `packages/core-tutoring`'s own already-reviewed `scope.ts`/`chunkAuthorization.ts` tests) — not a defect, an architectural note about where each guarantee is actually tested. |
| Full `apps/web` test suite | Reported as **78 test files, 889 tests, all passed** — no regression anywhere in the application from this change. |
| `apps/web` typecheck | Reported as **clean**, zero errors (two real `unknown`-type errors were found and fixed in the route's body-parsing logic during implementation, before this result). |
| Existing worktree preservation | The four pre-existing modified tracked files present at the start of this work (`apps/web/app/access/[productId]/page.tsx`, `apps/web/components/access/MarkLessonComplete.test.ts`, `apps/web/components/access/MarkLessonComplete.tsx`, `apps/web/components/access/TopicDetailView.tsx`) were preserved unmodified throughout every phase of this implementation. |
| Authorized additions (exact) | `apps/web/package.json` (+1 line: `"@acos/core-tutoring": "workspace:*"`), `pnpm-lock.yaml` (+19 lines, produced by a real `pnpm install --no-frozen-lockfile` run, not hand-edited), the new route file and its co-located test, and the new `packages/core-tutoring/` package (21 files). |
| Commits / pushes / deployment | **None occurred at any point in this work.** |

---

## 3. Explicit Limitations (outstanding, not resolved by Gate 1)

1. **Real PDF content sourcing and ingestion are not implemented.** `packages/core-tutoring`'s retrieval component operates over an injected in-memory corpus; no code path extracts text from a real R2-stored PDF yet.
2. **As a direct consequence, real requests through the wired route currently correctly `REFUSE`** rather than answer (empty corpus → no retrieval candidates → `UNSUPPORTED` disposition) — this is safe behavior, not a defect, but means the route has no functional answering capability yet beyond proving the security/authorization wiring.
3. **Usage ledger and rate-limit values are explicit placeholders** (e.g. the route's inline `ask-topic:user` policy), pending the Product Owner decisions still open at CMS-PO-017 §13 items 3 (per-user question limit) and 4 (monthly spend ceiling / pilot budget).
4. **Some Phase 2 (WeakSet fix) adversarial review coverage relied on code inspection rather than fresh executed probes** — that reviewer disclosed, honestly, that an attempt to write an ad-hoc probe test file was blocked by the system's own permission classifier, and that their Step 4 adversarial reasoning was therefore static (code-reading-based) rather than freshly executed for every probe, while the core reproduction of the original exploit and the existing test suite re-run were both genuinely executed.
5. **Stage 2 Gate 1 completion does not prove production readiness.** It demonstrates that the authorization/allow-list/fail-closed design holds through every path the current test suites exercise, using synthetic fixtures and deterministic fake generation. It does not demonstrate behavior under real Plus PDF content, real learner traffic, real provider latency/failure modes, or production-scale load.

---

## 4. Authorization Boundaries (restated, unchanged by this record)

- Stage 2 Gate 1 is complete, per the evidence recorded above.
- **Stage 3 is NOT authorized** by this record — see the separate, explicitly-marked proposal: `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md`.
- **Stage 4 is NOT authorized.**
- **External inference is NOT authorized** — every component shipped in Gate 1 uses deterministic fake implementations only.
- **Real learner data processing is NOT authorized.**
- **Privacy Option B — Restricted External Processing — remains in force**, unchanged by this record.
- Any new provider, budget, data-processing, or architecture decision still requires its own separate, explicit Product Owner approval.
- **The existing C07 verifier-experiment authorization (`CMS_PO_018_C07_VERIFIER_EXPERIMENT_AUTHORIZATION.md`) is not expanded, reinterpreted, or superseded by this record** — it remains its own narrowly-scoped, not-yet-executed authorization, unrelated to Stage 3 or general inference permission.

---

## 5. Traceability

- Authorization source: `CMS_PO_018_STAGE2_IMPLEMENTATION_AUTHORIZATION.md`, scope defined in `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md`.
- Architecture basis: `CMS_PO_018_AI_TUTORING_ARCHITECTURE_EVOLUTION_PO_DECISION.md` §12/§12a (Architecture Option B, the 12 mandatory conditions).
- Retrieval technology basis: `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md` (Option C — replaceable interface, lexical default, no embedding commitment made).
- Privacy basis: `CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md` (Privacy Option B — unaffected, unchanged, by this record).
- Condition-level evidence basis: `CMS_PO_018_CONDITIONS_TO_EVIDENCE_TRACEABILITY_MATRIX.md`, `CMS_PO_018_STAGE2_READINESS_ASSESSMENT.md`.
- This record does not modify, supersede, or close any of the above — it is a new, separate completion record referencing them.

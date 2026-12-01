# Governance Record: AI Tutoring Integration & MVP Scope (CMS-PO-017)

**Type:** Product Owner decision — **APPROVED (architecture direction only) + Phase 1 engineering task authorized.** This record formalizes the integration direction for DeepTutor-derived retrieval capabilities into ACOS Plus (Learn). It does not amend or supersede any existing CMS-PO record.

**Status: APPROVED — Option D (§3) is approved as the direction for future ACOS AI Tutoring development, and a single bounded Phase 1 retrieval-prototype task is authorized (§17a). This approval does NOT authorize production integration, does NOT resolve any item in §13, and does NOT authorize anything beyond the Phase 1 prototype described in §17a.**

---

## 1. Context / problem statement

ACOS's Plus (Learn) product already has a dedicated per-topic page (`apps/web/components/access/TopicDetailView.tsx`, CMS-PO-013) with a visible but **inert** "Ask about this topic" placeholder — a static `Card` with a `Bot` icon and a `Badge variant="muted">Soon<`/`Badge>`, carrying `data-topic-id={topic.id}` specifically so a future AI-backed implementation has the topic/document mapping it needs without new schema. No AI backend, retrieval pipeline, or vector store exists anywhere in this repository today (confirmed by direct code investigation — repo-wide search for "deeptutor" returns exactly one hit: that placeholder's own comment).

A Phase 0 feasibility assessment (2026-11-18, read-only investigation of both the ACOS codebase and the actual `https://github.com/HKUDS/DeepTutor` source — see §16) evaluated whether and how to build the AI tutoring feature that placeholder anticipates, by reusing DeepTutor's document-ingestion/retrieval capabilities rather than building that layer from scratch. That assessment is complete and is being formalized into this governance record before any implementation is authorized, per `CLAUDE.md` §4 (approved architecture must not be changed without authorization) and §4.1 (governance record discovery/creation before implementing features).

ACOS's three product tiers, for scope clarity: **Plus — Learn** (AI learning, courses, topics, learning resources — the product this record concerns), **Pro — Build** (project blueprints), **Max — Earn** (AI Client Finder / opportunity discovery, unaffected by this record).

## 2. Options considered

- **Option A — Deploy DeepTutor as a separate application/service.** ACOS calls DeepTutor's own FastAPI backend (and only its backend, never its frontend) over the network through a controlled integration layer. Fastest to a working prototype if DeepTutor's REST API shape fits as-is; carries the full ops/security surface of a second application (Redis, optional PocketBase, DeepTutor's own auth/rate-limiting code — which Phase 0 found to be **disabled by default** and **single-tenant-by-default** in DeepTutor's own source).
- **Option B — Embed DeepTutor backend modules directly inside ACOS infrastructure.** Rejected at the feasibility stage: entangles a Python dependency graph inside a TypeScript monorepo's deploy/runtime, and runs DeepTutor's own auth-adjacent code inside ACOS's trust boundary.
- **Option C — Fork and adapt DeepTutor as an ACOS-specific fork.** Rejected at the feasibility stage: creates a permanent upstream-merge tax a solo developer cannot sustainably absorb, and does not reduce the auth/security concerns of Options A/B.
- **Option D — Selectively reuse DeepTutor's retrieval-related libraries/components (PDF parsing, chunking, FAISS vector retrieval) inside a small, ACOS-owned Python service, with ACOS building and owning its own AI Gateway, authorization, and user interface.** DeepTutor's frontend, its own authentication/multi-user layer, and unrelated features (quiz, notebook, co-writer, video-learning, multi-agent CLI) are explicitly **not** adopted.

## 3. Selected option

**Option D — Selective Retrieval Reuse** is **APPROVED** as the direction for future ACOS AI Tutoring development, consistent with the Phase 0 assessment and with no conflicting existing decision found in `requirement/` or `docs/` (targeted search performed; see §16). The architectural boundaries restated below are binding on this approval:

- ACOS owns authentication.
- ACOS owns user identity.
- ACOS owns subscriptions and entitlements.
- ACOS owns course, topic, and document access authorization.
- ACOS owns the future AI Gateway.
- ACOS owns the learner-facing UI.
- ACOS CMS/R2 remains the source of truth for topic documents.
- Retrieval indexes are derived data only.
- DeepTutor's complete application, frontend, authentication, multi-user system, notebook, quiz, multi-agent, and video-learning features are **not** approved for adoption.

**No permanent dependency on DeepTutor or its libraries is committed by this approval.** This approval authorizes evaluating them under the bounded Phase 1 task (§17a) only — it does not authorize production integration, and it does not resolve any item in §13.

## 4. Rationale

- ACOS already owns the parts of this problem that matter most for governance and security: authentication, sessions, subscriptions, entitlements, CMS course/chapter/topic structure, and PDF storage/delivery (Cloudflare R2, signed URLs). Option D is the only option under which ACOS never has to reconcile a second, foreign authentication/authorization system with its own — DeepTutor's API/auth layer is simply never run.
- DeepTutor's own security posture, as found in its source (Apache-2.0, `https://github.com/HKUDS/DeepTutor`): request-rate-limiting/attack-pattern middleware is **disabled by default**; self-registration is bootstrap-only (single-tenant-by-default); operational secrets are read from a mutable JSON file in its data volume rather than environment variables. None of this is acceptable to expose directly to ACOS's paying learners, under any option — but only Option D avoids inheriting it at all, rather than needing to detect, disable, or wrap it.
- A solo-developer maintenance burden is the binding constraint across every option (Section 5.6 scope of `CLAUDE.md`, and the realities of a one-person team). Option D has the smallest permanent footprint: a handful of well-scoped Python libraries (PDF parsing, chunking, FAISS), not an entire second application with its own release cadence to track.
- ACOS already has a reusable pattern for exactly this kind of problem — `packages/core-research/src/` (adapter-per-provider + factory + cross-provider fallback, built for the Client Finder product's LLM usage) — that Option D's AI Gateway can extend rather than invent from scratch.

## 5. Product scope

This record concerns **Plus (Learn) only**. It authorizes no change to Pro (Build) or Max (Earn), and no change to any existing entitlement, CMS, authentication, or payment behavior for any product tier.

## 6. MVP boundaries

- One ACOS Plus learning course.
- Three topics initially (expansion to five permitted only if separately justified — exact course/topic IDs are **unresolved**, see §13).
- One PDF per topic for the MVP (ACOS's existing `content_items` CONTAINER/ASSET model already supports multiple PDFs per topic structurally; multi-PDF-per-topic UI/retrieval is explicitly deferred past MVP).
- Topic-scoped question-and-answer only.
- Answers grounded in the topic's approved learning document only.
- Source references including PDF page numbers.
- A clear, explicit response when no relevant evidence is retrieved (never a silent fallback — see §9).
- Defined failure and retry states, visible to the learner.
- Internal testing (not learner-facing) before any learner rollout.
- Explicitly **not** in MVP scope: DeepTutor's own frontend, quiz/assessment, notebook, co-writer, video-learning, multi-agent CLI, the "research"/arxiv feature, GraphRAG/LightRAG, PocketBase, DeepTutor's own authentication.

## 7. Security and authorization requirements (binding on any future implementation authorized against this record)

1. ACOS authentication (`requireUser`, the `acos_session` cookie, `packages/core-identity/src/session.ts`) remains authoritative. No parallel or DeepTutor-derived authentication is introduced.
2. ACOS entitlement checks (`packages/core-entitlements`, `packages/core-subscriptions/src/cmsAccess.ts`, `apps/web/src/server/cmsAccessGate.ts`) remain authoritative and unmodified.
3. Topic access must be verified server-side, using ACOS's existing entitlement-filtered content resolution, **before** any retrieval or LLM request is made — not after, and not client-side.
4. The retrieval layer must receive a strict, explicit allow-list of the document(s) belonging to the authorized topic for that request. It must never be given implicit or broad access to the full document corpus.
5. Cross-topic document leakage (a question asked on Topic A ever retrieving content ingested from Topic B's PDF) must be explicitly prevented by design and explicitly tested before any learner-facing rollout.
6. The retrieval/ingestion service must not be publicly exposed on the internet; it is reachable only from ACOS's own backend, over a private network or an internally-scoped credential.
7. API keys and other secrets for any LLM/embedding provider must be managed through ACOS's existing secret-management approach (environment variables, as already used for R2 credentials) — **never** through a mutable application-JSON-settings file, which is the pattern Phase 0 found and explicitly flagged in DeepTutor's own deployment model.
8. Rate limiting and usage/cost limits (per-user and global) must exist and be verified working **before** any learner outside internal testing is given access.
9. Privacy implications of sending learner questions and topic PDF context to a third-party AI provider must be explicitly addressed — disclosed to learners and decided by the Product Owner — before any such data leaves ACOS's infrastructure. This is **not** resolved by this record; see §13.

## 8. AI grounding requirements

The MVP must, by design:

- Answer strictly from the selected topic's approved material — never from unrelated course documents, and never from the underlying model's unrestricted general knowledge.
- Return page/source references wherever the retrieval/LLM pipeline supports doing so.
- Explicitly state when the available material does not adequately answer the question asked, rather than guessing or extrapolating.
- Surface a clear, learner-visible error if retrieval or the AI provider call fails — never a silent or misleading "success" state.
- **Never** silently fall back to an unrestricted general-knowledge answer when grounding in the topic's document fails. A failed-to-ground response must look like a failure, not a confident answer.

## 9. Usage and cost controls

The following must each be an explicit, separately recorded Product Owner decision **before any public (non-internal) learner access** is granted. None of them is decided by this record, and none is invented here:

- LLM provider and model — **unresolved**.
- Embedding provider and model — **unresolved**.
- Per-user question limit (daily or otherwise) — **unresolved**; a cap mechanism is required, but no specific number is set by this record.
- Monthly AI spend ceiling — **unresolved**; no figure is set by this record.
- Usage/token/cost tracking — required in principle (reusing ACOS's existing `packages/observability` and `packages/rate-limit` patterns is the recommended mechanism, not a committed design); the concrete schema/table is a future engineering task, not authorized here.
- Abuse protection beyond the per-user cap — **unresolved**, no specific mechanism committed.
- Pilot budget — **unresolved**; no dollar figure is set by this record.

## 10. Document ingestion and lifecycle requirements

- ACOS's existing CMS/Cloudflare R2 storage (`content_items.storage_key`) remains the **source of truth** for topic documents. Any retrieval index built from those documents is **derived data**, never a second source of truth.
- Document replacement (ACOS's existing `createReplacementAsset`/`updatePendingReplacement` lifecycle, migration 0066) must eventually invalidate or update the corresponding retrieval index entry — the specific mechanism (synchronous vs. asynchronous re-ingestion) is **unresolved**, see §13.
- Document archival (`status = 'ARCHIVED'`, existing `archived_at` field) must eventually result in that document's content being removed from retrieval — exact mechanism **unresolved**.
- Cross-topic retrieval must not occur (restated from §7.5 — this is both a security and a data-lifecycle requirement).
- Asynchronous re-ingestion (e.g., via ACOS's existing `apps/worker` poll-loop pattern, as used by `cmsCleanup/`) is preferred **where it does not compromise correctness or risk serving a stale document as current** — this is a preference stated for a future engineering design to evaluate, not a committed architecture.

## 11. Risks and mitigations

| Risk | Mitigation (direction, not implementation) |
|---|---|
| Cross-topic document leakage | Explicit per-request document allow-list (§7.4), tested before rollout (§7.5) |
| Uncontrolled LLM spend | Per-user cap + usage tracking + spend ceiling, all required before public access (§9) — exact figures are a separate PO decision |
| DeepTutor's disabled-by-default security hardening | Option D avoids running DeepTutor's own API/auth layer entirely (§4) |
| Secrets-in-mutable-JSON pattern | Explicitly prohibited; ACOS's existing env-var secret management is required instead (§7.7) |
| Hallucinated or ungrounded answers eroding learner trust | Strict grounding + explicit "no answer found" + no silent general-knowledge fallback (§8) |
| Solo-developer maintenance burden of a second (Python) runtime | Option D scopes the new service to a small, fixed set of libraries, not DeepTutor's full application (§4) |
| Learner data (questions, document context) sent to a third-party AI provider without disclosure | Explicit privacy decision required before any such data leaves ACOS infrastructure (§7.9, §13) |
| Scope creep toward DeepTutor's quiz/notebook/multi-agent/video features | Explicitly out of scope for MVP (§6, §12) |

## 12. Explicitly out-of-scope items

- DeepTutor's own frontend application.
- DeepTutor's own authentication, user management, and multi-user/multi-tenant layer.
- Quiz/assessment, notebook, co-writer, video-learning, and multi-agent CLI features.
- GraphRAG/LightRAG and any other experimental DeepTutor capability.
- PocketBase or any DeepTutor-bundled BaaS.
- Any change to Pro (Build) or Max (Earn) product behavior.
- Any change to existing ACOS authentication, entitlement, payment, or CMS schema/migration logic.

## 13. Unresolved decisions (NOT decided by this record — OPEN / NEEDS PRODUCT OWNER DECISION)

- Which LLM provider/model will be used.
- Which embedding provider/model will be used.
- Exact daily (or other interval) per-user question limit.
- Exact monthly AI spend ceiling / pilot budget.
- Exact pilot course and topic IDs.
- Whether learner questions and topic document context may be sent to third-party AI providers, and under what privacy disclosure to learners.
- Exact retrieval technology/dependency selection (this record recommends evaluating DeepTutor's libraries per Option D, but does not commit to them — see §3).
- Whether re-ingestion on document replace/archive is synchronous or asynchronous.
- Production deployment infrastructure for the Python retrieval/ingestion service.

None of the above is to be silently decided during implementation. Each requires its own explicit Product Owner decision, which may itself warrant a further governance record.

## 14. Consequences

Option D is now the authorized architecture direction for future ACOS AI Tutoring development. A single, bounded Phase 1 prototype task (building and manually validating a standalone, isolated PDF ingestion + retrieval experiment, with no ACOS integration) is authorized under §17a. This approval does not authorize Phase 2 or any later phase, does not authorize production integration, and does not resolve any item in §13 — each remains its own future decision, to be made (or not) based on Phase 1's evidence.

## 15. Relationship to existing governance

No existing CMS-PO record addresses AI tutoring, DeepTutor, an AI gateway, or topic-scoped AI Q&A. A targeted search of `requirement/` and `docs/` for these terms, performed before drafting this record, found no conflicting or overlapping decision. This record does not amend, supersede, or otherwise alter CMS-PO-001 through CMS-PO-016, `requirement/PLUS_PRO_MAX_CMS_IMPLEMENTATION_SPEC.md`, or any Client Finder (Max/Earn) governance record.

## 16. References

- Phase 0 feasibility assessment (read-only investigation, 2026-11-18): verified ACOS's actual authentication, entitlement, CMS `content_items` hierarchy, R2-backed PDF delivery, and the existing inert "Ask about this topic" placeholder in `TopicDetailView.tsx`; verified DeepTutor's actual source at `https://github.com/HKUDS/DeepTutor` (architecture, AI capabilities, infrastructure requirements, security posture, Apache-2.0 licensing). That report is the evidentiary basis for §§2–4, §7, and §16 of this record, and is held outside this repository (session scratchpad) as working material, not as a governance record itself.
- `apps/web/components/access/TopicDetailView.tsx` — existing inert placeholder this record's eventual implementation would replace.
- `packages/core-cms/src/contentItemRepository.ts`, `packages/db/prisma/migrations/0062_cms_content_items/` — existing CMS hierarchy this record's document mapping relies on without modification.
- `packages/core-research/src/` — existing multi-provider LLM adapter pattern this record proposes extending rather than duplicating.
- `CMS_PO_013_TOPIC_DETAIL_DEDICATED_PAGE_PO_DECISION.md` — the record that introduced `TopicDetailView.tsx` and the per-topic page this record's feature would extend.

## 17. Engineering authorization boundary

This record authorizes **only**: (a) its own existence/content, and (b) the single bounded Phase 1 task defined in §17a below. It does **not** authorize any of the following, each of which still requires its own separate, explicit Product Owner and/or engineering authorization:

- Modifying `apps/web`, `apps/worker`, or any existing `packages/*`.
- Modifying authentication, session, entitlement, subscription, or CMS repository/access-gate code.
- Modifying `TopicDetailView.tsx` or any other existing ACOS source file.
- Creating any new ACOS API route.
- Creating any database migration or usage-tracking table.
- Implementing an AI Gateway or any provider adapter.
- Integrating any retrieval service into ACOS.
- Implementing learner-facing Q&A or chat UI.
- Adding LLM answer generation.
- Deploying any service, or modifying production Docker/deployment configuration.
- Adding any API key, secret, or credential anywhere in this repository or its infrastructure.
- Committing or pushing any change.
- Proceeding to Phase 2 or any later phase.

### 17a. Phase 1 authorization — isolated retrieval prototype (the only engineering work authorized by this record)

**Objective:** produce evidence on whether topic-document retrieval (PDF parsing with page-level text, chunking, indexing, and passage retrieval with source-page metadata) works reliably against real ACOS topic PDFs — not to build the AI Tutor, and not to generate conversational AI answers or integrate an LLM.

**Explicitly authorized:**
- A small, isolated prototype directory, kept outside `apps/web`, `apps/worker`, and `packages/*` (e.g. in a scratch/working location, not the production runtime).
- Prototype-specific source files, a dedicated Python environment/dependency manifest scoped to the prototype only, and installation of only the dependencies the experiment needs.
- Prototype tests, local evaluation reports, performance measurement, and comparison of retrieval approaches if needed.
- Reading (read-only) 1–2 real ACOS topic PDFs already present locally in this repository (e.g. under `apps/web/content/ai_income_99/`) — no CMS/API/database access, no production credentials, no bypass of CMS authorization.
- Documenting findings and a recommended next step (not executing it).

**Explicitly prohibited (restated from §17, binding on Phase 1 specifically):** everything listed in §17 above, plus: no external paid API usage or recurring cost without a separate, explicit stop-and-request-authorization step; no arbitrary remote document URLs; no filesystem access outside the prototype's own data directory; no production secrets or production database connections; no authentication/authorization system of its own; no learner-account integration.

If the dataset, environment, or scope boundary cannot be satisfied as written, Phase 1 must stop and report the blocker rather than substituting an unapproved workaround.

## 18. Approval

**APPROVED.** Option D (§3) is approved as the architecture direction for future ACOS AI Tutoring development. The single Phase 1 task in §17a is authorized to proceed. All unresolved items in §13 remain unresolved and are not decided by this approval. No production integration is authorized.

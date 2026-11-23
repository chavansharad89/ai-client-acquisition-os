# CMS-PO-018 — Stage 3 Authorization Proposal

**Status: DRAFT — PENDING PRODUCT OWNER APPROVAL.** This is a proposal only. It does not authorize Stage 3 implementation, any code change, any dependency installation, any external provider call, or any real learner-data processing. It builds on the completed and independently-reviewed Stage 2 Gate 1 work recorded in `CMS_PO_018_STAGE2_GATE1_COMPLETION_RECORD.md`.

**Naming/duplication check performed first:** no existing `requirement/` file proposes Stage 3 work. This is a new document.

**Label discipline, maintained from every prior document in this research line — four separate "Option" systems exist and must never be conflated:**
- Integration-strategy **Option D** (CMS-PO-017) — selective reuse of DeepTutor-derived capabilities. Approved, unaffected.
- MVP-scope **Option A** (Phase 1 Consolidated Findings §11) — the original, now-superseded retrieval-only direction.
- Architecture **Option B** (CMS-PO-018 §12/§12a) — the currently-selected LLM-grounded generation architecture this proposal extends.
- **Privacy Option B** (CMS-PO-017 Third-Party AI Data Privacy decision) — Restricted External Processing. Unaffected by this proposal; see §D below.
- **Retrieval Technology Option C** (CMS-PO-017) — defer final retrieval selection, lightweight lexical as default, replaceable interface. Preserved unchanged by this proposal; see §B below.

---

## A. Real PDF Ingestion and Synchronization

**Document-chunks ownership — RESOLVED (2026-11-20).** The Product Owner has selected Decision 1 — Option A (CMS-owned lifecycle, tutoring-owned derived chunks), formally recorded in `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` — that record is authoritative; it is not reproduced here beyond this cross-reference. This resolves the architecture-ownership question §A's design below already anticipated (CMS/R2 remain authoritative for the document, `content_items`/R2 remain the single source of truth); it does not authorize implementing it — the physical schema and indexes for `document_chunks` remain outstanding engineering decision #1 in that record. **Stage 3 implementation has since been boundedly authorized** — see Authorization Boundaries below and `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md` (2026-11-22).

**Authoritative source (existing, unmodified — re-verified present at the time of writing):** `packages/core-cms/src/contentItemRepository.ts` (the `content_items` CONTAINER/ASSET hierarchy) and `packages/core-cms/src/r2AssetStorage.ts` (R2-backed PDF storage, signed-URL mechanism). This proposal does not introduce a second source of truth for documents — `content_items`/R2 remains authoritative.

**Proposed design (not implemented by this document):**
- **Ingestion/extraction:** a new, additive ingestion step that reads a topic's authorized `ASSET` children (the same relationship `scope.ts`'s `resolveTopicDocumentScope` already resolves), fetches each via the existing R2 mechanism, and extracts page-level text — reusing the page-aware chunking pattern already built in `packages/core-tutoring/src/chunking.ts`, rather than building a second chunker.
- **Page mapping / chunk provenance:** every chunk must carry its source `content_items.id` and page number, exactly as `chunking.ts` already does for its in-memory test corpus — extending this to real PDF text, not redesigning it.
- **Replacement/archival/lifecycle invalidation:** build on the existing migration-driven replacement lifecycle (`createReplacementAsset`/`updatePendingReplacement`, established in prior CMS migrations) and archival (`status = 'ARCHIVED'`, `archived_at`) — when a document is replaced or archived, its derived chunks must be invalidated or re-ingested, never left servable as stale content. Stage 1/1.1/2's own prior finding (a disclosed, untested skip in every phase to date) is that this specific lifecycle-invalidation behavior has never been tested against a running system — it remains the single largest untested item carried forward into this proposal.
- **Allow-list enforcement must extend unweakened:** the chunk-level authorization re-check already proven in Stage 2 Gate 1 (`chunkAuthorization.ts`) must apply identically to real-content chunks — no new code path may bypass it, and no ingestion-time shortcut may pre-trust a chunk's authorization.
- **Preventing stale/unauthorized chunks from entering retrieval:** propose that ingestion write to a derived index keyed by `content_items.id`, with retrieval always re-validating against the live, server-resolved allow-list at request time (not trusting an index entry's own recorded authorization) — consistent with Stage 2 Gate 1's existing "never trust a listed child without independent re-verification" pattern in `scope.ts`.

## B. Retrieval and Evidence Sufficiency

- **Preserve the already-implemented replaceable retrieval interface** (`packages/core-tutoring/src/retrieval.ts`'s `DocumentRetriever` interface, `LexicalDocumentRetriever` as the concrete default) — Stage 3 should extend this interface's implementation to operate over real ingested content, not redesign the interface itself.
- **Preserve Retrieval Technology Option C exactly as approved:** lightweight lexical retrieval remains the initial default; final retrieval technology selection (whether lexical remains sufficient at real-content scale, or a different approach is warranted) **remains explicitly deferred** — this proposal does not silently commit to embeddings or any other method.
- **Preserve evidence sufficiency, no-answer behavior, independent verification, and page citations** exactly as already built and tested in `sufficiency.ts`/`verification.ts`/`chunking.ts` — Stage 3 extends these over real content; it does not redesign their contracts.
- **Cross-topic and cross-user isolation tests must be added at real-content scale.** Gate 1's isolation tests (independently reviewed and confirmed substantive) used synthetic fixtures with a small number of topics/users. Stage 3 should add the equivalent tests against real ingested `content_items` data, to confirm the guarantee holds when document volume and topic count are no longer trivially small.

## C. Usage, Rate Limits, and Cost Controls

**Items 3 and 4 — RESOLVED (2026-11-20; timezone and counting policy further resolved by amendment, also 2026-11-20).** The Product Owner has approved exact values for both, formally recorded in `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md` (CMS-PO-017-DEC-003/004, amended §12) — that record is authoritative; it is not reproduced here beyond the resulting requirements:
- **Item 3 — per-user question limit: 20 questions per user per day**, enforced service-wide (not per-topic/session).
- **Daily (and monthly) reset boundary: `Asia/Kolkata` (IST), midnight 00:00:00 IST** — server-side, timezone-aware only; client/device clocks are never authoritative. (Resolved by §12 of the decision record; previously an open implementation detail.)
- **Question-counting policy: count once on acceptance for processing, outcome-independent** — a successful answer, an explicit no-answer, an insufficient-evidence refusal, and a post-acceptance generation failure are all "already counted," none adds a second count; auth/entitlement failures and pre-acceptance invalid-request rejections never count; a transport retry or internal provider retry of the *same* accepted request adds no additional count (enforced via a mandatory server-side idempotency identifier, never a client-asserted one); a genuinely new question counts one additional. (Resolved by §12; previously an open implementation detail.)
- **Item 4 — monthly spend ceiling: ₹500 per calendar month**, aggregate across the entire service (not per-user), a hard ceiling rather than a spending target, accounted in the same `Asia/Kolkata` boundary as the daily reset.
- **Cross-month reservation-reconciliation and limit-reached recovery/communication behavior — RESOLVED (2026-11-20).** The Product Owner has selected Decision 2 — Option A (acceptance-month accounting) and Decision 3 — Option A (graceful suspension), formally recorded in `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`, which is authoritative and not reproduced here beyond this cross-reference. **The production, persistent accounting mechanism's storage technology — RESOLVED at the design level (2026-11-22).** The Product Owner approved Decisions A-D in `CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md` (Decision ID `CMS-PO-018-STAGE3-GATE-A-001`): PostgreSQL storage; an HMAC-SHA256 idempotency-key digest with key versioning (raw key never persisted); an `ON DELETE RESTRICT ON UPDATE CASCADE` user foreign key; and the revised insert-conflict recovery/reclassification transaction design. This resolves the design-level gap `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`'s own outstanding engineering decisions #2-#4 identified. **This does not authorize implementation** — PostgreSQL persistence, migrations, and code changes remain separately gated by `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`'s own terms, and Gate B's real-PostgreSQL concurrency-test execution remains entirely separate and unexecuted.
- **Idempotency-replay behavior and answer-content/idempotency retention — RESOLVED (2026-11-20).** The Product Owner has selected a stable "answer no longer available" replay response (never regenerating, never double-counting or double-billing) and permanent idempotency protection alongside audit metadata, with a 30-day answer-content retention window, formally recorded in `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`, which is authoritative and not reproduced here beyond this cross-reference. This does not select the production accounting mechanism's storage technology (unchanged open item, above) or the privacy-preserving idempotency-identifier representation that record's Decision 2 requires engineering to separately assess.

**This resolution satisfies the gate this proposal's own acceptance-criteria table (below) sets for the usage-accounting workstream** — it may now proceed past the design stage, subject to the remaining open implementation details above being confirmed (not invented) as implementation proceeds.

**Design requirements (shape, not further values) proposed for Stage 3:**
- Per-user usage accounting, extending `packages/core-tutoring/src/usageLedger.ts`'s existing (explicitly disclosed as process-local, non-persistent) design into a real, persistent mechanism enforcing the approved 20/day figure, reset at `Asia/Kolkata` midnight, counting on acceptance per §12's table above — a database-backed ledger table would be a new schema element requiring its own explicit authorization, separate from this proposal.
- **Idempotent acceptance:** every accepted question carries a unique request/idempotency identifier; the server (never the client) deduplicates transport/internal retries of the same accepted request against it, per the decision record's §12.3 — a client-supplied identifier is a dedup key only, never an authorization or identity claim.
- Request-rate limits reusing the existing `apps/web/app/api/learn/.../ask/route.ts`'s rate-limit-before-scope-resolution pattern (already built and reviewed in Gate 1), with its numeric policy updated to reflect the approved 20/day figure once implemented.
- Concurrency controls to prevent a single user or a burst of requests from causing unbounded parallel work before rate-limiting takes effect, and to prevent concurrent requests — including concurrent retries of the same accepted request — from jointly exceeding either the 20/day question limit or the ₹500/month spend ceiling (atomic check-and-reserve, per the decision record's §6 and §12.3).
- Cost visibility: a reporting mechanism (not yet designed) so the Product Owner can observe actual usage/spend against the approved ₹500 ceiling once any real provider is eventually authorized — out of scope for Stage 3 itself if Stage 3 remains deterministic-fake-only (see §D).
- **Fail-closed behavior when limits or accounting services are unavailable:** if the usage-accounting mechanism cannot be reached or cannot confirm a user/service is within the approved limits, the request must be rejected, not silently allowed — consistent with every fail-closed principle already established and independently verified in Stage 2 Gate 1, and restated as a hard requirement in the new decision record.

## D. Provider and Privacy Constraints

**Privacy Option B — Restricted External Processing — remains in force, unchanged by this proposal:**
- No real learner questions, personal data, learner conversation history, or unapproved Plus PDF excerpts may be sent to any external provider under this proposal.
- Only synthetic and explicitly-approved non-personal content may be used for any testing under Stage 3, exactly as in Stage 2 Gate 1.
- **This proposal does not request or make any provider call, does not request any credential, and does not propose selecting a production LLM or embedding provider.** CMS-PO-017 §13 items 1 (LLM provider) and 2 (embedding provider — likely moot under Architecture Option B, per the Remaining Decisions Closure Plan's own finding) remain open, separate Product Owner decisions.
- **Ordinary Plus learning functionality must remain fully independent of external AI tutoring** — Stage 3, like Stage 2, must not make any existing Plus feature depend on or be gated by the AI tutoring capability's availability.

## E. Security and Release Validation

Stage 3's own acceptance validation should cover, at minimum:
- Authentication and entitlement enforcement (extending Gate 1's proven mechanism to real-content scope).
- CMS ancestor lifecycle checks (extending Gate 1's proven mechanism).
- Strict document allow-list (extending Gate 1's proven mechanism to a real, larger document/topic population).
- Cross-topic and cross-user isolation (at real-content scale, per §B above).
- Evidence sufficiency and answer verification (over real content; Gate 1 only validated this over synthetic fixtures with deterministic fake implementations).
- Citation correctness (real page numbers, not synthetic ones).
- No-answer behavior (confirmed with real content where evidence is genuinely absent, not only with an intentionally-empty synthetic corpus).
- Abuse, rate-limit, and cost controls (per §C, once the Product Owner sets the underlying numbers).
- Error handling and observability (extending `packages/observability`'s existing PII-redaction-by-default logging pattern, not inventing a new logging mechanism).
- **Independent security review, continuing the Gate 1 pattern exactly: the implementer must not review their own Stage 3 work.** Propose the same two-reviewer structure used in Gate 1 (one review of the ingestion/allow-list-extension work, one review of any route/interface changes), with an explicit GO/NO-GO gate between implementation and any further progression, mirroring Gate 1's Phase 1→Phase 2→Phase 3 structure.
- Defined internal-test and learner-rollout gates — propose that Stage 3 itself remain internal-only (no learner access), with a separate, later authorization required before any internal pilot, and a further separate authorization (already established as a hard requirement across this entire research line) before any learner-facing rollout.

---

## Authorization Boundaries

- Stage 2 Gate 1 is complete, per the recorded evidence in `CMS_PO_018_STAGE2_GATE1_COMPLETION_RECORD.md`.
- **Stage 3 is NOT authorized** by this proposal — it is a proposal awaiting explicit Product Owner approval.
- **Stage 4 is NOT authorized.**
- **External inference is NOT authorized.**
- **Real learner data processing is NOT authorized.**
- **Privacy Option B remains in force**, unaffected.
- Any new provider, budget, data-processing, or architecture decision required by this proposal's workstreams (§C's items 3/4, §D's provider selection) requires its own separate, explicit Product Owner approval — none is granted here.
- **The existing C07 verifier-experiment authorization is not expanded, reinterpreted, or treated as permission for this proposal's work or for any broader inference** — it remains its own narrow, separate, not-yet-executed authorization.
- **`CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` (2026-11-20) resolves three architecture-level design questions this proposal's §A/§C left open (document-chunks ownership; cross-month reservation-reconciliation; budget-exhaustion behavior) but, per that record's own explicit authorization boundary, does not authorize this proposal, Stage 3, Stage 4, external inference, real learner-data processing, provider integration, internal pilot, or wider rollout — Stage 3 remained NOT GRANTED as of that record.**
- **`CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md` (Decision ID CMS-PO-018-STAGE3-AUTH-001, 2026-11-22) grants bounded Stage 3 implementation authorization**, covering six workstreams (persistent usage accounting; budget reservation/reconciliation; document ingestion and derived chunks; ingestion concurrency/lifecycle safety; retention and idempotency; testing and operational recovery), subject to five mandatory hard gates (A — production accounting design unresolved; B — PostgreSQL concurrency verification against real Postgres; C — PDF parser approval, no automatic approval of `pdfjs-dist`; D — security and isolation; E — privacy and external-inference exclusion) and eleven explicit exclusions in that record's own §5. **This supersedes the "Stage 3 remains NOT GRANTED" statements above and in `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` going forward** — Stage 4, external inference, real learner-data processing, internal pilots, and wider rollout remain NOT authorized, per that record's §5/§8.

---

## Proposed Acceptance Criteria and Release Gates (summary)

| Gate | Condition |
|---|---|
| Stage 3 implementation start | Product Owner approves this proposal; §C items 3/4 — **now resolved** (20 questions/user/day; ₹500/month, per `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md`) — no longer a precondition for the usage-accounting workstream to proceed past design |
| Stage 3 implementation complete | All §A-§E workstreams built as additive, isolated components; existing test suites (Gate 1's 37 + 12 + 889) still pass unmodified |
| Independent review passed | Two separate reviews (ingestion/allow-list; route/interface), each reporting zero Critical and zero Important findings, mirroring Gate 1's structure |
| Internal test authorization | Separate, explicit Product Owner approval, granted only after independent review passes |
| Learner pilot authorization | Separate, explicit Product Owner approval; requires provider selection (§13 item 1), a resolved privacy decision for real-content processing if still gated by Privacy Option B at that time, and resolved budget/question-cap values |

---

## Unresolved Product Owner Decisions (not resolved by this proposal)

**Items 3 and 4 below are RESOLVED** (2026-11-20, `CMS_PO_017_USAGE_LIMITS_AND_SPEND_CEILING_PO_DECISION.md`) and are retained in this list only for traceability of the original §13 numbering, with their resolution noted — they are no longer open.

1. CMS-PO-017 §13 item 1 — LLM provider/model for production use. **Open.**
2. CMS-PO-017 §13 item 2 — embedding provider/model (likely moot under Architecture Option B). **Open.**
3. ~~CMS-PO-017 §13 item 3 — per-user question limit (exact number).~~ **RESOLVED: 20/user/day, `Asia/Kolkata` midnight reset, count-once-on-acceptance counting policy (decision record §12, amended 2026-11-20).** The production persistent accounting mechanism's exact technology remains an unresolved implementation detail (see the decision record §9/§12.4) — not a reopening of this item.
4. ~~CMS-PO-017 §13 item 4 — monthly spend ceiling / pilot budget (exact figure).~~ **RESOLVED: ₹500/calendar month, aggregate, hard ceiling, `Asia/Kolkata`-bounded (decision record §12, amended 2026-11-20).** Cost attribution and the production accounting mechanism's exact technology remain unresolved implementation details (see the decision record §9/§12.4). **Cross-month reservation-reconciliation behavior and budget-exhaustion behavior are now separately RESOLVED at the architecture level by `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md` (Decisions 2 and 3, 2026-11-20)** — not a reopening of this item; the accounting mechanism's technology itself remains among that record's own outstanding engineering decisions.
5. CMS-PO-017 §13 item 5 — exact pilot course/topic IDs. **Open.**
6. CMS-PO-017 §13 item 8 — synchronous vs. asynchronous re-ingestion. **Open.**
7. CMS-PO-017 §13 item 9 — production deployment infrastructure. **Open.**
8. Whether/when to lift Privacy Option B's restriction for real-content testing (a separate, future privacy decision, not resolved by this document). **Open.**
9. ~~Whether Stage 3 itself is authorized at all (the immediate decision this proposal awaits).~~ **RESOLVED by `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`, 2026-11-22 — Decision ID CMS-PO-018-STAGE3-AUTH-001: bounded Stage 3 implementation authorization granted**, subject to that record's own five mandatory hard gates (A-E) and eleven explicit exclusions. This is not unrestricted authorization — Stage 4, external inference, real learner-data processing, internal pilots, and wider rollout remain NOT authorized.

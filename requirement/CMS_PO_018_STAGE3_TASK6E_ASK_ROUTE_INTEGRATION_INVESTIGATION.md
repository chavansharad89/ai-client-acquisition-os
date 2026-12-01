# CMS-PO-018 — Task 6E Ask-Route Integration: Read-Only Investigation and Authorization Proposal

## Investigation and Proposal Record

**Decision ID:** none assigned — this is a read-only investigation and proposal, not a Product Owner decision. No decision ID is invented here.
**Status:** PROPOSAL ONLY — NOT APPROVED. Task 6E has not been authorized for implementation. This record does not authorize, imply authorization for, or constitute approval of any work described in it.
**Scope:** Task 6E-A — read-only investigation of the current ask-route/tutoring-pipeline integration state, and a bounded implementation proposal for Product Owner review.
**Prepared:** 2026-11-23, via direct task text: "Task 6E-A — Ask-Route Integration: Read-Only Investigation and Authorization Proposal."

**Naming/duplication check performed first:** no existing `requirement/` file records this investigation. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch **Privacy Option B**, **Architecture Option B**, **Integration Strategy Option D**, **Retrieval Technology Option C**, the three Stage 3 Architecture Decisions, the Idempotency Replay and Retention Decision, Gate A-E of `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md`, the Text-Asset Option D Decision, the Raw-Object Read Boundary Decision, `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`, `CMS-PO-018-STAGE3-TASK6D-GENERATION-001`, or the Task 6D-B acceptance record — none is reinterpreted, reopened, or superseded here. This document only investigates and proposes; it decides nothing.

---

## 0. Preflight Verification

- **Branch:** `feature/client-intent-discovery-complete` — confirmed.
- **HEAD:** `3750d8e6c2d534a43fb848ffce62aebe9f517481` (`3750d8e`) — confirmed.
- **Working-tree status:** `git status --short` — **18 lines**, confirmed, matching the baseline left after the Task 6D-B commit exactly (modified: `apps/web/app/access/[productId]/page.tsx`, `apps/web/components/access/MarkLessonComplete.{tsx,test.ts}`, `apps/web/components/access/TopicDetailView.tsx` — unrelated Learning Progress work-in-progress; untracked: `.claude/agent-memory/`, `apps/web/components/access/TopicDetailView.test.ts`, `experiments/`, and the ten `requirement/CMS_PO_017_*.md` files belonging to the separate, still-active CMS-PO-017 research line). No discrepancy found. Nothing was reset, cleaned, stashed, checked out, restored, or overwritten.

---

## A. Executive Finding

**Current state: the ask route already calls the full Task 6D-B pipeline end-to-end — but with a hard-coded empty in-memory corpus, so it can never produce a real answer today.** This is a more advanced starting point than "generation is disconnected from the route" suggests in isolation: the route (`apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts`, built under Stage 2 Gate 1 / Task 4 Phase 5, predating Task 6A-6D) already performs authentication, entitlement/topic authorization, idempotency classification, atomic accept/accounting, and calls `askAboutTopic` (Task 6D-B's own pipeline) with `DeterministicFakeAnswerGenerator`/`DeterministicFakeAnswerVerifier`/`DeterministicFakeSufficiencyClassifier` and `LexicalDocumentRetriever`. What is missing is that the retriever is wired to a permanently-empty, hard-coded `CORPUS` (`route.ts:143`), not to Task 6C-B's real PostgreSQL-backed `retrieveRelevantChunks()`. Every request therefore correctly REFUSEs with "no clear answer" — this is disclosed in the route's own comments and is the explicit, intended Stage 2 limitation, not a bug.

**Is integration technically feasible?** Yes, but it is not a trivial wiring change. The real blocker is a genuine **interface mismatch** between `askAboutTopic`'s `DocumentRetriever` dependency (synchronous, in-memory-corpus-shaped) and `retrieveRelevantChunks()` (asynchronous, PostgreSQL-backed, differently-shaped result type). See §C and §F for the specific adapter work this requires.

**Critical blockers and dependencies, in order of severity:**
1. **Governance blocker, not engineering:** `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md` (§5 status line) states its approval "does NOT authorize production integration" and authorized only "a single bounded Phase 1 retrieval-prototype task." Task 6E — wiring real retrieval into the live, reachable `/ask` route — is a materially different and larger step than anything that MVP-scope decision has approved so far. This must be explicitly re-confirmed or re-authorized by the Product Owner before Task 6E proceeds, independent of any engineering readiness.
2. **Engineering blocker:** `DocumentRetriever.retrieve()` (`packages/core-tutoring/src/retrieval.ts:22-28`) is declared and called (`pipeline.ts:48`) synchronously, with no `await` and no `Promise` in its return type. `retrieveRelevantChunks()` is `async` and does a live database round-trip. Wiring them together requires either changing `DocumentRetriever`'s interface (and `askAboutTopic`'s call site) to be async, or a different integration shape entirely — not a drop-in adapter class under the current interface.
3. **Engineering blocker:** field-shape mismatch. `RetrievedChunk` (`retrieveRelevantChunks.ts:60-66`) uses `contentItemId: string` and `sourceVersion: Date`; `DocumentChunk` (`chunkAuthorization.ts:22-28`, what `askAboutTopic`'s generation/verification layers require) uses `documentId: string` and `sourceVersion: string` (ISO-8601). A mapping function is required and does not yet exist anywhere in the codebase.
4. **Governance gate:** Gate D of `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md` requires "Independent security review... before any learner-facing exposure." Wiring real retrieval into a reachable route is a meaningful step toward exposure even while the generator/verifier remain deterministic fakes, and should trigger this gate's review requirement, not be treated as internal plumbing exempt from it.
5. **Disclosed, not yet resolved:** the 30-day content-retention/redaction job remains unimplemented (schema column only — re-confirmed directly in this investigation, see §E).

No application code, test, or migration file was modified to produce this finding.

---

## B. Existing Request Flow (current source, traced directly)

All line references are to the file as it exists at HEAD `3750d8e`.

1. **Authentication** — `requireUser(identity, readSessionToken(request))` (`route.ts:168`). Throws `UnauthenticatedError`, caught at the bottom of the handler and converted to a 307 redirect to `/access/login` (`route.ts:309-311`).
2. **Transport hardening** — Content-Type must be exactly `application/json` (`route.ts:170-173`); `Origin`, if present, must match `APP_BASE_URL` (`route.ts:174-177`). Both failures collapse into the same uniform `404 NOT_FOUND`.
3. **Rate limiting** — `checkLimits([{ identifier: userId, policy: ASK_TOPIC_USER_POLICY }])`, 20 requests per 10 minutes per user (`route.ts:137-141, 179-185`). Runs **before** scope resolution (confirmed by `route.test.ts:457-475`, "without ever reaching scope resolution").
4. **Request validation** — `question` must be a non-empty string ≤ 2000 chars (`route.ts:193-201`); any other shape (missing, empty, oversized, or absent) is the same uniform 404. The body's `documentId`/`allowedDocumentIds` fields, if a caller forges them, are never read (`route.test.ts:418-433` proves this directly).
5. **Topic/document scope resolution** — `resolveTopicDocumentScope({ subscriptionPeriods, contentItems }, userId, params.productId, params.topicId)` (`route.ts:206`), **explicitly before accounting**, with the module header's own stated rationale: not to trust `askAboutTopic`'s internal re-resolution as a substitute for this pre-check, so an unauthorized request never reaches accounting. This throws `ScopeResolutionError` on any of: topic not accessible, not a CONTAINER, wrong product, or an empty resolved document allow-list (`scope.ts:125-160`) — all collapsed to the same uniform 404 (`route.ts:317-319`).
6. **Idempotency key presence** — a missing `Idempotency-Key` header is a 404, never a server-generated substitute (`route.ts:208-218`; confirmed never reaching accounting by `route.test.ts:497-510`, `pool.requests.length` stays 0).
7. **Atomic accept/accounting** — `acceptTutoringRequest(pool, getHmacKeys(), {...})` (`route.ts:220-228`), one PostgreSQL transaction (`acceptanceTransaction.ts:218-373`) that: looks up any existing row by idempotency-key digest across current/previous HMAC key versions; on a genuinely new key, inserts the row, then atomically increments the daily counter (capped at `DAILY_QUESTION_LIMIT = 20`, CMS-PO-017-DEC-003) and reserves the estimated cost against the monthly ledger (capped at `MONTHLY_BUDGET_CEILING_PAISE = 50_000`, CMS-PO-017-DEC-004) — all inside the same transaction, rolling back the request row too if either cap is hit. Returns one of nine `AcceptanceOutcome` kinds; the route's `switch` (`route.ts:230-269`) handles all nine explicitly, with a `never`-typed exhaustiveness check.
8. **Mark processing** — `markTutoringRequestProcessing(pool, acceptance.requestId)` (`route.ts:271`), fenced on `status = 'ACCEPTED'`.
9. **Pipeline invocation** — `askAboutTopic({ ...PIPELINE_DEPS, content: {...} }, userId, productId, topicId, question)` (`route.ts:275-281`), where `PIPELINE_DEPS` (`route.ts:145-152`) wires `LexicalDocumentRetriever` (in-memory, term-overlap ranking), `DeterministicFakeSufficiencyClassifier`, `DeterministicFakeAnswerGenerator`, `DeterministicFakeAnswerVerifier`, `InMemoryUsageLedger({ maxQuestionsTotal: 500 })`, and — the load-bearing detail — **`CORPUS`, a module-level `new Map<string, readonly DocumentChunk[]>()` that is never populated anywhere** (`route.ts:143`). Any thrown error here marks the request `FAILED` (never releasing the budget reservation, per ED-4) and rethrows (`route.ts:282-290`).
10. **Reconciliation** — `reconcileTutoringRequest(pool, { requestId, actualCostPaise: ESTIMATED_COST_PAISE_PLACEHOLDER (=1), outcome })` (`route.ts:298-305`), mapping `result.disposition === 'REFUSE'` to a `REFUSE` outcome and everything else (`ANSWER`/`PARTIAL_ANSWER`) generically through `{ disposition: result.disposition, answer: result.answer, citations: result.citations }`. The response is `NextResponse.json(result, { status: 200 })` (`route.ts:307`) — the pipeline's own `AskResult` shape, unmodified, is what the client receives.
11. **Replay paths** — `REPLAY_ANSWER`/`REPLAY_REFUSED`/`REPLAY_CONTENT_EXPIRED`/`IN_FLIGHT`/`PAYLOAD_CONFLICT`/`REPLAY_FAILED` are all handled before the pipeline is ever invoked a second time (`route.ts:243-262`), confirmed directly by `route.test.ts:512-535` ("never re-invoking the pipeline a second time").

**Net effect today:** because `CORPUS` is permanently empty, step 9's `LexicalDocumentRetriever.retrieve()` always returns zero candidates, `DeterministicFakeSufficiencyClassifier` always returns `UNSUPPORTED`, and `askAboutTopic` always returns `{ disposition: 'REFUSE', reason: "I can't find a clear answer..." }` (`pipeline.ts:57-65`). This is confirmed directly by `route.test.ts:446-455` and `:512-535`. The route is fully wired and fully reachable by any authenticated, entitled user — it is simply, by disclosed design, non-functional for producing a real answer.

---

## C. Proposed Request Flow

Steps 1–8 and 10–11 of §B require **no change** — they already satisfy Task 6E's needs as written. The only proposed change is inside step 9, replacing the empty-corpus `LexicalDocumentRetriever` wiring with a real, PostgreSQL-backed retrieval path, and the type-level plumbing that requires.

1–8. Unchanged (authentication, transport hardening, rate limiting, request validation, scope resolution, idempotency check, atomic accept/accounting, mark-processing).

9. **Pipeline invocation — proposed change.** Two viable engineering shapes, to be decided during Task 6E's own detailed design (not decided here):
   - **Option 1 — adapt `DocumentRetriever` to be async.** Change `DocumentRetriever.retrieve()`'s signature to return `Promise<readonly DocumentChunk[]> | readonly DocumentChunk[]`, update `pipeline.ts:48` to `await` it, and write a new `PostgresBackedDocumentRetriever implements DocumentRetriever` that ignores the `corpus` parameter entirely and instead calls `retrieveRelevantChunks(deps, pool, scope, question)` internally, mapping each `RetrievedChunk` to a `DocumentChunk` (`{ documentId: r.contentItemId, sourceVersion: r.sourceVersion.toISOString(), chunkIndex: r.chunkIndex, headingPath: r.headingPath, text: r.text }`). This keeps `askAboutTopic`'s existing dependency-injection shape and is the smaller change to `pipeline.ts` itself, but changes a public interface every existing `DocumentRetriever` implementation (`LexicalDocumentRetriever`) and every existing caller (`pipeline.test.ts`, `promptInjection.test.ts`, `syntheticEvaluation.test.ts`, the route) must still compile against.
   - **Option 2 — give the route its own retrieval step, outside `askAboutTopic`'s current `retriever`/`corpus` dependency shape**, pre-fetching chunks via `retrieveRelevantChunks()` before calling `askAboutTopic`, and passing them in through a corpus-shaped `Map` built just for that one request/topic. This avoids changing `DocumentRetriever`'s interface, but means `askAboutTopic`'s own step 3 (`deps.retriever.retrieve(...)`) becomes a redundant second filtering pass over an already-filtered, already-correct result — `LexicalDocumentRetriever` re-ranking Task 6C-B's own `ts_rank_cd`-ranked results is unnecessary work and a second, different ranking algorithm the caller would need to reconcile.

   This investigation takes no position on which option Task 6E should select — this is exactly the kind of implementation-mechanism choice `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`'s own Decision 2 precedent (canonical-function reuse vs. an alternative requiring "equivalent correctness and approval") suggests should be resolved as an engineering choice during Task 6E's own implementation phase, not pre-decided here. Either option requires new unit/integration tests proving the mapping is lossless and that out-of-scope documents still cannot reach `askAboutTopic` through this new path (the existing `assertChunksWithinScope` checks at pipeline steps 4 and 7 are untouched and remain the authoritative boundary regardless of which option is chosen).

   The module-level `PIPELINE_DEPS` singleton pattern (`route.ts:145-152`) is **not safe to keep unchanged** for a real-retrieval wiring: it currently requires no per-request state because the corpus is a fixed empty constant. A real retriever needs `pool` access, which is currently obtained per-request inside the handler via `commerceRepositories()` (`route.ts:166`) — the retrieval dependency construction must move inside the request handler (or be parameterized), not stay a module-level constant built once at cold start.

10–11. Unchanged.

**Where the existing architecture needs additional safeguards (not currently present, because retrieval has never been live):**
- A test proving a retrieval-layer exception (e.g., a database error inside `retrieveRelevantChunks`) is caught by the *same* `catch (pipelineError)` block (`route.ts:282-290`) that already exists for `askAboutTopic` as a whole — this already structurally works (retrieval would throw from inside `askAboutTopic`'s own `await deps.retriever.retrieve(...)` call if made async, or from a pre-fetch call wrapped in the same `try`), but there is currently no test exercising a retrieval failure specifically, since retrieval has never done anything capable of failing.
- A test proving `retrieveRelevantChunks`'s own `RetrievalOutcome.kind === 'QUERY_TOO_LONG'`/`'EMPTY_QUERY'` outcomes (500-char limit, Decision 3 of `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`) are handled sanely by whichever adapter is built — today the route's own `MAX_QUESTION_LENGTH = 2000` is a different, looser limit than retrieval's own 500-char cap, so a 501–2000 character question would need to either be rejected earlier (tightening the route's own limit to 500) or handled as a non-error "no results" case by the adapter. This is a genuine, previously-latent inconsistency this investigation surfaces, not an existing bug (since retrieval was never reachable before).

---

## D. Security and Correctness Analysis

- **Cross-user isolation:** unaffected by this proposal. `resolveTopicDocumentScope` is keyed on the authenticated `userId` from the session, never from request body content (`route.test.ts:418-433`, :393-402 already prove this for the current wiring); wiring real retrieval changes nothing about how `userId` reaches scope resolution.
- **Cross-topic isolation:** unaffected. `scope.allowedDocumentIds` is computed once per request from `resolveTopicDocumentScope`, and both `retrieveRelevantChunks` (`retrieveRelevantChunks.ts:130-139`, iterating `scope.allowedDocumentIds` only) and `assertChunksWithinScope` (called at `pipeline.ts:52` and `:93-96`) independently enforce it. Wiring real retrieval does not remove or weaken either check — both already exist and were independently reviewed as part of Task 6C-B and Task 6D-B respectively.
- **CMS lifecycle changes / stale source versions:** `retrieveRelevantChunks` already re-validates live CMS version (`content_items.updated_at`, never `MAX(source_version)`) and full ancestor-lifecycle status per Decisions 1-2 of `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001`, independently reviewed. Wiring it into the route inherits these guarantees unchanged; no new staleness window is introduced by the wiring itself, provided the adapter calls `retrieveRelevantChunks` fresh per-request (which both proposed options in §C do — neither caches results across requests).
- **Prompt injection:** unaffected in substance — Decision 6's protections (typed `GenerationContext` field separation, no string concatenation) live entirely inside `buildGenerationContext`/`askAboutTopic`, downstream of whichever retriever supplies `DocumentChunk[]`. Real chunk text reaching the pipeline for the first time does not change the shape of that boundary, only exercises it with real (if currently only lexically-ranked) content instead of a permanently-empty set. Phase 8's adversarial test suite (`promptInjection.test.ts`) already exercises this boundary with real `DocumentChunk` fixtures; it does not need to change for Task 6E, though new tests with corpus content sourced via the real retrieval path (rather than hand-built fixtures) would strengthen confidence.
- **Citation integrity:** the post-Task-6D-B-review fix (structural linkage between `text`/`citations`/`claimToEvidence`, enforced in both `validateGeneratedAnswer` and `DeterministicFakeAnswerVerifier`) is retriever-independent — it operates on whatever `DocumentChunk[]` the retriever returns, real or fixture. No new citation-integrity gap is introduced by wiring real retrieval, since the generator (still `DeterministicFakeAnswerGenerator`) and verifier are unchanged by this proposal.
- **Duplicate/concurrent requests:** `acceptTutoringRequest`'s transaction (§B step 7) already handles the race (`GATE-A-REV-1`, re-read-on-conflict) independently of what happens downstream in step 9 — wiring real retrieval does not touch this transaction boundary at all, since retrieval happens strictly after acceptance in both proposed options. One **new** concern this proposal surfaces: if retrieval is slow (a real database round-trip, unlike the current in-memory synchronous scan), the window between `markTutoringRequestProcessing` and `reconcileTutoringRequest`/`markTutoringRequestFailed` grows from near-zero to however long retrieval+generation+verification actually takes. This makes `recoverStaleProcessingRequests`'s stale-worker recovery mechanism (`acceptanceTransaction.ts:503-518`) — already built, per its own doc comment "wiring it into a recurring worker/poll-loop... is operational wiring left to a later task, not built here" — a genuine, now-relevant dependency for Task 6E to either wire up or explicitly accept as still-deferred, rather than a theoretical nicety.
- **Sensitive-data exposure:** no real provider exists under this proposal (Decision 7, Privacy Option B, Gate E all remain in force and are not modified here). Real CMS document text would, for the first time, reach `DeterministicFakeAnswerGenerator`/`DeterministicFakeAnswerVerifier` — both are pure, local, deterministic functions with no network call (confirmed directly in this investigation and in the Task 6D-B independent security review already on record); no exposure path exists today. If a real provider were wired in later (explicitly NOT part of Task 6E or this proposal), Gate E's "only synthetic and explicitly approved non-personal content" constraint would need its own dedicated enforcement mechanism at the generator-interface boundary — this is correctly out of scope for Task 6E and is called out in §E as a future, separate decision.
- **Fail-closed behaviour:** `route.ts`'s existing `catch (pipelineError)` (step 9) already fails closed (marks `FAILED`, never silently swallows). `resolveTopicDocumentScope`, `assertChunksWithinScope`, and `retrieveRelevantChunks`'s own `RESULTS: { chunks: [] }` on a propagated lifecycle-check failure (it throws rather than returning an empty-but-successful result on error, per its own doc comment) are all already fail-closed by design and are not altered by this proposal.

---

## E. Outstanding Decisions and Dependencies

**Already approved (reaffirmed, not reopened by this investigation):**
- Retrieval Technology Option C (lexical default, replaceable interface) — `CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md` — though its own status line reads "SELECTED BY PRODUCT OWNER — PENDING FORMAL RECORD REVIEW," not a fully closed-out approval; worth the Product Owner's attention but not newly raised by this document.
- `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001` (live-version validation, canonical ancestor-lifecycle semantics, 500-char/20-chunk limits) — implemented, independently verified.
- `CMS-PO-018-STAGE3-TASK6D-GENERATION-001` and its Task 6D-B acceptance — implemented, independently reviewed and accepted.
- CMS-PO-017-DEC-003/004 (20 questions/day, ₹500/month ceiling) — implemented in `acceptanceTransaction.ts`, exercised by `route.test.ts`.
- Privacy Option B (Restricted External Processing) and Gate E — unaffected; no provider wiring is proposed here.

**Engineering implementation choices (Task 6E's own, not requiring new PO decisions):**
- Which of §C's two retrieval-wiring options (async `DocumentRetriever` interface change vs. a route-level pre-fetch) to implement.
- Whether to tighten the route's `MAX_QUESTION_LENGTH` (2000) to match retrieval's `MAX_QUERY_LENGTH` (500), or handle the gap as a non-error outcome.
- Whether/how to wire `recoverStaleProcessingRequests` into an operational poll loop now that real retrieval latency makes the `PROCESSING` window non-trivial (or to explicitly defer this, disclosed, as Task 6E's own exclusion).

**New Product Owner decisions required before Task 6E implementation proceeds:**
1. **Explicit re-confirmation that wiring real (lexical, still-no-provider) retrieval into the live `/ask` route is within the Stage 3 bounded authorization's scope**, given `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md`'s own statement that its approval "does NOT authorize production integration" beyond the single bounded Phase 1 prototype. This Task 6E proposal is a materially larger step (a reachable, authenticated production route with real document content flowing through it, even with zero external inference) than that prototype, and the Product Owner should decide explicitly whether it is covered by the existing Stage 3 authorization or needs its own.
2. **Whether Gate D's "independent security review... before any learner-facing exposure" requirement applies to Task 6E** as proposed (real content reaching a reachable route, still with a deterministic fake generator/verifier and no UI linkage) or only to a later stage with a real provider and/or UI rollout. This investigation recommends treating Task 6E as triggering Gate D, but that is the Product Owner's call, not a decision made here.
3. **`CMS_PO_017_THIRD_PARTY_AI_DATA_PRIVACY_PO_DECISION.md`'s own status is "DRAFT — PENDING FORMAL REVIEW"** (confirmed directly, re-read in full for this investigation) — not yet a final, approved record. While Task 6E itself does not touch external inference, any work past Task 6E that eventually selects a real provider will depend on this record being finalized first; flagged here as a dependency on the critical path beyond Task 6E, not a Task 6E blocker itself.

**Release gates that remain incomplete:**
- **The 30-day content-retention/redaction job is still unimplemented** — re-confirmed directly in this investigation (grepped `packages/` and `apps/` for `content_redacted_at`/`redaction`/`narrowing`: only the schema column (migration 0072) and documentation comments in `accountingRepository.ts`/`acceptanceTransaction.ts` exist; no job logic). This was already disclosed as outstanding in the Task 6D-B acceptance record (§3/§4.8) and remains outstanding here, unresolved by anything in this investigation. It does not block Task 6E's proposed scope (which does not implement retention), but it remains a precondition this investigation explicitly does not waive for any eventual learner-facing rollout.
- Gate B (PostgreSQL concurrency verification) explicitly lists "Reservation/reconciliation races," "Worker lease contention and expiry," and "Stale-worker publication prevention" as required evidence — the first of these has real-Postgres test coverage already (per this engagement's own Task 6B/6C/Task-4 integration suites); the latter two (worker lease, stale-worker recovery under real concurrency) do not yet have dedicated tests specific to the tutoring-accounting path, and become more relevant once Task 6E makes the `PROCESSING` window non-trivial (see §D, "Duplicate/concurrent requests").
- Gate C (PDF parser approval) is explicitly unaffected by and irrelevant to Task 6E, which is text-source only; noted here only for completeness since it is an open item under the same umbrella authorization.

---

## F. Proposed Task 6E Implementation Phases

Each phase is independently verifiable and does not depend on a later phase's code existing yet; phase ordering reflects dependency, not forced sequencing.

### Phase 1 — Retrieval adapter and type-mapping
- **Scope:** Resolve the `DocumentRetriever`/`retrieveRelevantChunks` interface mismatch (§C, Option 1 or 2 — Product Owner/engineering choice). Write the `RetrievedChunk` → `DocumentChunk` mapping function.
- **Files likely affected:** `packages/core-tutoring/src/retrieval.ts` (interface, if Option 1), `packages/core-tutoring/src/pipeline.ts` (call site, if Option 1), a new adapter module (e.g. `postgresDocumentRetriever.ts`), `packages/core-tutoring/src/index.ts` (new export).
- **Tests required:** unit tests for the mapping function (lossless field translation, `Date`→ISO-8601 correctness); a test proving the adapter never returns a chunk outside `scope.allowedDocumentIds` (defense-in-depth, mirroring existing `assertChunksWithinScope` tests); a test proving a `retrieveRelevantChunks` `QUERY_TOO_LONG`/`EMPTY_QUERY` outcome is handled without throwing an unhandled exception.
- **Security review requirement:** none at this phase in isolation (pure type/adapter logic, no new trust boundary) — bundled into Phase 3's review instead.
- **Dependencies:** none beyond already-merged Task 6C-B/6D-B code.
- **Acceptance criteria:** adapter compiles against both `DocumentRetriever`'s (possibly updated) interface and `retrieveRelevantChunks`'s real signature; unit tests pass; no change to `LexicalDocumentRetriever`'s own existing behavior/tests.
- **Explicit exclusions:** no route changes yet; no real provider; no commit without the rest of this phase list completing review.

### Phase 2 — Route wiring
- **Scope:** Replace `route.ts`'s `CORPUS`/`LexicalDocumentRetriever` wiring with the Phase 1 adapter; move pipeline-dependency construction from a module-level singleton to per-request (or otherwise pool-aware) construction.
- **Files likely affected:** `apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts`, `route.test.ts`.
- **Tests required:** new `route.test.ts` cases seeding real chunks (via the real ingestion path, `ingestTextDocument`/`publishDocumentChunks`, against a real or faked Postgres pool matching this route's existing `fakeTutoringPool()` convention) and confirming a genuinely answerable question now returns `ANSWER`/`PARTIAL_ANSWER` rather than always `REFUSE`; a regression test confirming the existing REFUSE-on-empty-corpus test (`route.test.ts:446-455`) is updated to reflect "REFUSE on a genuinely unanswerable question" rather than "REFUSE because retrieval is unwired," without weakening what it proves.
- **Security review requirement:** **yes** — this phase is the one that makes real document content reachable through the live route for the first time; triggers Gate D's "independent security review... before any learner-facing exposure" per this investigation's own recommendation in §E.
- **Dependencies:** Phase 1.
- **Acceptance criteria:** all existing `route.test.ts` cases still pass (cross-user/cross-topic isolation, rate limiting, idempotency, daily/budget limits all unchanged); new tests pass; `tsc --noEmit` clean in `apps/web` and `core-tutoring`.
- **Explicit exclusions:** no real provider; no UI/navigation linkage; no change to authentication/entitlement/payment logic.

### Phase 3 — Real-Postgres integration and concurrency verification
- **Scope:** Close the Gate B evidence gaps this investigation identified (§E) that become newly relevant once Phase 2 makes the `PROCESSING` window non-trivial: worker-lease/stale-recovery behavior under real concurrency, specifically for the tutoring-accounting path.
- **Files likely affected:** `tests/integration/tutoring-*.integration.test.ts` (new cases), potentially `apps/worker/` if `recoverStaleProcessingRequests` is wired into an operational loop as part of this phase (or explicitly deferred — Product Owner/engineering choice, not decided here).
- **Tests required:** real-PostgreSQL integration tests per Gate B's own requirement ("Mocks and in-memory tests alone do not satisfy this gate").
- **Security review requirement:** covered by Phase 2's review unless `recoverStaleProcessingRequests` is operationally wired here, in which case that specific addition should be included in the same review.
- **Dependencies:** Phase 2.
- **Acceptance criteria:** Gate B's listed evidence items relevant to this path have dedicated, passing, real-Postgres tests.
- **Explicit exclusions:** no change to the daily/monthly limit values themselves; no provider wiring.

### Phase 4 — Independent security review and completion
- **Scope:** A separate reviewer (implementer ≠ reviewer, per CLAUDE.md §3.4 and this engagement's own established practice) adversarially re-traces Phases 1–3 specifically for: cross-user/cross-topic isolation under real retrieval, fail-closed behavior on a retrieval-layer failure, the new `PROCESSING`-window concurrency surface, and whether any sensitive learner content could be logged, echoed in an error message, or otherwise exposed anywhere in the new code paths.
- **Files likely affected:** none (review only).
- **Tests required:** none beyond what Phases 1–3 already produced; the reviewer may write and then delete throwaway probes, per this engagement's established pattern.
- **Security review requirement:** this phase IS the security review.
- **Dependencies:** Phases 1–3.
- **Acceptance criteria:** GO or CONDITIONAL GO verdict with no unresolved Critical/Important finding, per this engagement's established evidence-and-verdict format.
- **Explicit exclusions:** no code changes during this phase beyond resolving findings it raises (mirroring Task 6D-B's own precedent).

---

## G. Authorization Request

**This document requests nothing be approved automatically.** It presents the following precise boundary for the Product Owner's separate consideration, should Task 6E implementation be authorized:

> **Proposed Task 6E implementation boundary** (for Product Owner approval, not granted by this document): wire Task 6C-B's real PostgreSQL-backed `retrieveRelevantChunks()` into the existing `/ask` route's already-built `askAboutTopic` pipeline (Phases 1–4 above), with: no LLM provider selection or integration, no external inference, no new SDKs or credentials, no real learner conversation-history processing beyond what the existing route already does, no change to authentication/entitlement/payment logic, no learner-facing UI or navigation linkage, no production deployment or public exposure, no implementation of the still-outstanding 30-day retention/redaction job (tracked separately), and a mandatory independent security review (Phase 4) before this task may be considered complete — explicitly answering, in that review, whether Gate D's "before any learner-facing exposure" condition is satisfied by Phase 2's wiring or whether further gating is required before even this fake-generator, no-provider configuration may be considered acceptable to leave reachable in a live environment.

The Product Owner should also separately decide the item 1 question raised in §E (whether this scope is already covered by the existing Stage 3 bounded authorization or needs its own authorization record), since this document's own posture is that it is a substantially larger integration step than the MVP-scope decision's "single bounded Phase 1 prototype" language anticipated.

---

## Explicit Authorization Boundary

This document does not authorize Task 6E implementation. It is a read-only investigation and proposal only. No application code, test, migration, or configuration file was created or modified to produce it. A separate, explicit Product Owner authorization — referencing this record — is required before any Task 6E implementation phase may begin, consistent with every prior task in this research line.

---

## Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-23 | Initial investigation and proposal record. Read-only investigation of the current ask-route/Task 6D-B pipeline integration state, identification of the empty-corpus wiring gap and the `DocumentRetriever`/`retrieveRelevantChunks` interface/type mismatch, security and correctness analysis, outstanding-decisions inventory, and a four-phase bounded Task 6E proposal, presented for Product Owner review. Not approved. |

---

## Preservation Verification

- **No existing governance record's content was modified.** This is the only file this action created.
- **No application code, test fixture, schema, migration, dependency, or configuration file was created or modified.**
- **No commits, pushes, merges, or deployment actions were performed.**

# CMS-PO-017 — Product Owner Decision Record
## Usage Limits and AI Spend Ceiling (§13 Items 3 and 4)

**Decision IDs:** CMS-PO-017-DEC-003 (per-user question limit), CMS-PO-017-DEC-004 (monthly AI spend ceiling) — numbered to match CMS-PO-017 §13's existing item numbering, not a new decision-ID series.
**Decision status:** APPROVED. **Amended 2026-11-20 — see §12.** The amendment resolves two items this record's own §9 originally left open (the daily reset-boundary timezone and the question-counting policy) under the same CMS-PO-017-DEC-003 decision ID; no new decision ID was created, per the governance convention already established by CMS-PO-018 §16/§17's own in-place amendments. §§1-11 below are preserved exactly as originally approved; §12 is additive. **Cross-reference, 2026-11-24 — see §13.** CMS-PO-017-DEC-003's daily per-user question-limit *value* (20/day) is superseded by `CMS-PO-021` §3.2 (new approved value: 50 accepted requests/learner/day, CMS-configurable). §§1–12 below, including this decision's full history and the 2026-11-20 amendment, are preserved unchanged as the historical record; only §13 is added, additively, to record the supersession and its boundaries.
**Approval date:** 2026-11-20 (original); amendment also 2026-11-20.
**Decision owner:** Product Owner.

**Naming/duplication check performed first:** no existing `requirement/` file is a formal PO decision record for usage limits or spend ceilings. The only name-adjacent files found (`CLIENT_FINDER_PHASE5_AI_BUDGET_*`) belong to the unrelated Max/Client Finder product and are not duplicates of this decision. This is a new document.

**Label discipline (carried forward unchanged from every prior document in this research line):** this record does not touch Privacy Option B, Architecture Option B (CMS-PO-018), Integration Strategy Option D (CMS-PO-017), or Retrieval Technology Option C (CMS-PO-017) — none is referenced, reinterpreted, or altered here.

---

## 1. Context and Rationale

CMS-PO-017 §13 left two items explicitly unresolved since the original MVP-scope decision: "Exact daily (or other interval) per-user question limit" (item 3) and "Exact monthly AI spend ceiling / pilot budget" (item 4). Every subsequent phase in this research line — including the Stage 2 Gate 1 implementation's `packages/core-tutoring/src/usageLedger.ts` — built the *mechanism* for enforcing such limits while explicitly flagging the *values* as placeholders pending this decision. The Stage 3 Authorization Proposal's own acceptance-gate table conditions its usage-accounting workstream (§C) on these two items being decided, at least provisionally, before that workstream proceeds past design. This record closes that specific gap.

## 2. Exact Selected Values (approved, not subject to reinterpretation)

| Decision | Approved value |
|---|---|
| **Per-user question limit (item 3)** | **20 questions per user per day.** |
| **Monthly AI spend ceiling (item 4)** | **₹500 per calendar month.** |

## 3. Scope and Applicability

**Decision 1 — question limit:**
- Applies **across the entire AI tutoring service** — the count is not reset or tracked separately per topic, per course, or per session. A user who asks 12 questions on Topic A and 8 on Topic B in the same day has reached the limit; a 21st question in either topic on that day must be rejected.
- **Daily reset boundary:** **RESOLVED by amendment, 2026-11-20 — see §12.** `Asia/Kolkata` (IST), reset at midnight 00:00:00 IST, daily period midnight-to-midnight in that timezone. (Original text, preserved for history: "no explicit application-wide timezone configuration was found anywhere in the current ACOS codebase" — still true of the codebase itself; the Product Owner has now explicitly selected the timezone rather than the codebase implying one.)
- **Question-counting policy** (how retries, failed requests, and refused/no-answer responses are counted toward the 20): **RESOLVED by amendment, 2026-11-20 — see §12.** Counted once on acceptance for processing, regardless of outcome; full rule table in §12.

**Decision 2 — spend ceiling:**
- **Aggregate, service-wide scope** — ₹500 is the ceiling for the entire AI tutoring service's total AI spend in a calendar month, **not** ₹500 per individual user. A service with, for example, 10 active users in a month shares one ₹500 ceiling among all of them combined.
- **Hard ceiling, not a target.** ₹500 is the maximum permitted spend, never a planning target, a budget to be fully consumed, or an implicit license to spend up to that amount. The system must stop well before risking an overshoot, not aim to land exactly at ₹500.
- **Accounting period:** calendar month, with an explicit start (00:00 on the 1st) and end (24:00 on the last day of the month), **in `Asia/Kolkata` (IST) — resolved by the same §12 amendment** that sets the daily reset timezone; the two share one timezone decision, not two separate ones.

## 4. Alternatives Considered

None are documented in this research line's prior artifacts for the *exact figures* — every prior phase (Phase 0's illustrative cost ranges, the Stage 3 proposal, the Remaining Decisions Closure Plan) explicitly declined to propose specific numbers, deferring to this decision. No alternative-figures comparison exists to record here; this decision is the Product Owner's own selection, not a choice among documented options.

## 5. Security, Privacy, Cost and Product Implications

- **Security:** both limits must be enforced **server-side**, using the authenticated ACOS user identity already established by `requireUser` (unchanged, unmodified) — never a client-supplied counter or identifier. This is consistent with every server-side-authority principle already independently verified in Stage 2 Gate 1.
- **Privacy:** unaffected. This decision does not touch Privacy Option B, does not authorize any real learner-data processing, and does not authorize any external provider call. Enforcement of these limits applies regardless of whether Privacy Option B is ever reconsidered.
- **Cost:** this decision caps the service's maximum financial exposure at ₹500/month. It does not itself size what that buys (provider, token costs, and request volume all remain separately unresolved — CMS-PO-017 §13 items 1/2, and no provider pricing or token-cost assumption is invented by this record, per the task's own explicit instruction).
- **Product:** a learner who reaches the daily question limit must receive a clear, honest "limit reached" response (see §6) rather than a silent failure or a misleading error; a service that reaches the monthly spend ceiling must stop granting further AI-generated answers entirely for the remainder of that month (or whatever recovery behavior a future, separate decision specifies — not invented here).

## 6. Implementation Constraints (requirements documented, not implemented by this record)

### Per-user question limit
- Enforce 20 accepted questions per user per day, enforced **server-side only**.
- Use the authenticated ACOS user identity (`requireUser`'s resolved `userId`) as the sole accounting key — never a client-supplied identifier, session token value, or request header.
- **Prevent bypass through multiple sessions or multiple topics** — the count is per-user, service-wide, as stated in §3; a user cannot reset or multiply their allowance by opening a new session or asking questions across different topics.
- **Atomic accounting is required** so that concurrent requests from the same user cannot jointly exceed 20/day — this is the same design principle already built and independently reviewed in Stage 2 Gate 1's `InMemoryUsageLedger` (an atomic check-and-reserve, not a read-then-write race), and in the original isolated prototype's `ledger.py` (file-locked, atomic check-and-reserve, 20-thread-concurrency-tested). A production implementation must provide an equivalent atomic guarantee; reusing `InMemoryUsageLedger`'s own concurrency-queue design as a basis is reasonable, but **it is explicitly disclosed as process-local and non-persistent today, so a production, persistent (likely database-backed) accounting store is a new implementation requirement, not something this decision builds** — see §9.
- **Return a consistent limit-exceeded response** — the same uniform-rejection principle already established in the Stage 2 route (`apps/web/app/api/learn/.../ask/route.ts`'s identical-404 convention for every authorization-failure reason) should apply here too: a limit-exceeded response must be a single, consistent shape, not distinguishable from other rejection types in a way that would help a caller infer internal state.
- **No client-supplied reset or manipulation** — no request parameter, header, or client state may reset, inflate, or otherwise influence the server-tracked count.

### Aggregate monthly spend limit
- Enforce a maximum aggregate AI spend of ₹500 across the whole service per calendar month (§3).
- **Cost attribution** must be tied to actual provider usage, not estimated post-hoc — the existing `ledger.py`/`gemini_client.py` pattern from the isolated prototype is the established template: estimate a conservative upper-bound cost **before** dispatching a request (reserve it), then **reconcile down to the actual reported cost** only after a verified-successful response with valid usage metadata. This record requires an equivalent production mechanism; it does not itself implement one.
- **Reservation before expensive operations:** before any operation with a real (non-zero) cost is permitted to proceed, the system must reserve the estimated cost against the remaining monthly ceiling — mirroring the existing ledger design's `check_and_reserve()` pattern exactly.
- **Safe handling of delayed/unavailable provider usage data:** if actual usage/cost data cannot be confirmed from the provider (a timeout, a malformed response, an ambiguous outcome), the system must **not** release or refund the reservation and must **not** assume a low or zero cost — this is the same "never release a reservation if the request outcome is uncertain" principle already built and independently reviewed twice in this research line (Stage 1/1.1's ledger design, and Stage 2 Gate 1's route-level reuse of it).
- **Prevent concurrent requests from overspending the budget** — the same atomic check-and-reserve requirement as the question limit, applied to the running cost total instead of a request count.
- **Stop external inference when the budget is exhausted, or when accounting cannot guarantee compliance** — this is a hard fail-closed requirement: if the system cannot confirm, with its own reliable accounting, that a new request would keep the service within ₹500 for the month, the request must be refused, not optimistically allowed. This applies even if the *actual* remaining budget might in fact be sufficient — unverifiable compliance is treated the same as insufficient budget.
- **Monthly reset and reconciliation:** at the start of each calendar month, the running total resets to ₹0 against the new month's ₹500 ceiling; the exact reconciliation procedure for any reservation that was still outstanding across a month boundary (e.g. a request made in the last seconds of one month, reconciled in the next) is not resolved by this record — see §9.

**This record does not invent any provider pricing, token-cost assumption, or per-request cost estimate.** Any number appearing in a future implementation's cost-estimation logic must come from the provider's own current, verified published pricing at the time that implementation is built — not from this decision, and not from any illustrative figure used earlier in this research line's cost-exploration phases (e.g. Phase 0's or Phase 2B.3's illustrative ranges), which were explicitly assumption-based, not decisions.

## 7. Acceptance Criteria

- A user's 21st accepted question within a single day (per the confirmed reset-boundary timezone, once §9 is resolved) is rejected with a consistent limit-exceeded response, server-side, regardless of session or topic.
- No sequence of concurrent requests from one user can result in more than 20 accepted questions being counted for that user on a given day.
- No single request, or combination of concurrent requests, can cause the service's confirmed monthly spend accounting to exceed ₹500 for that calendar month.
- When the system cannot confirm its own spend accounting is reliable (e.g. a provider usage-reporting failure), new chargeable requests are refused, not optimistically permitted.
- Neither limit can be reset, bypassed, or manipulated by any client-supplied input.

## 8. Dependencies

- Depends on CMS-PO-018's already-built `packages/core-tutoring/src/usageLedger.ts` and the Stage 2 route's existing rate-limit-before-scope-resolution ordering as the design basis for a production implementation — this decision does not require rebuilding that design, only giving it real values and (per §9) a persistent accounting store.
- Depends on the eventual CMS-PO-017 §13 item 1 (LLM provider) decision for any real cost-attribution implementation, since actual provider pricing is provider-specific and is explicitly not assumed here.
- The Stage 3 Authorization Proposal's own gate table already states that its usage-accounting workstream (§C) is conditioned on these two values — this decision satisfies that condition; see §10 for the corresponding update made to that document.

## 9. Unresolved Implementation Details (NOT decided by this record — requires confirmation, not invention)

- ~~The exact timezone for the daily/monthly reset boundary.~~ **RESOLVED by amendment, 2026-11-20 — `Asia/Kolkata` (IST). See §12.**
- ~~The exact question-counting policy.~~ **RESOLVED by amendment, 2026-11-20 — count once on acceptance, outcome-independent. See §12.**
- **The production, persistent accounting mechanism's exact design** — still open. `usageLedger.ts`'s existing in-memory implementation is explicitly non-persistent and process-local (its own code comments disclose this); a real production store (most likely database-backed, mirroring the isolated prototype's file-backed `ledger.py` pattern) is a new implementation requirement this decision does not itself design. §12 adds a mandatory idempotency requirement on top of this mechanism but does not select its technology (database, Redis, distributed lock, or otherwise).
- ~~The exact cross-month reservation-reconciliation procedure for a request whose cost reservation spans a calendar-month boundary.~~ **RESOLVED by `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`, 2026-11-20 — Decision 2, Option A (acceptance-month accounting): reservations and actual provider costs belong to the calendar month in which the question is accepted; unresolved reservations/liabilities are preserved, never transferred into the next month's available budget.** The underlying accounting mechanism's exact technology remains open (see the item above and that record's own outstanding engineering decisions #2-#4).
- ~~Recovery/communication behavior once a limit is reached.~~ **RESOLVED by `CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md`, 2026-11-20 — Decision 3, Option A (graceful suspension): new AI tutoring requests are blocked while ordinary Plus learning functionality, existing conversations (read-only), and usage/financial audit records remain available/preserved; a clear, non-misleading learner-facing message is required; service resumes automatically next calendar month only once budget availability and accounting enforcement are reliable, and fails closed otherwise.** The exact learner-message and status implementation remains open (that record's own outstanding engineering decision #7).
- ~~Whether §12.3's idempotency protection record may itself expire separately from audit metadata, and what a replay of an accepted request should return once its answer content is removed.~~ **RESOLVED by `CMS_PO_018_STAGE3_IDEMPOTENCY_REPLAY_AND_RETENTION_PO_DECISION.md`, 2026-11-20 — idempotency protection is retained permanently alongside audit metadata (never independently expiring), and a replay after the approved 30-day answer-content deletion returns a stable "answer no longer available" response, never regenerating or double-counting/double-billing.** The production accounting mechanism's exact storage technology (this item's own first bullet above) remains open, as does the privacy-preserving identifier representation that record's Decision 2 requires engineering to separately assess before implementation.

None of the above may be silently resolved during implementation; each requires explicit confirmation, and any of them may itself warrant its own further governance record if non-trivial.

## 10. Traceability

- **Resolves CMS-PO-017 §13 item 3** (exact daily per-user question limit) and **item 4** (exact monthly AI spend ceiling / pilot budget), as originally listed in `CMS_PO_017_AI_TUTORING_INTEGRATION_MVP_SCOPE_PO_DECISION.md` §13.
- Referenced by, and used to update, `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` §C and its "Unresolved Product Owner Decisions" list (items 3 and 4 removed from that list, cross-referenced to this record — see that document's own updated text).
- Does not alter, supersede, or reinterpret CMS-PO-017's approved scope, Privacy Option B, CMS-PO-018's Architecture Option B or §12a conditions, Integration Strategy Option D, or Retrieval Technology Option C.
- Does not expand or reinterpret the existing C07 verifier-experiment authorization.

## 11. Explicit Authorization Boundary

This record authorizes **only** the two exact values in §2 as approved Product Owner decisions, and nothing else. It does **not** authorize: Stage 3 implementation beyond what is separately governed by `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md`'s own authorization-boundary section — since updated to disclose the bounded grant in `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md` (Decision ID CMS-PO-018-STAGE3-AUTH-001), which remains the authoritative record of that grant's own gates and exclusions; any code, configuration, dependency, or infrastructure change; any database migration; any external AI provider call; any real learner-data processing; any change to provider credentials or budgets beyond the ₹500 figure itself being now approved as a ceiling (not a spend authorization — no money is being allocated or spent by this record); any learner pilot or deployment.

**Status: APPROVED (the two values above). Implementation remains unauthorized pending Stage 3's own, separate authorization** — ~~pending~~ **since granted, boundedly, by `CMS_PO_018_STAGE3_BOUNDED_IMPLEMENTATION_AUTHORIZATION.md` (Decision ID CMS-PO-018-STAGE3-AUTH-001, 2026-11-22), subject to that record's own five mandatory hard gates and explicit exclusions.**

---

## 12. Amendment (2026-11-20) — Daily Reset Timezone and Question-Counting Policy

**Amends:** CMS-PO-017-DEC-003 (and the timezone component of DEC-004's accounting-period boundary, per §3 above). **No new decision ID.** This amendment resolves exactly the two items §9 originally flagged as unresolved; it changes nothing else in §§1-11 above, which remain the historical record of the original approval.

**Decision owner:** Product Owner. **Approval date:** 2026-11-20.

### 12.1 Decision A — Daily (and monthly) reset timezone

- **Timezone: `Asia/Kolkata` (IST).**
- **Reset boundary: midnight, 00:00:00 IST.**
- **Daily usage period:** midnight to the next midnight, `Asia/Kolkata`.
- Applies **uniformly** across all users, topics, sessions, and devices — there is exactly one reset boundary for the whole service, not a per-user or per-device one.
- **Enforcement must use a server-side, timezone-aware calculation** (e.g. computing the current `Asia/Kolkata` calendar date server-side, never relying on a client-sent timestamp or the server process's own default timezone if that differs from `Asia/Kolkata`).
- **Browser/device clocks must never determine the authoritative reset boundary** — a client-supplied timestamp, date header, or "local time" value has no bearing on when a user's count resets.
- This same timezone also resolves DEC-004's monthly accounting-period boundary (§3): the calendar month's start/end is 00:00:00 IST on the 1st through 24:00:00 IST on the last day of the month.

### 12.2 Decision B — Question-counting policy

**The counting event is acceptance for processing, not outcome.** A question is counted exactly once, at the moment it is accepted — what subsequently happens to it (success, refusal, failure) does not add or remove from that count.

| Scenario | Counting rule |
|---|---|
| Valid question accepted | Count one |
| Successful AI answer | Already counted (at acceptance) |
| Explicit no-answer | Already counted (at acceptance) |
| Insufficient-evidence refusal | Already counted (at acceptance) |
| Generation failure after acceptance | Already counted (at acceptance) |
| Authentication failure | Do not count |
| Entitlement failure | Do not count |
| Invalid request rejected before acceptance | Do not count |
| Transport retry of the same accepted request | No additional count |
| Internal provider retry (same accepted request) | No additional count |
| Genuinely new question | Count one additional |

### 12.3 Mandatory idempotency requirement

- Every **accepted** question must be assigned a unique request/idempotency identifier.
- Repeated submissions carrying the same accepted request's identifier must **not** consume additional question allowance — they must resolve to the same already-counted outcome, not a fresh count.
- **The server enforces idempotency** — this is a server-side accounting guarantee, not a client-side contract.
- **A client-provided identifier never independently establishes authorization or user identity.** It is solely a deduplication key; `requireUser`'s server-resolved identity remains the sole authority for *whose* count is affected, exactly as every prior phase of this research line has established for every other authorization decision.
- **Concurrent requests must not allow the daily limit to be exceeded** — this is the same atomic check-and-reserve requirement already stated in §6 for the question limit generally, restated here specifically in the idempotent-retry context: two concurrent submissions of the *same* accepted request must still net to one count, and two concurrent *different* accepted requests must still be jointly capped at 20/day, not independently checked against a stale read of the day's count.

### 12.4 Explicitly not decided by this amendment

Consistent with the original record's own discipline (§9) and the task's explicit instruction: this amendment **does not select** a database technology, Redis, a distributed-lock mechanism, or any other production accounting architecture. The idempotency and concurrency requirements above are behavioral guarantees the eventual implementation must satisfy; how it satisfies them (e.g. a unique-constraint-backed table, a distributed lock, an atomic increment-with-compare-and-swap) remains an open implementation-mechanism question, unchanged from §9's existing "production, persistent accounting mechanism's exact design" item, which this amendment does not resolve.

### 12.5 Traceability

Referenced by, and used to update, `CMS_PO_018_STAGE3_AUTHORIZATION_PROPOSAL.md` §C — see that document's own updated text. Does not alter Privacy Option B, Architecture Option B, Integration Strategy Option D, Retrieval Technology Option C, or the C07 verifier-experiment authorization. Does not authorize Stage 3 implementation.

---

## 13. Cross-Reference (2026-11-24) — Daily Question-Limit Value Superseded by `CMS-PO-021`

**This section is additive. §§1–12 above, including the original 2026-11-20 approval and amendment, are preserved exactly as written and remain the historical record of what was approved and when. Nothing above this section is rewritten.**

**What changes:** the exact numeric value in §2's table ("Per-user question limit (item 3)" = 20 questions per user per day) is **superseded** by `CMS_PO_021_GLOBAL_AI_TUTOR_CMS_CONFIGURATION_PO_DECISION.md` §3.2/§3.2a, which the Product Owner approved on 2026-11-24: the daily accepted-request limit is now **50 accepted requests per learner per day**, CMS-configurable, shared platform-wide across Plus/Pro/Max.

**What does not change — restated explicitly so this cross-reference cannot be read as a broader revision:**

- **CMS-PO-017-DEC-004** (the ₹500/month aggregate spend ceiling, §2/§3/§6) is entirely unaffected. Only the per-user/per-learner daily *count* limit changes; the monthly spend ceiling does not.
- **The `Asia/Kolkata` (IST) reset timezone** (§12.1) is unchanged — it continues to govern the daily reset boundary regardless of the limit's numeric value.
- **The question-counting policy** (§12.2 — counted once on acceptance, outcome-independent) is unchanged.
- **The mandatory idempotency requirement** (§12.3) is unchanged.
- **§6's atomic-accounting, server-side-only enforcement, and no-client-supplied-reset requirements** are unchanged, and continue to apply to whichever numeric value CMS configuration currently holds — `CMS-PO-021` §3.2 item 6 restates this explicitly: CMS configuration must not bypass atomic acceptance, idempotency, or any other mandatory control.
- **This decision record itself is not deleted, archived, or marked invalid.** It remains the authoritative historical record of the original 20/day approval and its 2026-11-20 amendment.

**Decision owner:** Product Owner. **Cross-reference recorded:** 2026-11-24.

**Traceability:** see `CMS-PO-021` §3.2/§3.2a/§6.1 for the full resolution, including why the value changed and what was explicitly preserved. This section and that record's §3.2a are companion entries describing the same supersession from each file's own side.

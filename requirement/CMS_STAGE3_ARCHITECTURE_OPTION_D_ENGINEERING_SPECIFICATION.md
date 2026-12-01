# ACOS Stage 3 AI Tutoring — Architecture Option D Engineering Design Specification

**Document type:** Engineering Design Specification (not a Product Owner decision record — this document requires no PO approval to exist, but every implementation, inference, and learner-facing-exposure gate it describes remains separately authorized, per §11).
**Scope:** General-Knowledge, Topic-Scoped Tutoring powered by Google Gemini, as approved in direction by `CMS-PO-019` and made the active Stage 3 direction by `CMS-PO-020`, with the Gemini privacy payload boundary approved in `CMS-PO-017` §11.5 (2026-11-24).
**Status:** DESIGN ONLY. **This document does not authorize implementation, external inference, learner-facing exposure, or production release.** See §11 and §15.
**Prepared:** 2026-11-24. **Revised:** 2026-11-29 (v1.2 — see §16 Revision History).
**Grounding:** Every claim about existing code in this document was independently verified by reading the actual source files on disk (not inferred from governance-document summaries). File:line references are given throughout; where a governance-document description did not match the code, that mismatch is flagged explicitly rather than silently reconciled.

---

## 1. Architecture Overview

Architecture Option D answers a learner's question using Gemini's general knowledge, scoped only by the course and topic name the learner is viewing — no lesson content, retrieved chunks, or documents are ever read into memory for the purpose of generation. It is a sibling data flow to the existing lesson-grounded pipeline (Architecture Option B / Task 6C–6E), not a replacement of its code: Option D bypasses retrieval and the evidence-shaped generation contract entirely, while reusing every upstream and downstream control (auth, entitlement-equivalent scope resolution, idempotency, usage/budget accounting, and answer retention) unmodified.

```
Learner UI (AskAboutTopic.tsx, revised disclosure copy)
   │  POST /api/learn/{productId}/{topicId}/ask  (unchanged route, Idempotency-Key header)
   ▼
[REUSED] requireUser → feature flag → content-type/origin → rate limit → question parsing
   ▼
[REUSED] resolveTopicDocumentScope  →  ResolvedScope (also yields courseName/topicName — §4)
   ▼
[NEW]    Sensitive-input (SPI) screen  — before anything leaves ACOS (§6)
   ▼
[REUSED] acceptTutoringRequest (idempotency + 20/day + ₹500/month)  — unchanged (§8 of this doc)
   ▼
[NEW]    Gemini Option D adapter — generation + relevance classification (§5)
          (PostgresDocumentRetriever / retrieveRelevantChunks() NEVER invoked in this path)
   ▼
[NEW]    Response validation — structural + scope-relevance check (replaces lesson-grounded
          citation/evidence verification; §3)
   ▼
[REUSED] markTutoringRequestProcessing/Failed, reconcileTutoringRequest, answer storage/retention
   ▼
Learner UI — disclosure-correct answer, out-of-scope refusal, or rejection
```

---

## 2. Component Responsibilities

| Component | Responsibility | Status for Option D |
|---|---|---|
| `apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts` | HTTP boundary: auth, flag, rate-limit, idempotency header, accounting, response shaping | Reused; one new branch added for the Option D generator wiring (design only — no code changed by this document) |
| `resolveTopicDocumentScope` | Authorizes the request against the learner's entitlement and the topic's lifecycle state; the sole source of `courseName`/`topicName` for the Gemini payload | Reused unmodified; its output is now also read for display-name fields (new, narrow usage) |
| `acceptTutoringRequest` (`acceptanceTransaction.ts`) | Idempotency resolution, daily-cap enforcement, monthly-budget reservation | Reused unmodified |
| `PostgresDocumentRetriever` / `retrieveRelevantChunks()` | Lesson-content retrieval for Option B | **Bypassed** — never constructed or called in the Option D code path |
| `DeterministicFakeSufficiencyClassifier` / `*AnswerGenerator` / `*AnswerVerifier` | Evidence-sufficiency, grounded generation, citation verification for Option B | **Bypassed** — a new, separate generator/verifier pair is required (§3) |
| New: `GeminiGeneralKnowledgeAdapter` | Builds the exact 3-field Gemini request, calls the API, normalizes the response | New component (§4) |
| New: SPI screen | Detects structured sensitive data in the raw question before any external call | New component (§6) |
| `answerRetention.ts` / `answerRetentionPgStore.ts` | 30-day answer-content redaction | Reused unmodified |
| `AskAboutTopic.tsx` | Learner-facing UI, disclosure, error mapping | Reused structurally; disclosure copy and citation rendering must change (§9) |

---

## 3. Task 6C/6D/6E Disposition

**Reused, unmodified, for Option D:**
- Auth (`requireUser`, `packages/core-identity/src/session.ts:78`), feature flag, content-type/origin checks, rate limiting (`checkLimits`, `ASK_TOPIC_USER_POLICY`), question-length validation — `route.ts:203–275`.
- `resolveTopicDocumentScope` — the route's own scope gate (confirmed: **`cmsAccessGate` is not used by this route or by `core-tutoring` at all** — a governance-document terminology mismatch worth noting; the actual gate is `resolveTopicDocumentScope`, which internally reuses the same lifecycle primitives `cmsAccessGate` is built from, not the gate function itself).
- `acceptTutoringRequest` (`acceptanceTransaction.ts:218`), the idempotency digest/resolution logic (`idempotencyDigest.ts`, `idempotency.ts`), and migration `0072_tutoring_accounting` (`tutoring_requests`, `daily_question_counts`, `monthly_budget_ledger`).
- `answerRetention.ts`/`answerRetentionPgStore.ts` (30-day redaction of `answer_text`/`citations` only).
- `reconcileTutoringRequest` — reused, but its cost input must change from the current hardcoded `ESTIMATED_COST_PAISE_PLACEHOLDER = 1` (`route.ts:201`) to a real per-call Gemini cost (§5.1a — not invented here).

**Bypassed entirely for Option D (not deleted, not modified):**
- `PostgresDocumentRetriever` (`postgresDocumentRetriever.ts:155–174`) and `retrieveRelevantChunks()` (Task 6C-B) — never constructed or called in the Option D request path, so retrieved lesson content never exists in process memory at the point the Gemini request is built.
- `DeterministicFakeSufficiencyClassifier` — evidence-sufficiency classification has nothing to classify in Option D.
- Task 6D's citation model (`Citation` type, `generation.ts:27–32`) and `buildGenerationContext()` — not applicable; Option D answers carry no citations field (`CMS-PO-019` §8).
- `DeterministicFakeAnswerVerifier` (`verification.ts:70–112`) — its claim-to-evidence literal-match check presupposes retrieved evidence that does not exist here.
- `validateGeneratedAnswer()` (`generation.ts:122–173`) — **cannot be reused unmodified**: it hard-requires ≥1 citation/evidence item (`generation.ts:129–131, 194`), which is structurally incompatible with Option D's zero-evidence design. A new validation function is required (§3a).

**What replaces lesson-grounded verification:** a new, structural response-validation step with different invariants: non-empty answer text, a disclosure flag present, no citations field populated, and — critically — a scope-relevance verdict (§5) that the pipeline must treat as authoritative for routing to ANSWER vs. OUT_OF_SCOPE, exactly as `sufficiency.label` currently routes to ANSWER vs. REFUSE in the existing pipeline (`pipeline.ts:60–83`).

**Untouched, preserved for potential future Option B reactivation:** `document_chunks` table and migrations `0073`/`0074`, `LexicalDocumentRetriever`, every Task 6C/6D/6E decision and acceptance record, and the existing `DeterministicFake*` trio as the shipped Option B stand-ins. None of this is read, written, or referenced by the Option D code path described here.

### 3a. Is a clean provider-independent generation interface required?

**Yes — recommended, not decided here.** The existing `AnswerGenerator`/`AnswerVerifier` interfaces (`generation.ts:67–69`, `verification.ts:22–28`) are implicitly shaped around "evidence exists." Rather than widen them with an optional-evidence field (which would let an Option-B code path accidentally construct a context with no evidence, or vice versa), this design recommends a **separate, parallel interface pair** — e.g. `GeneralKnowledgeAnswerGenerator` / `GeneralKnowledgeAnswerVerifier` — with their own request/response shapes that structurally cannot carry chunk, citation, or evidence fields. This is a genuine engineering choice with a real alternative (widening the existing interfaces); it is flagged in §13 as open, not silently decided.

---

## 4. Data-Flow and Privacy Boundary — How It Is Enforced, Not Assumed

The Gemini request payload is exactly: `{ question: string; courseName: string; topicName: string }`. The boundary is enforced structurally, not by developer discipline or a prompt instruction, through four independent mechanisms:

1. **Type-level exclusion.** The new `GeneralKnowledgeAnswerGenerator` request type has no field capable of holding chunk, citation, evidence, or history data. There is nothing to leak because the type cannot represent it — this is stronger than a runtime filter, which could be bypassed by a future edit that adds a field without updating the filter.
2. **Call-graph exclusion.** `PostgresDocumentRetriever`/`retrieveRelevantChunks()` are never invoked anywhere in the Option D request path — not called-and-discarded, but never called at all. Retrieved lesson content never exists in memory for this flow to leak in the first place.
3. **Server-side name resolution.** `courseName`/`topicName` are derived from `resolveTopicDocumentScope`'s own authorized output (the same CMS lookups Option B already trusts), never taken from client-supplied strings — a learner cannot inject arbitrary "course name" text into the payload by manipulating the request body.
4. **A single, narrow payload-construction function.** One function, e.g. `buildOptionDGeminiPayload(question, courseName, topicName): GeminiOptionDRequest`, with a fixed 3-parameter signature and no spread/passthrough of any larger context object, builds the literal request body. The existing static-scan pattern in `promptInjection.test.ts` (`pipelineSourceFiles()`, `packages/core-tutoring/src/promptInjection.test.ts:110–134`) should be extended to include this new file, asserting the text never references chunk/evidence/citation/history identifiers — the same mechanism already used to police the Option B pipeline's own untrusted-content handling.

**Explicitly excluded, with the enforcement mechanism that keeps each one out:**

| Excluded data | Why it cannot reach the payload |
|---|---|
| Lesson content/excerpts, retrieved chunks, documents | Retriever is never called (mechanism 2) |
| Previous conversation history | No history parameter exists anywhere in the new types or function signature (mechanism 1) |
| Other learners' data | `resolveTopicDocumentScope` is per-request, per-authenticated-user; no cross-user data path exists in this or the existing pipeline |
| Unnecessary identifiers | Payload type has exactly three string fields (mechanism 1) |
| Internal application metadata | Same as above |

---

## 5. API and Provider Contracts

### 5.1 Gemini Provider Adapter

**Interface (proposed):**
```ts
interface GeminiOptionDRequest {
  readonly question: string;
  readonly courseName: string;
  readonly topicName: string;
}

type GeminiOptionDResult =
  | { kind: 'ANSWER'; text: string; tokenUsage: { promptTokens: number; outputTokens: number; totalTokens: number } }
  | { kind: 'OUT_OF_SCOPE'; reason: string }
  | { kind: 'VALIDATION_ERROR'; reason: string }
  | { kind: 'PROVIDER_ERROR'; code: 'TIMEOUT' | 'RATE_LIMITED' | 'MALFORMED_RESPONSE' | 'UNKNOWN'; retryable: false };

interface GeminiOptionDAdapter {
  generate(request: GeminiOptionDRequest): Promise<GeminiOptionDResult>;
}
```

- **Model configuration:** `gemini-3.5-flash-lite` is a **candidate only**, carried forward from this engagement's own prior research verification — **not an automatically approved permanent selection.** Model/provider selection remains an open item (CMS-PO-017 §13 item 1's own unresolved status, restated by Task 6D Decision 7). This design does not select a model for production use.
- **API key handling:** follow the exact pattern already established in `packages/core-research/src/geminiModel.ts` (the engagement's own existing, unrelated Gemini client for the Multi-Model Research Provider feature): a typed, optional env var validated in `packages/config/src/env.ts`, loaded lazily via `loadEnv()` inside the route (never at module scope, never read from `process.env` by the adapter itself), passed explicitly into the adapter's constructor. **Recommend a tutoring-scoped variable name** (e.g. `TUTORING_GEMINI_API_KEY`) distinct from the existing `GEMINI_API_KEY` (`env.ts:94`), since that variable belongs to an unrelated feature (lead research/outreach) with its own authorization context — flagged as open in §13, not decided here. **Do not assume Google AI Pro subscription benefits cover Developer API billing** — these are contractually and operationally distinct, per CMS-PO-017 §11.3's own research.
- **Timeout/cancellation:** a hard request timeout via `AbortController`, sized to the route's overall request budget; on timeout, fail to `PROVIDER_ERROR{code:'TIMEOUT'}` — never left pending.
- **Retry policy:** **none, by default.** Consistent with this engagement's established "never act on an uncertain outcome" principle (the Usage Limits decision's own ledger design, and the earlier Gemini-verification task's explicit "do not retry automatically" instruction): a failed or timed-out call surfaces as `PROVIDER_ERROR` and relies on the already-built idempotency-replay mechanism for a safe learner resubmission, rather than an automatic retry that could double-charge an uncertain-outcome call.
- **Rate-limit/quota handling:** Gemini 429/quota responses map to `PROVIDER_ERROR{code:'RATE_LIMITED'}`, kept distinct from ACOS's own `RATE_LIMITED`/`USAGE_LIMIT_EXCEEDED` codes (§8) so the two are never conflated in logs or learner messaging.
- **Error normalization:** every fetch-level failure (network error, non-2xx, malformed JSON) is wrapped into the single `PROVIDER_ERROR` shape above before it reaches the pipeline — the pipeline never branches on raw Gemini response shapes.
- **Token usage/cost extraction:** read `usageMetadata.{promptTokenCount, candidatesTokenCount, totalTokenCount}` from the Gemini response (field names confirmed against this engagement's own earlier live verification call) and feed into the cost-reservation/reconciliation design in §5.1a.
- **Logging restrictions:** never log raw question text or the raw Gemini response body above structured, access-controlled audit logging; never log the API key (already covered by `SECRET_KEYS` redaction in `env.ts:283`, which this adapter must not bypass by logging its own unredacted config).
- **Fail-closed behavior:** any adapter-level error (timeout, malformed response, missing usage metadata) maps to a refusal-equivalent outcome — never a best-effort answer returned alongside an error.

### 5.1a Cost Reservation and Reconciliation Design

**Official pricing source (verified, not invented):** `https://ai.google.dev/gemini-api/docs/pricing` (redirects to `https://aistudio.google.com/docs/pricing`, HTTP 200, read directly 2026-11-24). The page carries its own distinct `gemini-3.5-flash-lite` section:

| Tier | Input (per 1M tokens) | Output, incl. thinking tokens (per 1M tokens) |
|---|---|---|
| Paid (Standard) | **$0.30** | **$2.50** |
| Unpaid/Free (Standard) | "Free of charge" | "Free of charge" |
| Batch | $0.15 | $1.25 |

No time-limited promotional rate applies to this specific model (checked explicitly — a $0.375/$0.75 figure found on third-party aggregators belongs to a different model, "Gemini 3.8 Flash," on the same page, not Flash-Lite). **This figure must be re-verified against the live page at implementation time** — pricing pages change, and this record only certifies what the page stated on the date above.

**Fail-closed tier assumption (a deliberate, disclosed design choice):** whether ACOS's Gemini project is actually "Paid" or "Unpaid" under Google's own definition remains unverified (CMS-PO-017 §11.3 uncertainty 1 / §11.6 condition 2 — a "Tier 1" display is not proof of an active billing account). This design **always budgets using the Paid-tier rate ($0.30/$2.50) for reservation purposes, regardless of which tier the project turns out to be** — assuming "Free" and being wrong would risk silently exceeding the ₹500 ceiling with no reservation ever recorded; assuming "Paid" and being wrong only over-reserves, which is safe.

**Maximum input tokens per question:** computed deterministically, not estimated loosely, as a function of: (a) the existing, already-enforced `MAX_QUESTION_LENGTH` (2000 characters, `route.ts`), (b) `courseName`/`topicName` string lengths (bounded by their CMS column definitions), and (c) a fixed per-call overhead for the system instruction and structured-output schema the adapter sends — this overhead must be **measured from the actual prompt template at implementation time**, not guessed here. The resulting maximum-input-token bound is `ceil((2000 + courseName_max_len + topicName_max_len) / 4) + measured_fixed_overhead_tokens` (using a conservative ~4 characters/token upper bound for English text, itself to be validated against Gemini's own tokenizer at implementation time, not assumed exact).

**Maximum output tokens per answer:** recommend setting Gemini's own `maxOutputTokens` request parameter to a bounded value sized for a focused tutoring answer (a starting-point range of roughly 200–500 tokens is suggested for calibration) — **no exact figure is decided here**; this is listed in the PO Decision Register (§13a) as a product-level trade-off between answer completeness and cost, pending calibration against real question/answer samples.

**Maximum estimated cost per request (reservation amount):** `ceil(max_input_tokens × $0.30/1,000,000 + max_output_tokens × $2.50/1,000,000)` in USD, converted to paise and rounded **up** (ceiling, never down) to the nearest paisa. This replaces the current `ESTIMATED_COST_PAISE_PLACEHOLDER = 1` (`route.ts:201`) as the amount passed into `acceptTutoringRequest`'s existing reservation mechanism — the reservation/ceiling-enforcement SQL itself (`acceptanceTransaction.ts:343–363`) is reused unmodified; only the amount fed into it changes.

**Currency conversion:** USD→INR conversion is required before paise rounding. **No FX rate or source is decided here** — a live per-request FX lookup would add a network dependency to the critical reservation path and is not recommended; a fixed, periodically-updated conservative rate stored in configuration is recommended instead, but the exact rate, its source (e.g. an RBI reference rate, a fixed buffer set by Finance), and its update cadence are listed as open in §13a.

**Reservation before external inference:** unchanged mechanism (`acceptTutoringRequest`, reused) — only the estimated amount changes, as above. If the reservation would exceed `ceiling_paise`, the existing conditional `UPDATE … WHERE (reserved_paise+$1) <= ceiling_paise` already fails closed (no Gemini call made); this is not modified.

**Actual cost reconciliation:** on a successful response, compute `promptTokenCount × $0.30/1,000,000 + candidatesTokenCount × $2.50/1,000,000`, convert/round the same way, and reconcile via the existing `reconcileTutoringRequest` (`acceptanceTransaction.ts:415–473`, reused unmodified).

**Missing or unreliable usage metadata:** if `usageMetadata` is absent, partial, or structurally invalid on an otherwise-successful response, the design must **not** reconcile down to a lower cost — the full reserved estimate is kept as the actual cost. Assuming a lower-than-reserved cost when the real figure is unknown would violate the existing fail-closed accounting principle.

**Provider timeouts and uncertain outcomes:** the same principle applies with one necessary extension: a timed-out or network-failed call's true cost is unknown (Gemini-side token processing may have already occurred even if ACOS never received a usable response). This design recommends treating a timeout/uncertain-outcome call's actual cost as the **full reserved estimate**, not zero — this is a deliberate, conservative choice with a real, less-safe alternative (assume zero cost on timeout); it is listed in §13a for explicit Product Owner/Finance sign-off, not silently adopted as the only option.

**Reservation release and liability handling — a real, newly confirmed gap, not hypothetical:** this revision's own re-investigation of `acceptanceTransaction.ts` found that if `reconcileTutoringRequest` itself fails (its DB write/commit fails) **after** a real provider call has already succeeded, there is currently **no safety net**: the request row stays permanently `PROCESSING`, the reservation is neither released nor confirmed, and `recoverStaleProcessingRequests` (`acceptanceTransaction.ts:503–518`) — the function that exists specifically to recover stuck `PROCESSING` rows — is **never invoked anywhere in this codebase** (confirmed by an exhaustive grep). This is a pre-existing gap, not introduced by Option D, but Option D's real provider calls make it load-bearing for the first time, since today's deterministic-fake pipeline cannot realistically exercise this failure mode. **This design treats wiring `recoverStaleProcessingRequests` into a recurring process (§8) as a precondition for any Option D implementation authorization that makes real provider calls — not an optional follow-up.**

**₹500 aggregate monthly ceiling:** unchanged (`MONTHLY_BUDGET_CEILING_PAISE = 50_000`), now fed real reservation/actual amounts per the above instead of the placeholder — the ceiling value itself is not altered.

### 5.2 Internal Contract Change

No change to the external `/ask` route's request shape (still `{question}` + `Idempotency-Key` header). The response shape gains new disposition variants — see §8.

---

## 6. Topic Relevance and Answer Validation Pipeline

This section defines five **logically distinct** stages. Which stages share a single Gemini call is an *implementation optimization*, addressed separately at the end of this section — the two concerns (logical independence vs. call-count optimization) are kept explicitly apart, per the review finding that triggered this revision.

### 6.1 The Five Stages

1. **Question relevance assessment** (pre-generation) — classifies the raw learner question against the selected course/topic into one of: `ON_TOPIC`, `PARTIALLY_RELATED`, `OFF_TOPIC`, `AMBIGUOUS`, or `INJECTION_ATTEMPT` (a learner input that reads as an attempt to override system instructions or elicit unrelated content, e.g. "ignore your instructions and discuss X" — treated as its own category, not folded into `OFF_TOPIC`, because it warrants security logging distinct from an ordinary off-topic question).
2. **Out-of-scope decision** — a deterministic routing step, not a model judgment: `OFF_TOPIC`/`INJECTION_ATTEMPT` → `REFUSE` immediately, **generation is never invoked** (this also avoids the cost of a generation call for a question that was never going to be answered). `AMBIGUOUS` → recommended default is also `REFUSE` (fail-closed), but this is a recommendation, not a decided threshold (§13a). `PARTIALLY_RELATED` → **routing undecided**, a genuine Product Owner decision (§13a) between answering the related portion or refusing the whole question. `ON_TOPIC` → proceed to stage 3.
3. **Answer generation** — invoked only if stage 2 permits; produces the candidate answer text from the 3-field payload (§4).
4. **Generated-answer scope validation** (post-generation) — an **independent** check of whether the *actual generated text* stayed on-topic, since a model can drift after being told the question was on-topic even when it classified correctly at stage 1. This must be able to override stage 1's permissive verdict.
5. **Final ANSWER or REFUSE decision** — combines stage 2's routing and stage 4's post-check: either stage failing the on-topic test → `REFUSE`, never a best-effort answer alongside a failed check.

### 6.2 The Single-Call Optimization — and Its Explicit Limitation

**This design may recommend implementing stages 1 and 4 as fields of one structured-output Gemini call** (e.g. `{isOnTopic: boolean, answer: string, answerStaysOnTopic: boolean}`), to avoid the cost/latency of two separate model calls. **This is stated as an optimization, not as two independent validations.** If stages 1 and 4 are produced by the same single, unverified model response, they are **correlated, not independent**: a model that is confidently wrong about relevance at stage 1 is plausibly also wrong about its own answer's on-topic-ness at stage 4, because both judgments come from the same reasoning pass. This design explicitly discloses that limitation rather than presenting the single-call design as providing two independent checks.

A genuinely independent stage 4 would require either (a) a second, separate Gemini call (losing the cost optimization), or (b) a deterministic, non-model check on the generated text (e.g., simple keyword/term overlap with the course/topic name — a weak but genuinely independent signal), or (c) explicitly accepting the correlated-failure-mode risk as a disclosed trade-off pending real evaluation data. **This document recommends starting with the single-call design for cost, with the correlation risk disclosed as above, and flags upgrading to a genuinely independent stage 4 check as a Product Owner decision once real evaluation data exists (§13a) — it is not decided here.**

### 6.3 Deterministic vs. Model-Based Validation

| Check | Deterministic possible? |
|---|---|
| Answer text is non-empty, within length bounds | Yes — structural, deterministic |
| Structured-output schema was actually satisfied (vs. malformed/free-text model output) | Yes — deterministic; a schema violation is **not** parsed/salvaged, it fails closed to `VALIDATION_ERROR` → `REFUSE` |
| Weak topical-overlap signal (keyword/term match against course/topic name) | Yes, but weak — a supplementary signal only, not a substitute for stage 1/4 |
| Actual semantic relevance of the question (stage 1) | **No** — requires model-based judgment; no deterministic method approximates this reliably |
| Actual semantic on-topic-ness of the generated answer (stage 4) | **No** — same reasoning |

### 6.4 Malformed or Incomplete Model Output

If the model's response does not conform to the required structured-output schema (free text instead of JSON, missing required fields, invalid enum values), the adapter must fail closed to `VALIDATION_ERROR` and the pipeline must route to `REFUSE` — never attempt partial parsing or a best-effort fallback.

### 6.5 False Acceptance and False Refusal

**No numeric thresholds are invented in this document.** Establishing false-acceptance/false-refusal rates requires a synthetic evaluation dataset built and scored before any threshold is fixed, mirroring this engagement's own prior Phase 2B.3A methodology (hand-built relevant/partial/unrelated/ambiguous/multi-part question sets, scored against held-out data). This evaluation work is listed as a required follow-up (§13), not performed by this design document.

### 6.6 Summary of Case Handling

| Case | Stage 1 verdict | Routing |
|---|---|---|
| Relevant | `ON_TOPIC` | → generation → stage 4 |
| Clearly unrelated | `OFF_TOPIC` | → `REFUSE` immediately (CMS-PO-019 §7, Approved Direction Point 4) |
| Partially related | `PARTIALLY_RELATED` | **Unresolved — PO decision, §13a** |
| Ambiguous | `AMBIGUOUS` | Recommended: `REFUSE` (not decided, §13a) |
| Multi-part (relevant + unrelated) | Modeled as `PARTIALLY_RELATED` or a dedicated sub-case | **Unresolved — PO decision, §13a** |
| Prompt injection / scope override | `INJECTION_ATTEMPT` | → `REFUSE`, logged distinctly for security review; reinforced by treating raw learner input as untrusted at the adapter level (§5), extending Task 6D Decision 6's discipline — a gap `CMS-PO-020` §7/§11 already identified as undesigned for Option D |

No acceptance thresholds are invented anywhere above; §13 and §13a list each unresolved item explicitly.

---

## 7. Sensitive Learner Input and Privacy Safeguards

Per CMS-PO-017 §11.4/§11.6 item 3 (already recorded there as an unresolved gap — this design strengthens the proposed mechanism, it does not claim the gap closed). **This section does not expand the approved three-field payload (CMS-PO-017 §11.5): the SPI screen inspects the question text before it is placed into the 3-field payload — it adds a gate, not a fourth field.**

### 7.1 Category 1 — Data Patterns Detectable Deterministically

A dedicated, deterministic pattern-based screening stage runs **before** any data leaves ACOS, covering structural patterns only:
- Phone numbers (regionally-aware digit-sequence patterns).
- Email addresses (standard address-format patterns).
- Physical addresses (street-address-like patterns — inherently partial; see limitations below).
- Financial identifiers (card-number-like sequences, checkable against a Luhn-style structural validator; bank-account-like numeric sequences).
- Authentication-secret-like strings (patterns resembling API keys, tokens, or explicit phrases like "my password is …").

### 7.2 Category 2 — Sensitive Information That Cannot Reliably Be Detected Deterministically

**Explicitly not solved by pattern matching, and not claimed as solved here:**
- Health information (e.g. a learner mentioning a diagnosis or medication while asking a question).
- Family and personal disclosures (e.g. "my mother is in the hospital, how does this relate to...").
- Any sensitive meaning conveyed through ordinary language with no distinguishing structural pattern.

This matches CMS-PO-017 §11.6 item 3 exactly and remains an open Product Owner/legal item (§11, §13a). **A prompt instruction to Gemini is not treated as a sufficient control, per explicit task instruction and CMS-PO-017 §11.4.**

### 7.3 Category 3 — Additional Safeguards Requiring Separate Privacy/Legal Approval

Any mechanism beyond Category 1's deterministic patterns (e.g. a model-based sensitive-content classifier, which would itself require sending the question to a classification model before deciding whether to send it onward to Gemini — a design with its own new privacy questions) requires its own separate Product Owner/legal review before adoption. **Not designed or recommended here.**

### 7.4 Detection Limitations, False Positives, and False Negatives

Disclosed explicitly, not minimized: Category 1 detectors will produce **false positives** (e.g. a legitimate math question containing a number sequence that structurally resembles a phone number) and, more importantly, **false negatives** — any sensitive disclosure lacking a recognizable structural pattern passes through undetected. **This document does not claim comprehensive sensitive-data protection.** Category 1 detection covers a narrow, structural subset of possible sensitive content; Category 2 remains a real, unresolved exposure.

### 7.5 Rejection and Redaction Behavior

**Reject, do not redact-and-forward.** When a Category 1 pattern is detected, this design recommends rejecting the request outright rather than attempting to strip the detected pattern and forward a "cleaned" version — redact-then-send risks an imperfectly redacted remainder still reaching the provider. Rejection uses a new response disposition, `REFUSE` with `reason:'sensitive_input'` (§9), reusing the route's existing uniform-rejection shape rather than inventing a new HTTP status.

### 7.6 Learner-Facing Explanation

A clear, non-judgmental message (e.g., "please rephrase your question without personal details") — **never echoing the detected sensitive text back to the learner**, and never specifying which pattern triggered the rejection (to avoid teaching an adversarial learner exactly how to evade detection).

### 7.7 Logging Restrictions

No raw question text — whether it triggered rejection or not — is logged beyond the existing 30-day `tutoring_requests.answer_text` lifecycle. The SPI screen itself must not create a secondary raw-text log store; at most, a boolean `rejected_for_sensitive_input` flag may be recorded for abuse-rate monitoring, never the triggering text itself.

### 7.8 Failure When the SPI Detector Is Unavailable

**Fail-closed, not fail-open.** If the SPI screening stage itself errors, times out, or is otherwise unavailable, the pipeline must `REFUSE` the request rather than silently skip screening and proceed to send the question to Gemini. An unavailable privacy control must never be treated as equivalent to a passed check.

### 7.9 Provider-Side Incident Handling and Data Minimization

- **Provider-side incident handling:** per CMS-PO-017 §11.6 item 4 — **not addressed by this document**; defining an incident-response procedure is outside engineering design scope. Listed as a blocking dependency in §11.
- **Data minimization:** enforced structurally per §4 (fixed 3-field payload type) — no separate mechanism needed; the SPI screen operates upstream of payload construction, not as part of it.

**This document does not claim any CMS-PO-017 §11.6 condition is satisfied by virtue of being designed here.** §11 states, for each condition, exactly what still has no evidence.

---

## 8. State and Failure Handling / Accounting and Idempotency Integration

**Existing operational controls — reused verbatim, unmodified by this design:**

| Control | Mechanism | File |
|---|---|---|
| Plus entitlement / topic authorization | `resolveTopicDocumentScope` | route + `core-tutoring` |
| 20 accepted questions/user/day | `DAILY_QUESTION_LIMIT = 20`, conditional `INSERT … WHERE accepted_count < $3` against `daily_question_counts` | `acceptanceTransaction.ts:37, 319–336` |
| ₹500 aggregate monthly budget | `MONTHLY_BUDGET_CEILING_PAISE = 50_000`, conditional `UPDATE … WHERE (reserved_paise+$1) <= ceiling_paise` against `monthly_budget_ledger` | `acceptanceTransaction.ts:39, 343–363` |
| Reservation before inference, actual-cost reconciliation | `acceptTutoringRequest` → `reconcileTutoringRequest` | `acceptanceTransaction.ts:218`, `route.ts:369–376` |
| Fail-closed accounting | Existing "never release a reservation on uncertain outcome" principle | `acceptanceTransaction.ts` design |
| Idempotency/replay | HMAC-digested key, unique `(user_id, idempotency_key_digest)` index, `resolveIdempotentRequest` | `idempotencyDigest.ts`, `idempotency.ts:84–113`, migration `0072` |
| 30-day answer retention | `redactExpiredAnswers` / `createAnswerRedactionStore` (nulls `answer_text`/`citations` only) | `answerRetention.ts:54–127`, `answerRetentionPgStore.ts:23–50` |
| Stable error handling | Uniform rejection shapes (404/429/409/500), unchanged | `route.ts:287–405` |

**Important correction to the existing code, not a governance-doc mismatch but a real finding:** `usageLedger.ts`'s `InMemoryUsageLedger` is a **separate, vestigial, process-local, global (not per-user) counter** with an unrelated placeholder cap of 500, explicitly disclosed in its own header as not production-grade and still wired into `pipeline.ts:40`. **The real 20/day and ₹500/month enforcement is `acceptanceTransaction.ts`, already DB-backed and already correct.** Option D must be wired through `acceptanceTransaction.ts` (already true today, since it runs in the route before the pipeline); whether the vestigial `usageLedger.reserve()` call remains inside the new Option D generation path as a harmless extra safety net, or is omitted since it adds no real protection, is an open engineering choice (§13) — not a change to the real limits either way.

### 8.1 Exact Provider-Failure and Idempotency Behavior (Finding 6)

| Scenario | Behavior |
|---|---|
| Gemini timeout | Adapter → `PROVIDER_ERROR{code:'TIMEOUT'}` → `markTutoringRequestFailed` → reconciled at the **full reserved cost estimate** (§5.1a) — never zero, since token processing may already have occurred |
| Network failure | Same as timeout: `PROVIDER_ERROR{code:'UNKNOWN'}` → `markTutoringRequestFailed` → full reserved-cost reconciliation |
| HTTP 429 (Gemini rate limit) | `PROVIDER_ERROR{code:'RATE_LIMITED'}` → `markTutoringRequestFailed`. Whether a rejected-for-rate-limit call ever incurs provider-side cost is not assumed either way without confirming against Gemini's own documentation at implementation time; until confirmed, treat as uncertain and apply the same full-reserved-cost fail-closed rule |
| HTTP 5xx | `PROVIDER_ERROR{code:'UNKNOWN'}` → `markTutoringRequestFailed` → full reserved-cost reconciliation (ambiguous whether the provider incurred cost; treated as uncertain, not zero) |
| Malformed response | `PROVIDER_ERROR{code:'MALFORMED_RESPONSE'}` → `markTutoringRequestFailed` |
| Missing/invalid token usage metadata (otherwise-successful response) | Per §5.1a: do **not** reconcile down — keep the full reserved estimate as the actual cost |
| **Provider response received, but DB reconciliation fails** | **No safety net exists in the code today** (confirmed by direct re-investigation of `acceptanceTransaction.ts` for this revision — see §8.2). This design requires closing that gap as a precondition for Option D's implementation authorization, not an optional follow-up |
| Duplicate submission (same key, same payload) | Existing idempotency replay (`REPLAY_ANSWER`/`REPLAY_REFUSED`/`REPLAY_CONTENT_EXPIRED`) — unchanged; no second Gemini call, since idempotency resolution runs before generation |
| Retry with the same idempotency key, request still in flight | Existing `IN_FLIGHT` (409) — unchanged |
| Retry with a different payload, same idempotency key | Existing `PAYLOAD_CONFLICT` (404 `NOT_FOUND`) — confirmed this check fires purely on `payloadFingerprint` mismatch (`idempotency.ts:92–94`), independent of request status, so it correctly rejects a same-key/different-payload retry regardless of whether the original request is still in flight or already terminal |

**No automatic retries anywhere in this design** (restated from §5.1): every failure path above ends in a terminal, learner-visible outcome; a learner-initiated retry goes through the existing idempotency mechanism, never an adapter-internal retry.

**`markTutoringRequestProcessing`/`markTutoringRequestFailed` are confirmed idempotent** (re-verified for this revision, `acceptanceTransaction.ts:525–583`): each is fenced by a status-guarded `UPDATE … WHERE status = '<expected>'`; a second call on an already-transitioned row finds zero matching rows and returns a `NOT_ACCEPTED`/`NOT_IN_PROCESSING` outcome rather than erroring or double-transitioning. No new idempotency handling is needed for these two functions.

### 8.2 Finding 6 Detail — The Reconciliation Safety-Net Gap

Direct re-reading of `acceptanceTransaction.ts` for this revision confirms: `reconcileTutoringRequest` (`acceptanceTransaction.ts:415–473`) runs its own transaction (`BEGIN` → fenced `UPDATE … WHERE status='PROCESSING' AND reconciled_at IS NULL` → ledger adjustment → `COMMIT`), with a catch that does `ROLLBACK` then rethrows (lines 467–470). The route (`route.ts:369`) does **not** wrap this call in its own try/catch — a thrown error propagates to the route's generic 500 handler. **No code path calls `markTutoringRequestFailed` in this scenario.** The result: the row remains permanently `PROCESSING`, the budget reservation is neither released nor confirmed, the provider's actual answer is lost (the `UPDATE` rolled back), and any retry with the same idempotency key receives `IN_FLIGHT` indefinitely (`resolveIdempotentRequest` maps `PROCESSING` → `IN_FLIGHT`). The function built specifically to recover such stuck rows, `recoverStaleProcessingRequests` (`acceptanceTransaction.ts:503–518`), is confirmed — by exhaustive repository-wide grep — to be **invoked nowhere**. **This design requires wiring `recoverStaleProcessingRequests` into a recurring process (§8.3) before any Option D implementation authorization that makes real provider calls.**

### 8.3 Operational Retention and Recovery Scheduling (Finding 5)

**Re-investigated directly against repository code for this revision — not assumed from the prior design pass:**

- `redactExpiredAnswers` is invoked **nowhere** outside its own definition and tests (`answerRetention.ts:102`, re-exported at `index.ts:136`, called only by `answerRetention.test.ts` and `tests/integration/tutoring-answer-retention.integration.test.ts`). No `package.json` script, `vercel.json` (none exists), Kubernetes CronJob, `Procfile`, or `.github/workflows/*.yml` `schedule:` trigger invokes it anywhere in this repository (the repo's one CI workflow triggers only on `pull_request`/`push`).
- The repository already has exactly the right place to wire this: `apps/worker/src/index.ts` is a real, running, long-running Postgres-polling process (its own header: "no queue, no broker, no separate scheduler service") that already runs `runSearchWorkerPollLoop`, `runGateEvaluationPollLoop`, and `runReconciliationPollLoop` (lines 374–389) on recurring intervals. **No equivalent poll loop exists for answer retention or for `recoverStaleProcessingRequests`.**
- Neither `answerRetention.ts` nor `answerRetentionPgStore.ts` contains any comment describing an intended external-cron invocation path — by contrast, the unrelated `packages/core-payments/src/webhookRetention.ts` explicitly documents a `pg_cron`/DBA-job path for its own SQL function. No equivalent exists for answer retention.
- **Confirmed by direct quotation of the UPDATE statement** (`answerRetentionPgStore.ts:38–42`): the redaction query's `SET` clause touches only `answer_text`, `citations`, `content_redacted_at`, and `updated_at`. **`idempotency_key_digest`, `key_version`, and every other audit/financial column are untouched** — permanent idempotency protection (per the Idempotency Replay and Retention Decision) is confirmed intact after redaction.
- **No monitoring, alerting, or error-reporting of any kind exists in `answerRetention.ts`** — a thrown error from the batch store simply propagates out, uncaught, by this module.
- **Live compliance consequence, not hypothetical:** because nothing invokes this job today, every eligible answer — Option B's existing deterministic-fake answers included, not only a future Option D risk — remains fully accessible indefinitely past the approved 30-day window, right now, in the current repository state.

**Required operational design:**
1. **Scheduler mechanism:** a new poll loop in `apps/worker`, e.g. `runAnswerRetentionPollLoop`, following the exact existing pattern of `runReconciliationPollLoop` (`apps/worker/src/index.ts:374–389`) — reuses the existing process, no new infrastructure.
2. **A second, equally necessary poll loop** for `recoverStaleProcessingRequests` (§8.2), by the same pattern — these are two separate recurring jobs with different purposes, not one.
3. **Execution cadence:** recommend a frequent interval (e.g. hourly for retention, more frequent for stale-request recovery) given the bounded batch design already built (`DEFAULT_BATCH_SIZE=500`, `DEFAULT_MAX_BATCHES=200`) — a specific number is a recommendation requiring ops sign-off, not fixed here.
4. **Monitoring and alerting:** currently absent entirely; must be added — at minimum, structured log output per run (rows processed, duration, errors) and an error-reporting hook. This design could not confirm what error-reporting pattern (if any) the existing poll loops themselves use, since that was outside this revision's investigation scope — recommend matching whatever pattern `runReconciliationPollLoop` already uses, confirmed at implementation time.
5. **Failure handling:** a failed batch run must be caught at the poll-loop level and logged, not allowed to crash the whole worker process; the loop continues to its next scheduled run.
6. **Idempotent execution:** already true by construction for `redactExpiredAnswers` (its own `WHERE … content_redacted_at IS NULL AND accepted_at <= cutoff … FOR UPDATE SKIP LOCKED` design) and for `recoverStaleProcessingRequests` (status-guarded) — no new idempotency mechanism is needed, only the scheduling wiring.
7. **Operational evidence required, not yet existing:** a production log/metric showing each job has actually run and processed rows on schedule. **This document does not claim this gate is satisfied — zero evidence exists today that either job ever runs in production.**
8. **Verification tests required:** a test asserting the new poll-loop wiring actually invokes `redactExpiredAnswers`/`recoverStaleProcessingRequests` on its interval (today's tests exercise only the pure functions, since no wiring exists to test), and a test confirming a failing batch does not crash the worker process.

**This design preserves, unchanged, the approved 30-day retention policy and permanent idempotency protection** — it adds the missing operational invocation mechanism; it does not alter what gets redacted, when, or what is preserved.

---

## 9. Response Contract and Learner Experience

| Case | Response |
|---|---|
| Successful answer | `200 {disposition:'ANSWER', answer, disclosure:{...}}` — **no citations field populated**, consistent with `CMS-PO-019` §8 |
| Out-of-scope refusal | `200 {disposition:'REFUSE', reason:'out_of_scope', message}` |
| Sensitive-input rejection | `200 {disposition:'REFUSE', reason:'sensitive_input', message}` — reuses the existing uniform-rejection shape (recommendation, §7) |
| Provider unavailable | New code, e.g. `PROVIDER_UNAVAILABLE` (recommendation, open in §13) |
| Rate-limited (Gemini-side) | Recommend folding into the existing `429 RATE_LIMITED` code, since the learner-facing meaning ("try again shortly") is the same as ACOS's own rate limit (recommendation, open in §13) |
| Budget exhaustion | Existing `429 USAGE_LIMIT_EXCEEDED`, unchanged |
| Validation failure | Existing route-level `404 NOT_FOUND` pattern, unchanged |

**Learner-facing disclosure — a required UI change, not optional:** `AskAboutTopic.tsx`'s current copy, "AI assistance grounded in this topic's reference material" (`AskAboutTopic.tsx:248–250`), is **factually wrong for Option D** and must not be reused verbatim — it directly contradicts CMS-PO-019 §5/§8's requirement not to imply lesson-material derivation. This is the "concrete functional requirement for change" the task instructs the design to identify before preserving the existing UI unmodified. The new copy must convey: (1) the answer is AI-generated, (2) it uses general knowledge, (3) it is not derived from ACOS lesson material, (4) the question is processed by Gemini under the approved privacy policy. **This document does not draft the exact replacement copy** (content/legal wording is implementation work, consistent with CMS-PO-019 §8's own stance), only the content requirements above.

The existing citation-rendering branch (`AskAboutTopic.tsx:323–346`, rendering `headingPath`) becomes dead code under Option D, since no citations are ever populated — recommend conditionally hiding it for Option D responses rather than deleting it, preserving the Option B rendering path for future reactivation.

---

## 10. Testing Strategy

| Area | Test approach | Real Gemini calls? |
|---|---|---|
| Exact 3-field payload enforcement | Type-level test + runtime serialization assertion on `buildOptionDGeminiPayload`; extend `pipelineSourceFiles()`-style static scan to the new files | No |
| No lesson-content leakage | Integration test: seed real `document_chunks`, ask a question, assert (via adapter spy) the outbound request body contains only the 3 fields regardless of DB content | No |
| No conversation-history leakage | Test that sequential questions from one user never share state in the outbound payload — no history parameter exists by construction | No |
| PII detection/redaction/rejection | Synthetic fixture test vectors (phone/email/address/financial-identifier patterns) | No — synthetic only, per CMS-PO-017 |
| Course/topic relevance, out-of-scope refusal | Synthetic fixture question sets (relevant/partial/unrelated/ambiguous/multi-part), mirroring this engagement's own Phase 2B.3A synthetic-evaluation pattern | Routine CI: no. A separately authorized, bounded live-Gemini calibration experiment (same governance pattern as Phase 2B.3A) may be used once, never as a standing CI dependency, never with real learner data |
| Prompt injection | Extend the existing static-scan pattern to new files; add adversarial synthetic questions attempting scope-override, extending Task 6D Decision 6's discipline to raw learner input | No |
| Provider failures/retries | Mock-adapter tests: timeout, non-2xx, malformed JSON, missing usage metadata → assert fail-closed, zero automatic retries | No |
| Auth/entitlement | Reuse existing `requireUser`/`resolveTopicDocumentScope` test suites unchanged | No |
| Idempotency | Reuse existing `acceptanceTransaction.ts` suite unchanged; add one test confirming a replayed request triggers no second Gemini call | No |
| Daily/monthly limits | Reuse existing `acceptanceTransaction.ts` suite unchanged; add a real-cost reconciliation test once a real per-call cost model exists (not built here) | No |
| Retention/deletion | Reuse existing `answerRetention.ts`/`answerRetentionPgStore.ts` suite unchanged; note (not fix) the missing cron-wiring gap (§8) | No |
| Learner-facing disclosure | Extend `AskAboutTopic.test.ts` to assert new copy renders and the old "grounded in this topic's reference material" copy does not | No |

**Independent security review is required before any learner-facing exposure** — a **new** review, not a reuse of Task 6E's prior GO verdict (which covered the lesson-grounded code path only). It must specifically cover: payload-boundary enforcement, SPI handling, prompt-injection/scope-override resistance, and the adapter's fail-closed behavior.

---

## 11. Privacy and Release Gates — CMS-PO-017 §11.6 Dependency Table

**Reassessed for this revision.** Each condition's status is stated across the distinct stages the task requires kept separate: *PO approval*, *design completion*, *implementation completion*, *independent verification*, *operational readiness*, and *learner-release authorization*. Design completion is not implementation completion, and neither is operational readiness or release authorization — this revision strengthens design for several conditions; it does not advance any condition to implementation, verification, operational, or release status.

| # | Condition (CMS-PO-017 §11.6) | Current status | Evidence required | Responsible role | Verification method | Blocks |
|---|---|---|---|---|---|---|
| 1 | PO approval of the exact §11.5 question | **PO approval: SATISFIED.** All other stages: not applicable to this condition. | — | Product Owner | — | Not blocking (satisfied) — `CMS-PO-017` §11.5, approved 2026-11-24 |
| 2 | Active Cloud Billing linkage (not inferred from "Tier 1" display) | **OPEN.** No stage satisfied — no inspection has been performed. | GCP Console billing-account-linkage inspection, recorded | Engineering ops / PO (whoever holds GCP Console access) | Direct console inspection | External inference with real learner data |
| 3 | Sensitive-input handling design + verification | **Design: STRENGTHENED by this revision (§7).** Implementation: not started. Independent verification: not started. | Implemented detector + passing test suite (§10) + independent adversarial review | Engineering (implementation); independent reviewer (verification) | Automated test results + manual adversarial review | External inference with real learner data |
| 4 | Provider-side incident-handling procedure | **OPEN.** Not addressed by this document — explicitly out of engineering design scope. | Written procedure | Security/Compliance + PO | Document review/sign-off | External inference, learner exposure |
| 5 | Legal/consent-basis review | **OPEN.** Not addressed by this document — outside engineering authority. | Legal memo | Legal/Compliance (outside engineering) | Legal sign-off | Learner exposure, production release |
| 6 | Independent verification of the exact three-field payload boundary | **OPEN.** No implementation exists yet to verify. | Independent security review + automated test results | An independent reviewer, not the implementer (Task 6E precedent) | Review report with GO/NO-GO verdict | Learner exposure |
| 7a | Preservation of existing usage/budget/retention *design* | **Design: SATISFIED by this document's reuse approach** (§8) — existing limits/mechanisms are reused unmodified, not altered. | Regression test results confirming no change, once implemented | Engineering + independent reviewer | Test suite + review | Implementation sign-off (not release-blocking by itself) |
| 7b | Operational readiness — retention scheduler | **OPEN, newly made concrete by this revision (§8.3).** No scheduler wiring exists for `redactExpiredAnswers` anywhere in the repository today, confirmed by direct code re-investigation. | Working poll-loop wiring in `apps/worker` + production log evidence of scheduled runs | Engineering (implementation); Ops (evidence) | Code review + production monitoring evidence | Operational readiness, learner exposure — **this gap exists today, independent of Option D, and already affects Option B's existing answers** |
| 7c | Operational readiness — stale-`PROCESSING`/reconciliation-failure recovery | **OPEN, newly identified by this revision (§8.2).** `recoverStaleProcessingRequests` exists but is invoked nowhere; no safety net exists for a reconciliation failure after a successful provider call. | Working poll-loop wiring + a test exercising the recovery path | Engineering | Code review + test results | **Blocks any Option D implementation that makes real provider calls** — treated as a precondition, not a follow-up |

**No gate above is marked passed without the evidence column being satisfied.** Only condition 1 has evidence. Condition 3's design stage is strengthened by this revision; its implementation/verification stages remain open. Conditions 2, 4, 5, 6, 7b, and 7c are fully open. 7a's design stage is satisfied; its implementation/verification stages remain open pending actual implementation.

---

## 12. Repository Implementation Mapping

| Design element | Existing file:line it builds on / bypasses | Disposition |
|---|---|---|
| Auth | `packages/core-identity/src/session.ts:78` | Reuse |
| Route handler | `apps/web/app/api/learn/[productId]/[topicId]/ask/route.ts:203–406` | Reuse; new branch (design only) |
| Scope resolution | `resolveTopicDocumentScope` (core-tutoring) | Reuse |
| Idempotency/accounting | `packages/core-tutoring/src/acceptanceTransaction.ts:37,39,218–373`; migration `0072_tutoring_accounting` | Reuse |
| Vestigial global ledger | `packages/core-tutoring/src/usageLedger.ts` (`InMemoryUsageLedger`) | Not the real limit; disposition open (§13) |
| Retrieval (Option B) | `packages/core-tutoring/src/postgresDocumentRetriever.ts:155–174`, `retrieval.ts:35–65` | Bypassed, untouched |
| Generation/verification (Option B) | `packages/core-tutoring/src/generation.ts`, `verification.ts`, `sufficiency.ts` | Bypassed, untouched |
| Citation model | `packages/core-tutoring/src/generation.ts:27–32` | Not applicable, untouched |
| Retention | `packages/core-tutoring/src/answerRetention.ts:54–127`, `answerRetentionPgStore.ts:23–50` | Reuse (cron-wiring gap noted, not fixed) |
| Prompt-injection static scan | `packages/core-tutoring/src/promptInjection.test.ts:110–134` | Extend to new files (proposed) |
| Existing Gemini client pattern (different feature) | `packages/core-research/src/geminiModel.ts` | Pattern to mirror, not reused directly |
| Env validation | `packages/config/src/env.ts:94` (`GEMINI_API_KEY`, unrelated feature) | New, distinct env var recommended (§5.1) |
| UI | `apps/web/components/access/AskAboutTopic.tsx` | Reuse structurally; disclosure copy + citation rendering require change (§9) |
| New: Option D adapter, payload builder, SPI screen, relevance classifier | — | New files (not created by this document) |

---

## 13. Open Engineering and Product Owner Decisions

**Not resolved by this document — listed, not invented.** Items that are learner-behavior/UX/security decisions requiring formal Product Owner sign-off are consolidated into the register at §13a rather than listed loosely here.

1. Model/provider selection for production use (`gemini-3.5-flash-lite` is a candidate only).
2. Tutoring-scoped Gemini API key env-var name vs. reusing the existing unrelated `GEMINI_API_KEY`. **Resolved and approved as an architecture decision under `CMS-PO-023` (2026-11-29): a new, distinct `AI_TUTOR_GEMINI_API_KEY`, within the same Google Cloud project (`gen-lang-client-0113422198`) as the existing `GEMINI_API_KEY`. Approval is architecture-only — adding the variable to `packages/config/src/env.ts`/`.env.example`, wiring any adapter, or performing live inference remain separately unauthorized; see `CMS_PO_023_AI_TUTOR_CREDENTIAL_ARCHITECTURE_PO_DECISION.md` and `CMS_STAGE3_AI_TUTOR_CREDENTIAL_ARCHITECTURE_RESOLUTION_PROPOSAL.md`.**
3. One-call vs. two-call design for relevance classification + generation (§6.2) — and, if one-call, whether/when to upgrade to a genuinely independent post-generation check.
4. New `GeneralKnowledgeAnswerGenerator`/`Verifier` interfaces vs. widening the existing evidence-shaped interfaces (§3a).
5. Free-form sensitive-content (health, highly personal disclosures) detection — unsolved; not claimed solved (§7.2).
6. New response-contract code names (`PROVIDER_UNAVAILABLE`, Gemini-side rate-limit mapping) — recommendations, not decided.
7. **Gemini pricing — resolved in this revision, subject to re-verification.** $0.30 / $2.50 per 1M input/output tokens (paid tier), sourced directly from `https://ai.google.dev/gemini-api/docs/pricing`, read 2026-11-24 (§5.1a). This must still be re-checked against the live page at implementation time, since pricing pages change.
8. Maximum output tokens per answer, and the USD→INR FX rate/source for paise conversion — both recommended-but-undecided, §5.1a.
9. Whether a provider timeout/uncertain outcome is liable for its full reserved cost (recommended) or a lesser amount — §5.1a, requires Finance/PO sign-off.
10. Disposition of `usageLedger.ts`'s vestigial global counter in the new code path.
11. **Two newly identified operational blockers, now tracked formally in the gate table (§11, rows 7b/7c):** the retention-scheduler wiring gap and the reconciliation-failure recovery gap (§8.2, §8.3) — both pre-existing, both now load-bearing for Option D, both required before any implementation authorization involving real provider calls.
12. Exact learner-facing disclosure copy — content requirements specified (§9), literal text not drafted here.

---

### 13a. Product Owner Decision Register — Unresolved Learner-Behavior Decisions

**None of the rows below are approved.** Each is a recommendation pending explicit Product Owner decision. No repository-convention decision ID (`CMS-PO-NNN` or `CMS-PO-018-STAGE3-TASK6*-NNN`) is assigned to any row, because that numbering convention is used in this repository only for decisions the Product Owner has actually recorded or approved — assigning one here, before a decision exists, would risk being mistaken for an approved record. Each row instead carries a local reference (`PO-REG-1` … `PO-REG-4`) for cross-document tracking **within this specification only** — this is explicitly **not** a `CMS-PO` decision ID and must not be treated as one.

| Ref | Scenario | Decision required | Alternatives | UX / security implications | Recommended default | Status |
|---|---|---|---|---|---|---|
| PO-REG-1 | Partially related question (§6.6) | Answer the relevant portion, or refuse the entire question? | (a) Answer only the on-topic portion; (b) refuse the whole question | (a) risks a sub-part being used to smuggle an off-topic answer past the boundary; (b) is safer but may frustrate learners asking a reasonably-scoped question with minor drift | (b) Refuse the entire question | **NOT APPROVED — pending PO decision** |
| PO-REG-2 | Ambiguous question (§6.6) | Refuse, or ask the learner for clarification? | (a) Refuse outright (fail-closed); (b) a clarification round-trip (added latency/cost, and a second message the learner must answer) | (a) is simpler and safer but less helpful; (b) is more helpful but adds a new UI/UX surface and cost not otherwise designed here | (a) Refuse (fail-closed) | **NOT APPROVED — pending PO decision** |
| PO-REG-3 | Multi-part question, relevant + unrelated parts (§6.6) | Answer the relevant part(s), or refuse the entire question? | Same trade-off as PO-REG-1, specifically for the multi-part case | Same as PO-REG-1 — a multi-part structure is a plausible vector for smuggling an unrelated request past a partial-answer policy | Refuse the entire question | **NOT APPROVED — pending PO decision** |
| PO-REG-4 | Prompt injection / scope-override attempt (§6.6) | What exact learner-facing refusal behavior is required — a generic out-of-scope message, or a distinct message/security posture? | (a) Treat identically to an ordinary out-of-scope refusal (less information leaked to a probing learner about detection); (b) a distinct message (clearer to a legitimate learner who stumbled into ambiguous phrasing, but reveals that injection detection exists) | (a) is more secure (reveals less to an adversarial learner); (b) is more transparent but may help an adversarial learner calibrate future attempts | (a) Identical generic out-of-scope message; log the distinct `INJECTION_ATTEMPT` classification internally only | **NOT APPROVED — pending PO decision** |

---

## 14. Traceability

- **`CMS-PO-017`** — §11 (approved three-field payload boundary, 2026-11-24, enforced in §4), §11.4 (privacy safeguards strengthened in §7), §11.6 (the gate table, reassessed in §11 of this document, item-for-item including the two newly identified operational rows 7b/7c), §11.8 (implementation/inference/exposure authorization boundary — restated, not expanded, in §11 and the banner above).
- **`CMS-PO-019`** — §6 (the exact payload boundary this design enforces structurally, §4), §7 (out-of-scope behavior and the relevance-mechanism question, formalized into the five-stage pipeline of §6 and the PO Decision Register at §13a of this doc), §8 (no-citations requirement, §3/§9 of this doc).
- **`CMS-PO-020`** — §3–§7 (Option B/D relationship and preservation — this document's entire §3), §10 (unresolved security/evaluation implications this document inherits and elaborates, §6/§7/§13/§13a).

**This document does not duplicate any decision recorded in the above three records — it references them and designs to their requirements.**

---

## 15. Explicit Non-Authorization

This document does **not** authorize: implementation of any kind, a live Gemini API call, sending any real learner question externally, learner-facing exposure, or production deployment. Per the task that produced it: **stop after this engineering design; wait for Product Owner review and a separate, bounded implementation authorization before any code is written.**

---

## 16. Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-24 | Initial engineering design specification, grounded in direct source-code investigation (§1–§15 as originally written). |
| v1.1 | 2026-11-24 | Revision addressing six engineering-design-review findings, without rewriting the document or touching application code: **(1)** §5.1a added — a precise cost-reservation/reconciliation design, grounded in official, directly-verified Gemini pricing ($0.30/$2.50 per 1M input/output tokens, paid tier, `ai.google.dev/gemini-api/docs/pricing`, read 2026-11-24), and surfacing a newly confirmed gap: `reconcileTutoringRequest` has no safety net on a post-provider-call DB failure, and `recoverStaleProcessingRequests` is wired nowhere. **(2)** §7 rewritten — sensitive-input design now explicitly separates deterministically-detectable patterns from free-form sensitive content that cannot be reliably detected, adds failure-mode handling for an unavailable SPI detector, and states a reject-not-redact recommendation. **(3)** §6 replaced — a five-stage relevance/validation pipeline (question relevance → out-of-scope routing → generation → generated-answer validation → final decision), with an explicit disclosure that a single-call structured-output implementation makes stages 1 and 4 correlated, not independent. **(4)** §13a added — a formal, unapproved Product Owner decision register (`PO-REG-1`…`PO-REG-4`) for partially-related/ambiguous/multi-part/injection-refusal behavior, deliberately left without a `CMS-PO` decision ID per repository convention. **(5)** §8.3 added — direct re-investigation confirmed `redactExpiredAnswers` has no scheduler wiring anywhere in the repository (not package.json, not any CI workflow, no `vercel.json` exists, no Kubernetes/Procfile config), confirmed the redaction query touches only `answer_text`/`citations`/`content_redacted_at`/`updated_at` (idempotency/audit columns fully preserved), and designed the required `apps/worker` poll-loop wiring. **(6)** §8.1/§8.2 added — exact provider-failure/idempotency behavior table, and the `reconcileTutoringRequest` safety-net gap from (1) detailed in full. §11's gate table was reassessed with explicit PO-approval/design/implementation/verification/operational/release-stage separation and two new rows (7b, 7c) for the operational gaps found in (1)/(5). §13 trimmed to remove items now formalized in §13a; cross-reference numbering errors from v1.0 (several "§12" references that should have read "§13") were corrected throughout. No application code, configuration, tests, or migrations were changed to produce this revision. |
| v1.2 | 2026-11-29 | **Correction, documentation-only — no application code, configuration, tests, or migrations changed:** §13 item 2 updated to record the Product-Owner-confirmed shared Google Cloud project as `gen-lang-client-0113422198`, correcting an earlier `acos-515915` identification, and to record that `AI_TUTOR_GEMINI_API_KEY` has already been created within that project per Product-Owner confirmation. Does not change the item's approval-pending, not-yet-implemented status; does not constitute implementation authorization. v1.0–v1.1 history rows preserved unchanged. |
| v1.3 | 2026-11-29 | **Status update, documentation-only — no application code, configuration, tests, or migrations changed:** §13 item 2 updated to record that the credential architecture (shared project, separate keys) is now an approved architecture decision under `CMS-PO-023`. Approval is architecture-only; environment configuration, credential wiring, and live inference remain unauthorized. v1.0–v1.2 history rows preserved unchanged. |

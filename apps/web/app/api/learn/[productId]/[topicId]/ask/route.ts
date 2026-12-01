import { NextResponse, type NextRequest } from 'next/server';

import { loadEnv } from '@acos/config';
import { UnauthenticatedError, requireUser } from '@acos/core-identity';
import type { RateLimitPolicy } from '@acos/rate-limit';
import {
  acceptTutoringRequest,
  ANSWER_NO_LONGER_AVAILABLE_MESSAGE,
  askAboutTopic,
  DeterministicFakeAnswerGenerator,
  DeterministicFakeAnswerVerifier,
  DeterministicFakeSufficiencyClassifier,
  IdempotencyKeyConfigError,
  InMemoryUsageLedger,
  loadHmacKeyVersions,
  markTutoringRequestFailed,
  markTutoringRequestProcessing,
  PostgresDocumentRetriever,
  reconcileTutoringRequest,
  resolveTopicDocumentScope,
  ScopeResolutionError,
  UsageLimitExceededError,
  type DocumentChunk,
  type HmacKeyVersions,
  type RetrieveRelevantChunksFn,
  type TutoringPipelineDeps,
} from '@acos/core-tutoring';

import { commerceRepositories } from '../../../../../../src/server/commerceRepositories';
import { checkLimits } from '../../../../../../src/server/rateLimit';
import { readSessionToken } from '../../../../../../src/server/session';

// Stage 3, Task 4, Phase 5 (CMS-PO-018-STAGE3-AUTH-001): wires the
// persistent PostgreSQL accounting/idempotency layer (Phases 1-4,
// independently verified) in front of this route's existing pipeline.
// -----------------------------------------------------------------------
// Ordering is deliberate and load-bearing: requireUser -> Content-Type/
// Origin -> rate limit -> question validation -> SCOPE RESOLUTION ->
// acceptTutoringRequest -> askAboutTopic. Scope is resolved explicitly
// here, BEFORE accounting, even though askAboutTopic's own first step
// re-resolves it again internally -- this route does not trust its own
// pre-check as a substitute for that internal one (the same "never trust
// a prior check, always re-verify" discipline chunkAuthorization.ts
// already applies to chunks, now applied here to the request's right to
// be accounted for at all). The cost is one extra, read-only CMS lookup
// per request; the alternative -- letting an unauthorized topic access
// attempt consume a daily question count or budget reservation before
// askAboutTopic's own check rejects it -- is not acceptable under this
// task's "unauthorized requests never reach accounting or inference"
// requirement. pipeline.ts/scope.ts themselves are unmodified by this
// phase.
//
// The HMAC key table is loaded once at module load (boot-time, same
// convention as every other env-derived singleton in this app), not
// per-request. If `TUTORING_IDEMPOTENCY_HMAC_SECRET` is unconfigured,
// `loadHmacKeyVersions` throws at that point -- deferred to first use
// below (see `getHmacKeys()`) so a deployment that never calls this
// route still boots, exactly as `packages/config/src/env.ts`'s own
// comment on that variable discloses; a request that DOES reach this
// route in such a deployment fails closed with 500 'UNKNOWN_ERROR',
// never by silently skipping accounting.
//
// Reconciliation in this phase uses the request's own estimated cost as
// a stand-in "actual" cost -- this route still only ever calls the
// deterministic fake generator (no real provider, per Privacy Option B
// and this task's own exclusions), so there is no real cost to report.
// This is a disclosed placeholder, not a fabricated non-trivial number;
// real reconciliation requires a real provider's real usage metadata,
// which remains unauthorized.
// -----------------------------------------------------------------------

let hmacKeys: HmacKeyVersions | null = null;
function getHmacKeys(): HmacKeyVersions {
  if (hmacKeys) return hmacKeys;
  const env = loadEnv();
  if (!env.TUTORING_IDEMPOTENCY_HMAC_SECRET) {
    throw new IdempotencyKeyConfigError(
      'TUTORING_IDEMPOTENCY_HMAC_SECRET is not configured; refusing to accept a tutoring request rather than silently skipping idempotency protection',
    );
  }
  hmacKeys = loadHmacKeyVersions({
    secret: env.TUTORING_IDEMPOTENCY_HMAC_SECRET,
    version: env.TUTORING_IDEMPOTENCY_HMAC_KEY_VERSION,
    ...(env.TUTORING_IDEMPOTENCY_HMAC_SECRET_PREVIOUS !== undefined
      ? { previousSecret: env.TUTORING_IDEMPOTENCY_HMAC_SECRET_PREVIOUS }
      : {}),
    ...(env.TUTORING_IDEMPOTENCY_HMAC_KEY_VERSION_PREVIOUS !== undefined
      ? { previousVersion: env.TUTORING_IDEMPOTENCY_HMAC_KEY_VERSION_PREVIOUS }
      : {}),
  });
  return hmacKeys;
}

/** Test seam, mirroring every other lazy-singleton test seam in this app (e.g. apps/web/src/server/db.ts's `__setPoolForTests`). */
export function __resetHmacKeysForTests(): void {
  hmacKeys = null;
}

// POST /api/learn/[productId]/[topicId]/ask
// -----------------------------------------------------------------------
// CMS-PO-018 Stage 2 (Gate 1) — the single new route this authorization
// permits. Internal-only: not linked from any learner-facing navigation
// (Stage 2 does not authorize a UI). Every CMS-PO-018 §12a condition
// this package implements is enforced by `askAboutTopic` itself
// (@acos/core-tutoring); this route's only job is to extract the three
// things that legitimately come from the request — the signed-in
// session, and productId/topicId from the URL path — and pass them in.
// It never reads a document or chunk id from the request: the server-
// side allow-list inside `resolveTopicDocumentScope` is the only
// authority over what evidence a question may draw on.
//
// WIRING, NOT A NEW DECISION: reuses the exact `requireUser` + session +
// Content-Type/Origin pattern already established by the sibling
// .../progress/{view,complete}/route.ts routes — see those files' own
// comments for the full rationale, not repeated here. Rejections are
// collapsed into the same uniform shapes that pattern already uses, so
// a caller cannot distinguish "topic doesn't exist" from "you aren't
// entitled to it" from "rate limited for an unrelated reason" beyond
// what the status code itself conveys.
//
// NO LIVE INFERENCE: the classifier/generator/verifier wired below are
// @acos/core-tutoring's deterministic fake implementations, exactly as
// CMS-PO-017's Privacy Option B (Restricted External Processing)
// requires for this stage — no provider, no credential, no external
// network call exists anywhere in this module or the package it calls.
//
// Task 6E Phase 6E-2 (CMS-PO-018-STAGE3-TASK6E-AUTH-001): retrieval
// itself is NO LONGER the permanently-empty, hard-coded in-memory
// `LexicalDocumentRetriever`/`CORPUS` wiring Stage 2 shipped with. This
// route now constructs a real `PostgresDocumentRetriever`
// (@acos/core-tutoring, Task 6E Phase 6E-1) PER REQUEST inside the
// handler below, not as a module-level singleton — it needs `pool` and
// `{ subscriptionPeriods, contentItems }`, both already obtained
// per-request from `commerceRepositories()`, the same dependency this
// route already threads through every other step. `PostgresDocumentRetriever`
// is a pure translation layer over Task 6C-B's own `retrieveRelevantChunks()`
// (independently reviewed, live CMS-version/ancestor-lifecycle
// enforcement) — this route performs no retrieval logic, SQL, or
// lifecycle check of its own; see that class's own header for why.
//
// `INERT_CORPUS_PLACEHOLDER` below is NOT a repeat of the old disclosed
// Stage 2 limitation. The old `CORPUS` was empty AND ACTIVELY READ by
// `LexicalDocumentRetriever`, which is why every request used to
// REFUSE. `PostgresDocumentRetriever.retrieve()` never reads its
// `corpus` parameter at all (confirmed by a dedicated Proxy-based test
// in `postgresDocumentRetriever.test.ts`) — this placeholder exists
// only because `TutoringPipelineDeps.corpus` is still a required field
// of the type (Phase 6E-1 deliberately left `LexicalDocumentRetriever`
// and its own callers working unchanged), not because retrieval still
// depends on it here.
//
// PLACEHOLDER, DISCLOSED: `ASK_TOPIC_USER_POLICY`'s numbers and
// `USAGE_LEDGER`'s `maxQuestionsTotal` are conservative stand-ins
// pending CMS-PO-017 §13 items 3 (question cap) and 4 (budget) — not a
// considered production limit, matching @acos/core-tutoring's own
// usageLedger.ts disclosure.
// -----------------------------------------------------------------------

const ASK_TOPIC_USER_POLICY: RateLimitPolicy = {
  name: 'ask-topic:user',
  limit: 20,
  windowMs: 10 * 60_000,
};

/** See the module header above — never read by `PostgresDocumentRetriever`, kept only to satisfy `TutoringPipelineDeps.corpus`'s existing required field. */
const INERT_CORPUS_PLACEHOLDER = new Map<string, readonly DocumentChunk[]>();

// Task 6E Phase 6E-2 test seam, mirroring this file's own
// `__resetHmacKeysForTests` and the established `__setPoolForTests`/
// `__setRateLimiterForTests` convention elsewhere in this app. Route-level
// tests inject a test-double `RetrieveRelevantChunksFn` here rather than
// exercising the real Postgres-backed SQL (`ts_rank_cd`,
// `websearch_to_tsquery`, `unnest(...)`) against this file's own
// hand-rolled in-memory `fakeTutoringPool` — that pool recognizes only the
// specific accounting-table SQL patterns it already needs for
// `acceptanceTransaction.ts`'s own queries, not real-Postgres full-text
// search syntax, and was never meant to simulate one. SQL-level
// correctness of `retrieveRelevantChunks()` itself is independently
// reviewed under Task 6C-B and is Phase 6E-3's real-Postgres integration
// suite's job, not re-proven at this route-test layer; `undefined` (the
// default) restores the real, production `retrieveRelevantChunks` function.
let retrieveRelevantChunksFnOverride: RetrieveRelevantChunksFn | undefined;
export function __setRetrieveRelevantChunksFnForTests(fn: RetrieveRelevantChunksFn | null): void {
  retrieveRelevantChunksFnOverride = fn ?? undefined;
}

const PIPELINE_DEPS: Omit<TutoringPipelineDeps, 'content' | 'retriever'> = {
  sufficiencyClassifier: new DeterministicFakeSufficiencyClassifier(),
  generator: new DeterministicFakeAnswerGenerator(),
  verifier: new DeterministicFakeAnswerVerifier(),
  ledger: new InMemoryUsageLedger({ maxQuestionsTotal: 500 }),
  corpus: INERT_CORPUS_PLACEHOLDER,
};

const MAX_QUESTION_LENGTH = 2000;

// No real provider is authorized in this stage (Privacy Option B) — this
// is a disclosed placeholder reservation amount, not a fabricated
// production cost estimate, pending CMS-PO-017 §13 item 1 (provider
// selection) and Gate A's own open cost-estimation item.
const ESTIMATED_COST_PAISE_PLACEHOLDER = 1;

export async function POST(
  request: NextRequest,
  { params }: { params: { productId: string; topicId: string } },
) {
  const { identity, subscriptionPeriods, contentItems, pool } = commerceRepositories();
  try {
    const userId = await requireUser(identity, readSessionToken(request));

    const contentType = request.headers.get('content-type');
    if (!contentType || (contentType.split(';')[0] ?? '').trim().toLowerCase() !== 'application/json') {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }
    const origin = request.headers.get('origin');
    if (origin !== null && origin !== new URL(loadEnv().APP_BASE_URL).origin) {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }

    const rateLimit = await checkLimits([{ identifier: userId, policy: ASK_TOPIC_USER_POLICY }]);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a moment and try again.', code: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } },
      );
    }

    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    const rawQuestion =
      typeof body === 'object' && body !== null ? (body as Record<string, unknown>).question : undefined;
    const question =
      typeof rawQuestion === 'string' && rawQuestion.length > 0 && rawQuestion.length <= MAX_QUESTION_LENGTH
        ? rawQuestion
        : null;
    if (question === null) {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }

    // Scope resolution BEFORE accounting — see the module header comment
    // for why this is a deliberate, disclosed pre-check rather than
    // trusting askAboutTopic's own internal re-resolution to come first.
    await resolveTopicDocumentScope({ subscriptionPeriods, contentItems }, userId, params.productId, params.topicId);

    const idempotencyKey = request.headers.get('Idempotency-Key');
    if (!idempotencyKey) {
      // A missing key is a 404, not a server-generated substitute: Gate A
      // Decision B's whole design assumes a CLIENT-supplied key the
      // client itself can resend after a network failure — inventing one
      // server-side would mean a dropped response can never be safely
      // retried, defeating idempotency's entire purpose. Collapsed into
      // the same uniform 404 this route already uses for every other
      // pre-accounting rejection.
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }

    const acceptance = await acceptTutoringRequest(pool, getHmacKeys(), {
      userId,
      rawIdempotencyKey: idempotencyKey,
      productId: params.productId,
      topicId: params.topicId,
      questionText: question,
      estimatedCostPaise: ESTIMATED_COST_PAISE_PLACEHOLDER,
      now: new Date(),
    });

    switch (acceptance.kind) {
      case 'DAILY_LIMIT_REACHED':
      case 'BUDGET_EXHAUSTED':
        return NextResponse.json(
          { error: 'This AI tutoring feature has reached its usage limit. Please try again later.', code: 'USAGE_LIMIT_EXCEEDED' },
          { status: 429 },
        );
      case 'PAYLOAD_CONFLICT':
        // Same idempotency key, different request — never silently
        // accepted or overwritten. Collapsed into the route's existing
        // uniform 404 rather than a distinguishable 409: this route does
        // not otherwise leak which specific internal check failed.
        return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
      case 'IN_FLIGHT':
        return NextResponse.json(
          { error: 'This request is still processing. Please try again shortly.', code: 'IN_FLIGHT' },
          { status: 409 },
        );
      case 'REPLAY_ANSWER':
        return NextResponse.json(
          { disposition: acceptance.content.disposition, answer: acceptance.content.answer, citations: acceptance.content.citations },
          { status: 200 },
        );
      case 'REPLAY_REFUSED':
        return NextResponse.json({ disposition: 'REFUSE', reason: acceptance.reason }, { status: 200 });
      case 'REPLAY_CONTENT_EXPIRED':
        return NextResponse.json({ disposition: 'REFUSE', reason: ANSWER_NO_LONGER_AVAILABLE_MESSAGE }, { status: 200 });
      case 'REPLAY_FAILED':
        // The original accepted request failed before completion; a
        // replay never silently retries inference on the caller's
        // behalf (that would be a fresh, newly-counted request, not a
        // replay) — collapsed into the same uniform 404.
        return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
      case 'ACCEPTED':
        break;
      default: {
        const exhaustive: never = acceptance;
        return exhaustive;
      }
    }

    await markTutoringRequestProcessing(pool, acceptance.requestId);

    // Task 6E Phase 6E-2: constructed per-request, not a module-level
    // singleton, since `PostgresDocumentRetriever` needs this request's
    // own `pool`/`{ subscriptionPeriods, contentItems }` — see the module
    // header comment above. `retrieveRelevantChunksFnOverride` is
    // `undefined` in production, which falls through to
    // `PostgresDocumentRetriever`'s own default (the real
    // `retrieveRelevantChunks`); tests set it via
    // `__setRetrieveRelevantChunksFnForTests`.
    const retriever = new PostgresDocumentRetriever(
      { subscriptionPeriods, contentItems },
      pool,
      retrieveRelevantChunksFnOverride,
    );

    let result;
    try {
      result = await askAboutTopic(
        { ...PIPELINE_DEPS, content: { subscriptionPeriods, contentItems }, retriever },
        userId,
        params.productId,
        params.topicId,
        question,
      );
    } catch (pipelineError) {
      // The request was already ACCEPTED (counted, reserved) — a
      // downstream pipeline failure marks it FAILED rather than leaving
      // it stuck PROCESSING forever; the reservation is deliberately
      // never released (ED-4: an uncertain reservation cannot be
      // silently released).
      await markTutoringRequestFailed(pool, acceptance.requestId);
      throw pipelineError;
    }

    // No real provider exists in this stage (Privacy Option B, this
    // task's own exclusions) — reconciling against the same estimate
    // rather than inventing a different "actual" number. `result`'s own
    // disposition (ANSWER/PARTIAL_ANSWER/REFUSE) determines whether this
    // persists as COMPLETED or REFUSED — see reconcileTutoringRequest's
    // own doc comment for why those must stay distinct.
    await reconcileTutoringRequest(pool, {
      requestId: acceptance.requestId,
      actualCostPaise: ESTIMATED_COST_PAISE_PLACEHOLDER,
      outcome:
        result.disposition === 'REFUSE'
          ? { disposition: 'REFUSE', reason: result.reason }
          : { disposition: result.disposition, answer: result.answer, citations: result.citations },
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return NextResponse.redirect(new URL('/access/login', loadEnv().APP_BASE_URL));
    }
    // ScopeResolutionError's `reason` is intentionally never forwarded to
    // the client — a topic that doesn't exist, one the caller isn't
    // entitled to, and one with no authorized documents all collapse
    // into the same uniform rejection, matching every other CMS customer
    // read path's no-existence-leak convention.
    if (err instanceof ScopeResolutionError) {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }
    if (err instanceof UsageLimitExceededError) {
      return NextResponse.json(
        { error: 'This AI tutoring feature has reached its usage limit. Please try again later.', code: 'USAGE_LIMIT_EXCEEDED' },
        { status: 429 },
      );
    }
    if (err instanceof IdempotencyKeyConfigError) {
      // Fail closed: never silently skip accounting because the HMAC
      // secret is unconfigured in this environment.
      console.error('Tutoring idempotency key configuration error:', err);
      return NextResponse.json({ error: 'Internal error', code: 'UNKNOWN_ERROR' }, { status: 500 });
    }
    console.error('Unhandled error in POST /api/learn/[productId]/[topicId]/ask:', err);
    return NextResponse.json({ error: 'Internal error', code: 'UNKNOWN_ERROR' }, { status: 500 });
  }
}

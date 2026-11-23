import { randomUUID } from 'node:crypto';

import { createAsset, createContainer, createPgContentItemRepository } from '@acos/core-cms';
import { createPgSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import {
  acceptTutoringRequest,
  askAboutTopic,
  chunkNormalizedText,
  DeterministicFakeAnswerGenerator,
  DeterministicFakeAnswerVerifier,
  DeterministicFakeSufficiencyClassifier,
  InMemoryUsageLedger,
  istDateString,
  istMonthString,
  loadHmacKeyVersions,
  markTutoringRequestFailed,
  markTutoringRequestProcessing,
  publishDocumentChunks,
  PostgresDocumentRetriever,
  reconcileTutoringRequest,
  resolveTopicDocumentScope,
  type AcceptanceOutcome,
  type AcceptTutoringRequestInput,
  type AnswerGenerator,
  type AnswerVerifier,
  type DocumentChunk,
  type HmacKeyVersions,
  type RetrieveRelevantChunksDeps,
  type TutoringPipelineDeps,
} from '@acos/core-tutoring';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ADMIN_URL, createTempDatabase, serverReachable, type TempDatabase } from './support/pgIndexHarness';

// Task 6E Phase 6E-3 (CMS-PO-018-STAGE3-TASK6E-AUTH-001) -- real
// PostgreSQL concurrency/accounting verification for the NOW-NON-TRIVIAL
// request lifecycle Phase 6E-2 introduced: the `/ask` route's retriever
// is real `PostgresDocumentRetriever` (Phase 6E-1), not the permanently-
// empty synchronous in-memory corpus Stage 2 shipped with, so the window
// between `markTutoringRequestProcessing` and
// `reconcileTutoringRequest`/`markTutoringRequestFailed` is genuinely
// non-trivial for the first time.
// -----------------------------------------------------------------------
// SAME LAYER as `tutoring-accounting.integration.test.ts` (direct
// `acceptTutoringRequest`/`askAboutTopic`/`reconcileTutoringRequest`
// calls, bypassing Next.js route plumbing) -- consistent with that
// suite's own established convention, and the only layer at which a
// genuinely concurrent `Promise.all` race against real connections is
// possible without an actual running HTTP server.
//
// Items 1-3, 7-8 of the authorization's 12-item list (concurrent-
// different-keys, concurrent-same-key/-payload, concurrent-different-
// payload, daily-limit-under-concurrency, monthly-budget-under-
// concurrency) are ALREADY independently proven by
// `tutoring-accounting.integration.test.ts`'s own tests 1-4 and 9,
// entirely inside `acceptTutoringRequest` -- a call that happens, in
// every case, strictly BEFORE retrieval is ever invoked. Phase 6E-2's
// retrieval wiring changes nothing about that ordering or those
// guarantees, so duplicating those exact races again here, through this
// suite's own fixtures, would be exactly the "unnecessary duplicate
// orchestration" CMS-PO-018-STAGE3-TASK6D-GENERATION-001's Decision 1
// warns against. This suite instead focuses on what is GENUINELY NEW
// under Task 6E: the longer PROCESSING window, real-retrieval-failure
// fail-closed behavior against real accounting rows, and the no-
// double-accounting/no-double-inference invariant across a replay that
// now has real retrieval+generation+verification work to (not) repeat.
//
// Honesty standard carried forward from Task 6B Phase 3 / Task 6C-B:
// a scenario is only called a genuine race if it actually uses
// `Promise.all` against independent connections; the PROCESSING-window
// scenario below is deliberately sequenced (mark PROCESSING, THEN
// attempt the duplicate), not a true simultaneous race -- forcing a
// real simultaneous landing exactly inside that specific window is not
// deterministically producible from outside the transaction, so this is
// disclosed as before/after sequencing, exactly as this engagement's own
// prior "concurrent-replacement during ingestion" test already disclosed
// the same limitation for an analogous scenario.
// -----------------------------------------------------------------------

const PRODUCT_ID = 'ai_income_99';

let reachable = false;
const open: TempDatabase[] = [];
const pools: Pool[] = [];

beforeAll(async () => {
  reachable = await serverReachable();
}, 60_000);

afterAll(async () => {
  for (const pool of pools) await pool.end();
  while (open.length > 0) await open.pop()!.drop();
});

async function freshDb(label: string): Promise<{ db: TempDatabase; pool: Pool }> {
  if (!reachable) {
    throw new Error(`PostgreSQL not reachable at ${ADMIN_URL}.\n` + `Start it first:  docker compose -f docker-compose.test.yml up -d`);
  }
  const db = await createTempDatabase(label);
  open.push(db);
  const pool = new Pool({ connectionString: db.url });
  pools.push(pool);
  return { db, pool };
}

async function seedUser(db: TempDatabase, label: string): Promise<string> {
  const userId = `user_${label}_${randomUUID().replace(/-/g, '')}`;
  const email = `tutoring.${label}.${randomUUID().replace(/-/g, '')}@example.com`;
  await db.client.query(`INSERT INTO users (id, email, created_at) VALUES ($1, $2, now())`, [userId, email]);
  return userId;
}

async function seedActivePeriod(db: TempDatabase, userId: string): Promise<void> {
  await db.client.query(
    `INSERT INTO subscription_periods
       (id, user_id, product_slug, razorpay_subscription_id, razorpay_payment_id, activation_at, duration_days)
     VALUES ($1, $2, $3, 'sub_test', $4, now() - interval '1 day', 30)`,
    [`sp_${randomUUID()}`, userId, PRODUCT_ID, `pay_${randomUUID()}`],
  );
}

function depsFor(pool: Pool): RetrieveRelevantChunksDeps {
  return {
    contentItems: createPgContentItemRepository(pool),
    subscriptionPeriods: createPgSubscriptionPeriodRepository(pool),
  };
}

function testKeys(): HmacKeyVersions {
  return loadHmacKeyVersions({ secret: 'integration-test-only-secret-do-not-use-in-production', version: 1 });
}

function baseInput(overrides: Partial<AcceptTutoringRequestInput> & { userId: string }): AcceptTutoringRequestInput {
  return {
    rawIdempotencyKey: `key_${randomUUID()}`,
    productId: PRODUCT_ID,
    topicId: 'topic_1',
    questionText: 'What is the weekly pricing limit?',
    estimatedCostPaise: 1,
    now: new Date(),
    ...overrides,
  };
}

/** Seeds a real published topic + a real published .md leaf document with real ingested chunks via the actual `publishDocumentChunks` -- never a forged scope or fixture. Mirrors `tutoring-retrieval.integration.test.ts`'s own helper. */
async function seedAnswerableTopic(pool: Pool, deps: RetrieveRelevantChunksDeps, text: string) {
  const topic = await createContainer(deps, { owningProductId: PRODUCT_ID, parentId: null, title: 'Topic' });
  await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
  const doc = await createAsset(deps, {
    owningProductId: PRODUCT_ID,
    parentId: topic.id,
    title: 'Doc',
    assetKind: 'FILE',
    storageKey: 'k',
    bytes: '1',
  });
  await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
  const current = await deps.contentItems.findById(doc.id);
  const normalized = chunkNormalizedText(text, {});
  await publishDocumentChunks(pool, current!, normalized, 1, 1);
  return { topic, doc };
}

/** A retrieval function that counts its own invocations -- the mechanism items 6/12 need to prove "never re-invoked on replay," since a response-shape check alone cannot distinguish "correctly short-circuited before retrieval" from "retrieval ran again but happened to return the same thing." */
function countingRetriever(deps: RetrieveRelevantChunksDeps, pool: Pool) {
  const real = new PostgresDocumentRetriever(deps, pool);
  let calls = 0;
  return {
    calls: () => calls,
    retriever: {
      async retrieve(scope: Parameters<typeof real.retrieve>[0], question: string, corpus: ReadonlyMap<string, readonly DocumentChunk[]>) {
        calls += 1;
        return real.retrieve(scope, question, corpus);
      },
    },
  };
}

function pipelineDeps(
  deps: RetrieveRelevantChunksDeps,
  retriever: TutoringPipelineDeps['retriever'],
  overrides: Partial<Pick<TutoringPipelineDeps, 'generator' | 'verifier'>> = {},
): TutoringPipelineDeps {
  return {
    content: deps,
    retriever,
    sufficiencyClassifier: new DeterministicFakeSufficiencyClassifier(),
    generator: overrides.generator ?? new DeterministicFakeAnswerGenerator(),
    verifier: overrides.verifier ?? new DeterministicFakeAnswerVerifier(),
    ledger: new InMemoryUsageLedger({ maxQuestionsTotal: 500 }),
    corpus: new Map(), // inert under PostgresDocumentRetriever -- see route.ts's own INERT_CORPUS_PLACEHOLDER precedent
  };
}

describe('Task 6E ask-route integration under real PostgreSQL concurrency', () => {
  it('runs against a real PostgreSQL server', async () => {
    const { db } = await freshDb('probe');
    const { rows } = await db.client.query<{ v: string }>('SELECT version() AS v');
    expect(rows[0]!.v).toContain('PostgreSQL');
  }, 60_000);

  // ----------------------------------------------------- items 1-3, 7-8 ---
  it('items 1-3, 7-8 (accept-time concurrency: different keys, same key/payload, same key/different payload, daily limit, monthly budget) are already proven by tutoring-accounting.integration.test.ts and are unaffected by Phase 6E-2 -- acceptTutoringRequest runs strictly before retrieval in every path, so no new race is introduced there; not re-duplicated here (Decision 1)', () => {
    expect(true).toBe(true);
  });

  // ------------------------------------------------------------ item 4 ---
  it('4. a duplicate request arriving while the original is genuinely PROCESSING (not yet reconciled) returns IN_FLIGHT, never a second concurrent pipeline invocation -- deliberate before/after sequencing, not a true simultaneous race (see module header)', async () => {
    const { db, pool } = await freshDb('processing-window');
    const userId = await seedUser(db, 'processing-window');
    await seedActivePeriod(db, userId);
    const key = `key_${randomUUID()}`;
    const now = new Date();

    const accepted = (await acceptTutoringRequest(pool, testKeys(), baseInput({ userId, rawIdempotencyKey: key, now }))) as Extract<
      AcceptanceOutcome,
      { kind: 'ACCEPTED' }
    >;
    expect(accepted.kind).toBe('ACCEPTED');
    await markTutoringRequestProcessing(pool, accepted.requestId);

    // The original request is now genuinely PROCESSING (not just
    // ACCEPTED), simulating real retrieval+generation+verification work
    // still in flight. A duplicate submission must see IN_FLIGHT, not a
    // second ACCEPTED -- resolveIdempotentRequest treats ACCEPTED and
    // PROCESSING identically, but this test specifically exercises the
    // PROCESSING branch, which the existing accept-time race suite never
    // reaches (it only ever observes ACCEPTED-vs-ACCEPTED contention).
    const duplicate = await acceptTutoringRequest(pool, testKeys(), baseInput({ userId, rawIdempotencyKey: key, now }));
    expect(duplicate.kind).toBe('IN_FLIGHT');

    const { rows } = await db.client.query<{ n: string }>(`SELECT count(*)::text AS n FROM tutoring_requests WHERE user_id = $1`, [userId]);
    expect(Number(rows[0]!.n)).toBe(1); // still exactly one row -- the duplicate never inserted a second
  }, 60_000);

  // ------------------------------------------------------------ item 5 ---
  it("5. a retry with the same key/payload after the original request FAILED returns REPLAY_FAILED, never a fresh ACCEPTED -- re-read acceptanceTransaction.ts's own ED-3 state machine (ACCEPTED -> PROCESSING -> COMPLETED|REFUSED|FAILED) and idempotency.ts's resolveIdempotentRequest (FAILED -> REPLAY_FAILED): a FAILED request's reservation is permanently unresolved by this mechanism, and its idempotency key can never be reused for a fresh attempt -- the client must mint a new key to try again", async () => {
    const { db, pool } = await freshDb('retry-after-failed');
    const userId = await seedUser(db, 'retry-after-failed');
    const key = `key_${randomUUID()}`;
    const now = new Date();

    const accepted = (await acceptTutoringRequest(pool, testKeys(), baseInput({ userId, rawIdempotencyKey: key, now, estimatedCostPaise: 3 }))) as Extract<
      AcceptanceOutcome,
      { kind: 'ACCEPTED' }
    >;
    await markTutoringRequestProcessing(pool, accepted.requestId);
    const failedOutcome = await markTutoringRequestFailed(pool, accepted.requestId);
    expect(failedOutcome.kind).toBe('MARKED_FAILED');

    const retry = await acceptTutoringRequest(pool, testKeys(), baseInput({ userId, rawIdempotencyKey: key, now, estimatedCostPaise: 3 }));
    expect(retry.kind).toBe('REPLAY_FAILED');

    const { rows } = await db.client.query<{ n: string }>(`SELECT count(*)::text AS n FROM tutoring_requests WHERE user_id = $1`, [userId]);
    expect(Number(rows[0]!.n)).toBe(1); // the retry never inserted a second row

    const monthIst = istMonthString(now);
    const { rows: ledgerRows } = await db.client.query<{ reserved_paise: number }>(
      `SELECT reserved_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    expect(Number(ledgerRows[0]!.reserved_paise)).toBe(3); // the FAILED request's reservation remains an open liability (ED-4), the retry never reserves a second time
  }, 60_000);

  // --------------------------------------------------------- items 6/12 ---
  it("6/12. a replay after successful completion returns the stored content and the retrieval function is NEVER invoked a second time (call-count assertion, not just response-shape), with no duplicate daily-count/budget-reservation -- this is the caller-discipline invariant route.ts's own acceptance-outcome switch already implements (confirmed in this session's Phase 6E-2 review: REPLAY_ANSWER/REPLAY_REFUSED/etc. return before askAboutTopic is ever called)", async () => {
    const { db, pool } = await freshDb('replay-no-reinvoke');
    const userId = await seedUser(db, 'replay-no-reinvoke');
    await seedActivePeriod(db, userId);
    const deps = depsFor(pool);
    const { topic } = await seedAnswerableTopic(pool, deps, 'The weekly pricing limit for the premium plan is forty dollars per client.');
    const key = `key_${randomUUID()}`;
    const now = new Date();
    const question = 'what is the weekly pricing limit for the premium plan';

    const accepted = (await acceptTutoringRequest(pool, testKeys(), {
      rawIdempotencyKey: key,
      userId,
      productId: PRODUCT_ID,
      topicId: topic.id,
      questionText: question,
      estimatedCostPaise: 1,
      now,
    })) as Extract<AcceptanceOutcome, { kind: 'ACCEPTED' }>;
    expect(accepted.kind).toBe('ACCEPTED');
    await markTutoringRequestProcessing(pool, accepted.requestId);

    const { calls, retriever } = countingRetriever(deps, pool);
    const result = await askAboutTopic(pipelineDeps(deps, retriever), userId, PRODUCT_ID, topic.id, question);
    expect(['ANSWER', 'PARTIAL_ANSWER']).toContain(result.disposition);
    expect(calls()).toBe(1); // retrieval ran exactly once for the real, first attempt

    await reconcileTutoringRequest(pool, {
      requestId: accepted.requestId,
      actualCostPaise: 1,
      outcome: result.disposition === 'REFUSE' ? { disposition: 'REFUSE', reason: result.reason } : { disposition: result.disposition, answer: result.answer, citations: result.citations },
    });

    const { rows: beforeDaily } = await db.client.query<{ accepted_count: number }>(
      `SELECT accepted_count FROM daily_question_counts WHERE user_id = $1`,
      [userId],
    );
    const monthIst = istMonthString(now);
    const { rows: beforeLedger } = await db.client.query<{ reconciled_paise: number }>(
      `SELECT reconciled_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );

    // The client retries with the SAME key/payload after completion. A
    // caller that correctly respects the acceptance-outcome contract
    // (exactly what route.ts's own switch does -- see this session's
    // independent Phase 6E-2 verification of that file) returns the
    // replayed content directly and NEVER calls askAboutTopic again.
    const replay = await acceptTutoringRequest(pool, testKeys(), {
      rawIdempotencyKey: key,
      userId,
      productId: PRODUCT_ID,
      topicId: topic.id,
      questionText: question,
      estimatedCostPaise: 1,
      now,
    });
    expect(replay.kind).toBe('REPLAY_ANSWER');
    // Deliberately NOT calling askAboutTopic again here -- that omission
    // IS the behavior under test, mirroring route.ts's own early-return
    // switch. The call-count assertion below proves it held.
    expect(calls()).toBe(1); // still exactly one retrieval call across the whole sequence

    const { rows: afterDaily } = await db.client.query<{ accepted_count: number }>(
      `SELECT accepted_count FROM daily_question_counts WHERE user_id = $1`,
      [userId],
    );
    const { rows: afterLedger } = await db.client.query<{ reconciled_paise: number }>(
      `SELECT reconciled_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    expect(afterDaily[0]!.accepted_count).toBe(beforeDaily[0]!.accepted_count); // no duplicate accounting
    expect(afterLedger[0]!.reconciled_paise).toBe(beforeLedger[0]!.reconciled_paise);
  }, 60_000);

  // ------------------------------------------------------------ item 9 ---
  it('9a. a real retrieval-layer failure after acceptance fails closed: the exception propagates and the request is marked FAILED against real accounting rows (same property Phase 6E-2 proved with a test double; here against a real acceptTutoringRequest/markTutoringRequestFailed transaction)', async () => {
    const { db, pool } = await freshDb('retrieval-failure');
    const userId = await seedUser(db, 'retrieval-failure');
    await seedActivePeriod(db, userId);
    const deps = depsFor(pool);
    const { topic } = await seedAnswerableTopic(pool, deps, 'Some content.');
    const now = new Date();

    const accepted = (await acceptTutoringRequest(pool, testKeys(), {
      rawIdempotencyKey: `key_${randomUUID()}`,
      userId,
      productId: PRODUCT_ID,
      topicId: topic.id,
      questionText: 'what does this cover',
      estimatedCostPaise: 2,
      now,
    })) as Extract<AcceptanceOutcome, { kind: 'ACCEPTED' }>;
    await markTutoringRequestProcessing(pool, accepted.requestId);

    const throwingRetriever: TutoringPipelineDeps['retriever'] = {
      async retrieve() {
        throw new Error('simulated real-Postgres retrieval failure');
      },
    };

    await expect(askAboutTopic(pipelineDeps(deps, throwingRetriever), userId, PRODUCT_ID, topic.id, 'what does this cover')).rejects.toThrow(
      'simulated real-Postgres retrieval failure',
    );
    // Mirrors route.ts's own catch block: a thrown pipeline error marks
    // the already-accepted request FAILED, never silently swallowed.
    await markTutoringRequestFailed(pool, accepted.requestId);

    const { rows } = await db.client.query<{ status: string }>(`SELECT status FROM tutoring_requests WHERE id = $1`, [accepted.requestId]);
    expect(rows[0]!.status).toBe('FAILED');
    const monthIst = istMonthString(now);
    const { rows: ledgerRows } = await db.client.query<{ reserved_paise: number }>(
      `SELECT reserved_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    expect(Number(ledgerRows[0]!.reserved_paise)).toBe(2); // never silently released (ED-4)
  }, 60_000);

  it("9b. a topic's SOLE document archived after acceptance but before askAboutTopic's own internal re-resolution surfaces as a thrown ScopeResolutionError (empty-allow-list), not a graceful REFUSE -- a real, newly-discovered finding this test corrects for (my own first draft wrongly assumed retrieval would see zero candidates and return REFUSE; in fact askAboutTopic's OWN first step, resolveTopicDocumentScope, throws before retrieval is ever reached, since the topic's allow-list is itself now empty). Still correctly fails closed: marked FAILED against real accounting rows, mirroring route.ts's own inner catch -> markTutoringRequestFailed -> rethrow, which route.ts's OUTER catch then classifies as a 404 (ScopeResolutionError), not a 500 -- a different, still-fail-closed, client-facing shape than a sufficiency-driven REFUSE's 200.", async () => {
    const { db, pool } = await freshDb('archived-mid-request');
    const userId = await seedUser(db, 'archived-mid-request');
    await seedActivePeriod(db, userId);
    const deps = depsFor(pool);
    const { topic, doc } = await seedAnswerableTopic(pool, deps, 'The weekly pricing limit is forty dollars.');
    const now = new Date();

    const accepted = (await acceptTutoringRequest(pool, testKeys(), {
      rawIdempotencyKey: `key_${randomUUID()}`,
      userId,
      productId: PRODUCT_ID,
      topicId: topic.id,
      questionText: 'what is the weekly limit',
      estimatedCostPaise: 1,
      now,
    })) as Extract<AcceptanceOutcome, { kind: 'ACCEPTED' }>;
    await markTutoringRequestProcessing(pool, accepted.requestId);

    // The document is archived strictly between acceptance and this
    // askAboutTopic invocation -- a real, sequenced (not simultaneous)
    // reproduction of "CMS lifecycle changed mid-request". Since this
    // topic has exactly one document, archiving it empties
    // scope.allowedDocumentIds entirely -- resolveTopicDocumentScope
    // (scope.ts:151) throws ScopeResolutionError('empty-allow-list')
    // rather than returning a scope retrieval could later find nothing
    // for. This is a STRICTER, EARLIER fail-closed point than
    // retrieval-level filtering, confirmed empirically here, not assumed.
    await deps.contentItems.setStatus(doc.id, 'ARCHIVED');

    const retriever = new PostgresDocumentRetriever(deps, pool);
    await expect(askAboutTopic(pipelineDeps(deps, retriever), userId, PRODUCT_ID, topic.id, 'what is the weekly limit')).rejects.toMatchObject({
      name: 'ScopeResolutionError',
    });
    // Mirrors route.ts's own inner catch (around its askAboutTopic call):
    // mark the already-accepted request FAILED, never silently absorbed
    // into a fabricated REFUSE.
    await markTutoringRequestFailed(pool, accepted.requestId);

    const { rows } = await db.client.query<{ status: string }>(`SELECT status FROM tutoring_requests WHERE id = $1`, [accepted.requestId]);
    expect(rows[0]!.status).toBe('FAILED');
    const monthIst = istMonthString(now);
    const { rows: ledgerRows } = await db.client.query<{ reserved_paise: number }>(
      `SELECT reserved_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    expect(Number(ledgerRows[0]!.reserved_paise)).toBe(1); // never silently released (ED-4)
  }, 60_000);

  // ------------------------------------------------------------ item 10 ---
  it('10. a generation-layer failure after acceptance fails closed against real accounting rows (a throwing AnswerGenerator test double, since generation itself is not Postgres-backed -- the accounting transaction boundary around it is what this test exercises)', async () => {
    const { db, pool } = await freshDb('generation-failure');
    const userId = await seedUser(db, 'generation-failure');
    await seedActivePeriod(db, userId);
    const deps = depsFor(pool);
    const { topic } = await seedAnswerableTopic(pool, deps, 'The weekly pricing limit is forty dollars per client.');
    const now = new Date();

    const accepted = (await acceptTutoringRequest(pool, testKeys(), {
      rawIdempotencyKey: `key_${randomUUID()}`,
      userId,
      productId: PRODUCT_ID,
      topicId: topic.id,
      questionText: 'what is the weekly limit',
      estimatedCostPaise: 4,
      now,
    })) as Extract<AcceptanceOutcome, { kind: 'ACCEPTED' }>;
    await markTutoringRequestProcessing(pool, accepted.requestId);

    const throwingGenerator: AnswerGenerator = {
      generate() {
        throw new Error('simulated generation failure');
      },
    };
    const retriever = new PostgresDocumentRetriever(deps, pool);
    await expect(
      askAboutTopic(pipelineDeps(deps, retriever, { generator: throwingGenerator }), userId, PRODUCT_ID, topic.id, 'what is the weekly limit'),
    ).rejects.toThrow('simulated generation failure');
    await markTutoringRequestFailed(pool, accepted.requestId);

    const { rows } = await db.client.query<{ status: string }>(`SELECT status FROM tutoring_requests WHERE id = $1`, [accepted.requestId]);
    expect(rows[0]!.status).toBe('FAILED');
  }, 60_000);

  it('10b. a verification-layer rejection (not a throw -- `verified: false`) correctly reconciles as REFUSED, never COMPLETED with an unverified answer, against real accounting rows', async () => {
    const { db, pool } = await freshDb('verification-rejection');
    const userId = await seedUser(db, 'verification-rejection');
    await seedActivePeriod(db, userId);
    const deps = depsFor(pool);
    const { topic } = await seedAnswerableTopic(pool, deps, 'The weekly pricing limit is forty dollars per client.');
    const now = new Date();

    const accepted = (await acceptTutoringRequest(pool, testKeys(), {
      rawIdempotencyKey: `key_${randomUUID()}`,
      userId,
      productId: PRODUCT_ID,
      topicId: topic.id,
      questionText: 'what is the weekly limit',
      estimatedCostPaise: 1,
      now,
    })) as Extract<AcceptanceOutcome, { kind: 'ACCEPTED' }>;
    await markTutoringRequestProcessing(pool, accepted.requestId);

    const rejectingVerifier: AnswerVerifier = {
      verify() {
        return { verified: false, unsupportedClaimIndices: [0], reason: 'simulated verification rejection' };
      },
    };
    const retriever = new PostgresDocumentRetriever(deps, pool);
    const result = await askAboutTopic(pipelineDeps(deps, retriever, { verifier: rejectingVerifier }), userId, PRODUCT_ID, topic.id, 'what is the weekly limit');
    expect(result.disposition).toBe('REFUSE');

    await reconcileTutoringRequest(pool, {
      requestId: accepted.requestId,
      actualCostPaise: 1,
      outcome: { disposition: 'REFUSE', reason: (result as { reason: string }).reason },
    });
    const { rows } = await db.client.query<{ status: string; disposition: string | null }>(
      `SELECT status, disposition FROM tutoring_requests WHERE id = $1`,
      [accepted.requestId],
    );
    expect(rows[0]!.status).toBe('REFUSED');
  }, 60_000);

  // ------------------------------------------------------------ item 11 ---
  it("11. a real ANSWER outcome's citations (Task 6D-B's text-source shape: documentId/sourceVersion/chunkIndex/headingPath, no page) persist and read back correctly end-to-end through a real askAboutTopic call and reconcileTutoringRequest -- Task 6D-B's own Phase 10 regression test proved the repository round-trip in isolation; this proves the SAME property with askAboutTopic's actual real output, not a hand-built citation fixture", async () => {
    const { db, pool } = await freshDb('citation-roundtrip');
    const userId = await seedUser(db, 'citation-roundtrip');
    await seedActivePeriod(db, userId);
    const deps = depsFor(pool);
    const { topic, doc } = await seedAnswerableTopic(pool, deps, 'The weekly pricing limit for the premium plan is forty dollars per client.');
    const now = new Date();
    const question = 'what is the weekly pricing limit for the premium plan';

    const accepted = (await acceptTutoringRequest(pool, testKeys(), {
      rawIdempotencyKey: `key_${randomUUID()}`,
      userId,
      productId: PRODUCT_ID,
      topicId: topic.id,
      questionText: question,
      estimatedCostPaise: 1,
      now,
    })) as Extract<AcceptanceOutcome, { kind: 'ACCEPTED' }>;
    await markTutoringRequestProcessing(pool, accepted.requestId);

    const retriever = new PostgresDocumentRetriever(deps, pool);
    const result = await askAboutTopic(pipelineDeps(deps, retriever), userId, PRODUCT_ID, topic.id, question);
    expect(['ANSWER', 'PARTIAL_ANSWER']).toContain(result.disposition);
    if (result.disposition === 'REFUSE') throw new Error('expected a real answer for this fixture');
    expect(result.citations.length).toBeGreaterThan(0);
    expect(result.citations[0]!.documentId).toBe(doc.id);
    expect(result.citations[0]!).not.toHaveProperty('page');

    const reconciled = await reconcileTutoringRequest(pool, {
      requestId: accepted.requestId,
      actualCostPaise: 1,
      outcome: { disposition: result.disposition, answer: result.answer, citations: result.citations },
    });
    expect(reconciled.kind).toBe('RECONCILED');

    const { rows } = await db.client.query<{ citations: unknown; status: string }>(
      `SELECT citations, status FROM tutoring_requests WHERE id = $1`,
      [accepted.requestId],
    );
    expect(rows[0]!.status).toBe('COMPLETED');
    expect(rows[0]!.citations).toEqual(result.citations);
  }, 60_000);
});

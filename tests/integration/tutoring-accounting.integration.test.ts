import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  acceptTutoringRequest,
  istDateString,
  istMonthString,
  loadHmacKeyVersions,
  markTutoringRequestProcessing,
  MONTHLY_BUDGET_CEILING_PAISE,
  reconcileTutoringRequest,
  recoverStaleProcessingRequests,
  type AcceptanceOutcome,
  type AcceptTutoringRequestInput,
  type HmacKeyVersions,
} from '@acos/core-tutoring';

import { ADMIN_URL, createTempDatabase, serverReachable, type TempDatabase } from './support/pgIndexHarness';

// Stage 3, Task 4, Phase 6 (CMS-PO-018-STAGE3-AUTH-001) — Gate B real
// PostgreSQL concurrency verification for the accounting/idempotency
// implementation built in Phases 1-5 (packages/core-tutoring/src/
// acceptanceTransaction.ts).
// -----------------------------------------------------------------------
// This closes a real gap the dispatching session found in the Phase 3-4
// unit suite: its "concurrent-first-submission loser" test pre-seeded
// the winning row before calling the function, so it only ever exercised
// the ordinary direct-lookup path (Step 1), never the INSERT-conflict
// re-read-and-reclassify branch (GATE-A-REV-1's actual fix, lines
// ~289-313 of acceptanceTransaction.ts). A fake that serializes calls
// cannot reach that branch under genuine contention. This suite proves
// it with real concurrent connections against a real database, exactly
// as tests/integration/create-order-idempotency.integration.test.ts
// already does for the structurally identical payments-domain race.
// -----------------------------------------------------------------------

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
    throw new Error(
      `PostgreSQL not reachable at ${ADMIN_URL}.\n` +
        `Start it first:  docker compose -f docker-compose.test.yml up -d`,
    );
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

function testKeys(): HmacKeyVersions {
  return loadHmacKeyVersions({ secret: 'integration-test-only-secret-do-not-use-in-production', version: 1 });
}

function baseInput(overrides: Partial<AcceptTutoringRequestInput> & { userId: string }): AcceptTutoringRequestInput {
  return {
    rawIdempotencyKey: `key_${randomUUID()}`,
    productId: 'product_1',
    topicId: 'topic_1',
    questionText: 'What is the capital of France?',
    estimatedCostPaise: 1,
    now: new Date(),
    ...overrides,
  };
}

async function countRows(db: TempDatabase, table: string, userId?: string): Promise<number> {
  const { rows } = userId
    ? await db.client.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table} WHERE user_id = $1`, [userId])
    : await db.client.query<{ n: string }>(`SELECT count(*)::text AS n FROM ${table}`);
  return Number(rows[0]!.n);
}

function previousIstMonth(now: Date): string {
  return istMonthString(new Date(now.getTime() - 32 * 24 * 60 * 60 * 1000));
}

describe('tutoring accounting under real PostgreSQL concurrency', () => {
  it('runs against a real PostgreSQL server', async () => {
    const { db } = await freshDb('probe');
    const { rows } = await db.client.query<{ v: string }>('SELECT version() AS v');
    expect(rows[0]!.v).toContain('PostgreSQL');
  }, 60_000);

  // --------------------------------------------------------------- 1 ---
  it('1. two genuinely concurrent first submissions of the same key+payload: exactly one ACCEPTED, the other a replay, one row everywhere', async () => {
    const { db, pool } = await freshDb('race-same');
    const userId = await seedUser(db, 'race-same');
    const now = new Date();
    const input = baseInput({ userId, now });

    // Neither call pre-seeds anything -- both start from a table with no
    // existing row for this (user_id, idempotency_key_digest), and both
    // reach Step 1's SELECT finding nothing before either INSERT commits.
    // This is the thing the flawed unit test could not prove.
    const [a, b] = await Promise.all([
      acceptTutoringRequest(pool, testKeys(), input),
      acceptTutoringRequest(pool, testKeys(), input),
    ]);

    const kinds = [a.kind, b.kind].sort();
    expect(kinds).toEqual(['ACCEPTED', 'IN_FLIGHT']); // the loser's own row is still ACCEPTED (never transitioned), so IN_FLIGHT is the correct, consistent-with-the-winner classification
    expect(await countRows(db, 'tutoring_requests', userId)).toBe(1);

    const { rows: counterRows } = await db.client.query<{ accepted_count: number }>(
      `SELECT accepted_count FROM daily_question_counts WHERE user_id = $1`,
      [userId],
    );
    expect(Number(counterRows[0]!.accepted_count)).toBe(1);

    const monthIst = istMonthString(now);
    const { rows: ledgerRows } = await db.client.query<{ reserved_paise: number }>(
      `SELECT reserved_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    expect(Number(ledgerRows[0]!.reserved_paise)).toBe(1); // exactly one reservation, not two
  }, 60_000);

  // --------------------------------------------------------------- 2 ---
  it('2. two genuinely concurrent submissions, same key, different payloads: one ACCEPTED, the other PAYLOAD_CONFLICT, never a silent second accept', async () => {
    const { db, pool } = await freshDb('race-conflict');
    const userId = await seedUser(db, 'race-conflict');
    const key = `key_${randomUUID()}`;
    const now = new Date();

    const [a, b] = await Promise.all([
      acceptTutoringRequest(pool, testKeys(), baseInput({ userId, rawIdempotencyKey: key, questionText: 'Question A', now })),
      acceptTutoringRequest(pool, testKeys(), baseInput({ userId, rawIdempotencyKey: key, questionText: 'Question B', now })),
    ]);

    const kinds = [a.kind, b.kind].sort();
    expect(kinds).toEqual(['ACCEPTED', 'PAYLOAD_CONFLICT']);
    expect(await countRows(db, 'tutoring_requests', userId)).toBe(1);
  }, 60_000);

  // --------------------------------------------------------------- 3 ---
  it('3. concurrent requests at the daily limit: exactly one more is accepted, the counter never exceeds 20', async () => {
    const { db, pool } = await freshDb('race-daily');
    const userId = await seedUser(db, 'race-daily');
    const now = new Date();
    const dateIst = istDateString(now);
    await db.client.query(
      `INSERT INTO daily_question_counts (user_id, date_ist, accepted_count) VALUES ($1, $2, 19)`,
      [userId, dateIst],
    );

    const [a, b] = await Promise.all([
      acceptTutoringRequest(pool, testKeys(), baseInput({ userId, now })),
      acceptTutoringRequest(pool, testKeys(), baseInput({ userId, now })),
    ]);

    const kinds = [a.kind, b.kind].sort();
    expect(kinds).toEqual(['ACCEPTED', 'DAILY_LIMIT_REACHED']);

    const { rows } = await db.client.query<{ accepted_count: number }>(
      `SELECT accepted_count FROM daily_question_counts WHERE user_id = $1 AND date_ist = $2`,
      [userId, dateIst],
    );
    expect(Number(rows[0]!.accepted_count)).toBe(20); // never 21
  }, 60_000);

  // --------------------------------------------------------------- 4 ---
  it('4. concurrent reservations at the monthly ceiling: exactly one succeeds, reserved_paise never exceeds ceiling_paise', async () => {
    const { db, pool } = await freshDb('race-budget');
    const userId = await seedUser(db, 'race-budget');
    const now = new Date();
    const monthIst = istMonthString(now);
    await db.client.query(
      `INSERT INTO monthly_budget_ledger (month_ist, reserved_paise, ceiling_paise) VALUES ($1, $2, $3)`,
      [monthIst, MONTHLY_BUDGET_CEILING_PAISE - 1, MONTHLY_BUDGET_CEILING_PAISE],
    );

    const [a, b] = await Promise.all([
      acceptTutoringRequest(pool, testKeys(), baseInput({ userId, now, estimatedCostPaise: 1 })),
      acceptTutoringRequest(pool, testKeys(), baseInput({ userId, now, estimatedCostPaise: 1 })),
    ]);

    const kinds = [a.kind, b.kind].sort();
    expect(kinds).toEqual(['ACCEPTED', 'BUDGET_EXHAUSTED']);

    const { rows } = await db.client.query<{ reserved_paise: number; ceiling_paise: number }>(
      `SELECT reserved_paise, ceiling_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    expect(Number(rows[0]!.reserved_paise)).toBe(MONTHLY_BUDGET_CEILING_PAISE);
    expect(Number(rows[0]!.reserved_paise)).toBeLessThanOrEqual(Number(rows[0]!.ceiling_paise));
  }, 60_000);

  // --------------------------------------------------------------- 5 ---
  it('5. duplicate reconciliation is an idempotent no-op; the ledger is adjusted exactly once', async () => {
    const { db, pool } = await freshDb('race-reconcile');
    const userId = await seedUser(db, 'race-reconcile');
    const now = new Date();

    const accepted = (await acceptTutoringRequest(pool, testKeys(), baseInput({ userId, now, estimatedCostPaise: 10 }))) as Extract<
      AcceptanceOutcome,
      { kind: 'ACCEPTED' }
    >;
    expect(accepted.kind).toBe('ACCEPTED');
    await markTutoringRequestProcessing(pool, accepted.requestId);

    const outcome = { disposition: 'ANSWER' as const, answer: 'Paris.', citations: [] };
    const first = await reconcileTutoringRequest(pool, { requestId: accepted.requestId, actualCostPaise: 7, outcome });
    const second = await reconcileTutoringRequest(pool, { requestId: accepted.requestId, actualCostPaise: 7, outcome });

    expect(first.kind).toBe('RECONCILED');
    expect(second.kind).toBe('ALREADY_RECONCILED');

    const monthIst = istMonthString(now);
    const { rows } = await db.client.query<{ reserved_paise: number; reconciled_paise: number }>(
      `SELECT reserved_paise, reconciled_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    // One reservation (10) minus one estimate (10) plus one actual (7) -- adjusted exactly once, not twice.
    expect(Number(rows[0]!.reserved_paise)).toBe(0);
    expect(Number(rows[0]!.reconciled_paise)).toBe(7);
  }, 60_000);

  // --------------------------------------------------------------- 6 ---
  it('6. a request rejected at the daily cap leaves no trace: the rolled-back row never persists', async () => {
    const { db, pool } = await freshDb('race-rollback');
    const userId = await seedUser(db, 'race-rollback');
    const now = new Date();
    const dateIst = istDateString(now);
    await db.client.query(
      `INSERT INTO daily_question_counts (user_id, date_ist, accepted_count) VALUES ($1, $2, 20)`,
      [userId, dateIst],
    );

    const result = await acceptTutoringRequest(pool, testKeys(), baseInput({ userId, now }));
    expect(result.kind).toBe('DAILY_LIMIT_REACHED');
    expect(await countRows(db, 'tutoring_requests', userId)).toBe(0); // the attempted INSERT was rolled back, not just hidden
  }, 60_000);

  // --------------------------------------------------------------- 7 ---
  it('7. stale PROCESSING recovery marks FAILED without releasing the reservation', async () => {
    const { db, pool } = await freshDb('race-recovery');
    const userId = await seedUser(db, 'race-recovery');
    const now = new Date();

    const accepted = (await acceptTutoringRequest(pool, testKeys(), baseInput({ userId, now, estimatedCostPaise: 5 }))) as Extract<
      AcceptanceOutcome,
      { kind: 'ACCEPTED' }
    >;
    await markTutoringRequestProcessing(pool, accepted.requestId);
    await db.client.query(`UPDATE tutoring_requests SET updated_at = now() - interval '1 hour' WHERE id = $1`, [
      accepted.requestId,
    ]);

    const recovery = await recoverStaleProcessingRequests(pool, { now: new Date(), staleAfterMs: 30 * 60_000 });
    expect(recovery.recoveredRequestIds).toContain(accepted.requestId);

    const { rows: reqRows } = await db.client.query<{ status: string }>(
      `SELECT status FROM tutoring_requests WHERE id = $1`,
      [accepted.requestId],
    );
    expect(reqRows[0]!.status).toBe('FAILED');

    const monthIst = istMonthString(now);
    const { rows: ledgerRows } = await db.client.query<{ reserved_paise: number }>(
      `SELECT reserved_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    expect(Number(ledgerRows[0]!.reserved_paise)).toBe(5); // still reserved -- never silently released
  }, 60_000);

  // --------------------------------------------------------------- 8 ---
  it("8. reconciliation of a request accepted in a prior month adjusts THAT month's ledger, never the current one", async () => {
    const { db, pool } = await freshDb('race-crossmonth');
    const userId = await seedUser(db, 'race-crossmonth');
    const now = new Date();
    const pastMonth = previousIstMonth(now);
    const currentMonth = istMonthString(now);
    expect(pastMonth).not.toBe(currentMonth);

    await db.client.query(
      `INSERT INTO monthly_budget_ledger (month_ist, reserved_paise, ceiling_paise) VALUES ($1, $2, $3)`,
      [pastMonth, 20, MONTHLY_BUDGET_CEILING_PAISE],
    );
    await db.client.query(
      `INSERT INTO monthly_budget_ledger (month_ist, reserved_paise, ceiling_paise) VALUES ($1, $2, $3)`,
      [currentMonth, 0, MONTHLY_BUDGET_CEILING_PAISE],
    );

    const requestId = randomUUID();
    await db.client.query(
      `INSERT INTO tutoring_requests
         (id, idempotency_key_digest, key_version, user_id, product_id, topic_id,
          accepted_at, accepted_date_ist, accepted_month_ist, status, payload_fingerprint,
          estimated_cost_paise)
       VALUES ($1, $2, 1, $3, 'product_1', 'topic_1', now() - interval '35 days', (now() - interval '35 days')::date, $4, 'PROCESSING', 'fp', 20)`,
      [requestId, `digest_${randomUUID()}`, userId, pastMonth],
    );

    const result = await reconcileTutoringRequest(pool, {
      requestId,
      actualCostPaise: 15,
      outcome: { disposition: 'ANSWER', answer: 'ok', citations: [] },
    });
    expect(result.kind).toBe('RECONCILED');

    const { rows: pastRows } = await db.client.query<{ reserved_paise: number; reconciled_paise: number }>(
      `SELECT reserved_paise, reconciled_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [pastMonth],
    );
    // The reservation releases by the ESTIMATE (20), not the actual cost
    // (15) -- reconciliation always undoes what was reserved and records
    // what was actually spent as two independent numbers, per
    // reconcileTutoringRequest's own SQL (reserved_paise -= estimated,
    // reconciled_paise += actual). My own first draft of this assertion
    // subtracted the actual cost instead and was wrong, not the code.
    expect(Number(pastRows[0]!.reserved_paise)).toBe(0); // 20 (reserved) - 20 (this row's own estimate)
    expect(Number(pastRows[0]!.reconciled_paise)).toBe(15); // the real spend

    const { rows: currentRows } = await db.client.query<{ reserved_paise: number; reconciled_paise: number }>(
      `SELECT reserved_paise, reconciled_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [currentMonth],
    );
    expect(Number(currentRows[0]!.reserved_paise)).toBe(0); // untouched
    expect(Number(currentRows[0]!.reconciled_paise)).toBe(0);
  }, 60_000);

  // --------------------------------------------------------------- 9 ---
  it('9. concurrent requests from five different users, same day/month: no deadlock, every row lands correctly', async () => {
    const { db, pool } = await freshDb('race-lockorder');
    const userIds = await Promise.all(
      Array.from({ length: 5 }, (_, i) => seedUser(db, `lockorder-${i}`)),
    );
    const now = new Date();

    const results = await Promise.all(
      userIds.map((userId) => acceptTutoringRequest(pool, testKeys(), baseInput({ userId, now, estimatedCostPaise: 1 }))),
    );

    // Five different users, each a genuinely new key -- different
    // daily_question_counts rows (no contention there) but the SAME
    // monthly_budget_ledger row (real contention). No deadlock means
    // this resolves at all within the test timeout; the assertions below
    // confirm it also resolved CORRECTLY, not just without hanging.
    expect(results.every((r) => r.kind === 'ACCEPTED')).toBe(true);

    for (const userId of userIds) {
      expect(await countRows(db, 'daily_question_counts', userId)).toBe(1);
    }

    const monthIst = istMonthString(now);
    const { rows } = await db.client.query<{ reserved_paise: number }>(
      `SELECT reserved_paise FROM monthly_budget_ledger WHERE month_ist = $1`,
      [monthIst],
    );
    expect(Number(rows[0]!.reserved_paise)).toBe(5); // 5 users x 1 paise each, no lost updates
  }, 60_000);
});

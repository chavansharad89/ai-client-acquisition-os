import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  acceptTutoringRequest,
  answerNoLongerAvailableMessage,
  createAnswerRedactionStore,
  istDateString,
  istMonthString,
  loadHmacKeyVersions,
  redactExpiredAnswers,
  type HmacKeyVersions,
} from '@acos/core-tutoring';

import { ADMIN_URL, createTempDatabase, serverReachable, type TempDatabase } from './support/pgIndexHarness';

// Stage 3, WS-1 (CMS-PO-018-STAGE3-AUTH-001 2.5/2.6) -- Gate B real
// PostgreSQL retention-and-deletion evidence for `answerRetention.ts` /
// `answerRetentionPgStore.ts`, against the actual migration-0072 schema,
// exactly as `tests/integration/webhook-retention.integration.test.ts`
// and `tests/integration/tutoring-accounting.integration.test.ts` already
// do for their own domains. Mocks and in-memory tests alone do not
// satisfy this gate (AUTH-001 §3, Gate B, explicit).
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

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date('2026-09-15T00:00:00.000Z');

interface SeedRequestOverrides {
  status?: 'ACCEPTED' | 'PROCESSING' | 'COMPLETED' | 'REFUSED' | 'FAILED';
  disposition?: 'ANSWER' | 'PARTIAL_ANSWER' | 'REFUSE' | null;
  answerText?: string | null;
  citations?: readonly unknown[] | null;
  contentRedactedAt?: Date | null;
}

/** Inserts a `tutoring_requests` row accepted `ageDays` ago, directly by SQL -- same technique as the cross-month test in tutoring-accounting.integration.test.ts. */
async function seedRequest(
  db: TempDatabase,
  userId: string,
  ageDays: number,
  overrides: SeedRequestOverrides = {},
): Promise<string> {
  const requestId = randomUUID();
  const acceptedAt = new Date(NOW.getTime() - ageDays * DAY);
  const status = overrides.status ?? 'COMPLETED';
  const disposition = overrides.disposition === undefined ? (status === 'COMPLETED' ? 'ANSWER' : null) : overrides.disposition;
  const answerText =
    overrides.answerText === undefined ? (status === 'COMPLETED' ? `Answer for ${requestId}` : null) : overrides.answerText;
  const citations =
    overrides.citations === undefined
      ? status === 'COMPLETED'
        ? [{ documentId: 'doc_1', sourceVersion: 'v1', chunkIndex: 0, headingPath: ['Intro'] }]
        : null
      : overrides.citations;

  await db.client.query(
    `INSERT INTO tutoring_requests
       (id, idempotency_key_digest, key_version, user_id, product_id, topic_id,
        accepted_at, accepted_date_ist, accepted_month_ist, status, payload_fingerprint,
        disposition, answer_text, citations, estimated_cost_paise, actual_cost_paise,
        reconciled_at, content_redacted_at)
     VALUES ($1, $2, 1, $3, 'product_1', 'topic_1', $4, $5, $6,
             $7, $8, $9, $10, $11, 1, $12, $13, $14)`,
    [
      requestId,
      `digest_${randomUUID()}`,
      userId,
      acceptedAt,
      istDateString(acceptedAt),
      istMonthString(acceptedAt),
      status,
      `fp_${requestId}`,
      disposition,
      answerText,
      citations === null ? null : JSON.stringify(citations),
      status === 'COMPLETED' || status === 'REFUSED' ? 1 : null,
      status === 'COMPLETED' || status === 'REFUSED' ? acceptedAt : null,
      overrides.contentRedactedAt ?? null,
    ],
  );
  return requestId;
}

async function readRequest(db: TempDatabase, id: string) {
  const { rows } = await db.client.query(`SELECT * FROM tutoring_requests WHERE id = $1`, [id]);
  return rows[0] as Record<string, any>;
}

function testKeys(): HmacKeyVersions {
  return loadHmacKeyVersions({ secret: 'integration-test-only-secret-do-not-use-in-production', version: 1 });
}

// ============================================================ boundary ===

describe('the retention boundary is where it is documented', () => {
  it('leaves an answer inside the 30-day window completely alone', async () => {
    const { db } = await freshDb('ret-inside');
    const userId = await seedUser(db, 'inside');
    const id = await seedRequest(db, userId, 10);

    const store = createAnswerRedactionStore(db.client);
    const result = await redactExpiredAnswers(store, NOW);

    expect(result.redacted).toBe(0);
    const after = await readRequest(db, id);
    expect(after.answer_text).not.toBeNull();
    expect(after.citations).not.toBeNull();
    expect(after.content_redacted_at).toBeNull();
  }, 60_000);

  it('redacts at 30 days and at 31 days, but not at 29', async () => {
    const { db } = await freshDb('ret-boundary');
    const userId = await seedUser(db, 'boundary');
    const younger = await seedRequest(db, userId, 29);
    const exactly = await seedRequest(db, userId, 30);
    const older = await seedRequest(db, userId, 31);

    const store = createAnswerRedactionStore(db.client);
    const result = await redactExpiredAnswers(store, NOW);
    expect(result.redacted).toBe(2);

    expect((await readRequest(db, younger)).content_redacted_at).toBeNull();
    expect((await readRequest(db, exactly)).content_redacted_at).not.toBeNull();
    expect((await readRequest(db, older)).content_redacted_at).not.toBeNull();
  }, 60_000);
});

// ============================================================ narrowing ===

describe('what a retention run does to a row', () => {
  it('nulls answer_text and citations and marks content_redacted_at', async () => {
    const { db } = await freshDb('ret-narrow');
    const userId = await seedUser(db, 'narrow');
    const id = await seedRequest(db, userId, 45);

    const before = await readRequest(db, id);
    expect(before.answer_text).not.toBeNull();
    expect(before.citations).not.toBeNull();

    await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);

    const after = await readRequest(db, id);
    expect(after.answer_text).toBeNull();
    expect(after.citations).toBeNull();
    expect(after.content_redacted_at).toEqual(NOW);
  }, 60_000);

  it('preserves every other column -- audit, idempotency, and financial fields are untouched', async () => {
    const { db } = await freshDb('ret-preserve');
    const userId = await seedUser(db, 'preserve');
    const id = await seedRequest(db, userId, 45);
    const before = await readRequest(db, id);

    await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);
    const after = await readRequest(db, id);

    expect(after.id).toBe(before.id);
    expect(after.idempotency_key_digest).toBe(before.idempotency_key_digest);
    expect(after.key_version).toBe(before.key_version);
    expect(after.user_id).toBe(before.user_id);
    expect(after.accepted_at).toEqual(before.accepted_at);
    expect(after.status).toBe(before.status);
    expect(after.disposition).toBe(before.disposition);
    expect(after.payload_fingerprint).toBe(before.payload_fingerprint);
    expect(after.estimated_cost_paise).toBe(before.estimated_cost_paise);
    expect(after.actual_cost_paise).toBe(before.actual_cost_paise);
    expect(after.reconciled_at).toEqual(before.reconciled_at);

    // The row is still there. The count of tutoring_requests never falls.
    const { rows } = await db.client.query<{ n: string }>(`SELECT count(*)::text AS n FROM tutoring_requests`);
    expect(rows[0]!.n).toBe('1');
  }, 60_000);
});

// ========================================================= safety guard ===

describe('the retention job never touches a row outside its narrow guard', () => {
  it('never touches an in-flight ACCEPTED request, even if old', async () => {
    const { db } = await freshDb('ret-inflight-accepted');
    const userId = await seedUser(db, 'inflight-a');
    const id = await seedRequest(db, userId, 90, { status: 'ACCEPTED', disposition: null, answerText: null, citations: null });

    const result = await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);
    expect(result.redacted).toBe(0);
    expect((await readRequest(db, id)).content_redacted_at).toBeNull();
  }, 60_000);

  it('never touches an in-flight PROCESSING request, even if old (an abandoned/stuck request)', async () => {
    const { db } = await freshDb('ret-inflight-processing');
    const userId = await seedUser(db, 'inflight-p');
    const id = await seedRequest(db, userId, 90, { status: 'PROCESSING', disposition: null, answerText: null, citations: null });

    const result = await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);
    expect(result.redacted).toBe(0);
    expect((await readRequest(db, id)).content_redacted_at).toBeNull();
  }, 60_000);

  it('does not double-process a REFUSED request, which already has no content', async () => {
    const { db } = await freshDb('ret-refused');
    const userId = await seedUser(db, 'refused');
    const id = await seedRequest(db, userId, 90, {
      status: 'REFUSED',
      disposition: 'REFUSE',
      answerText: null,
      citations: null,
    });

    const result = await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);
    expect(result.redacted).toBe(0); // nothing to narrow -- answer_text was already null
    const after = await readRequest(db, id);
    expect(after.content_redacted_at).toBeNull(); // never marked, since it was never narrowed by this job
  }, 60_000);

  it('never touches a FAILED request, which never had content', async () => {
    const { db } = await freshDb('ret-failed');
    const userId = await seedUser(db, 'failed');
    const id = await seedRequest(db, userId, 90, {
      status: 'FAILED',
      disposition: null,
      answerText: null,
      citations: null,
    });

    const result = await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);
    expect(result.redacted).toBe(0);
    expect((await readRequest(db, id)).content_redacted_at).toBeNull();
  }, 60_000);

  // The four tests above all seed non-COMPLETED rows with answer_text
  // NULL, so `answer_text IS NOT NULL` alone already excludes them --
  // they pass even if `status = 'COMPLETED'` were removed from the
  // guard entirely (independent security review, finding I-1). These
  // three force content onto a non-COMPLETED row -- a state the
  // production code never produces today, but the guard's own defence
  // against it is otherwise untested -- to prove the status clause
  // itself, not just the content-presence clause, is load-bearing.

  it('never touches an ACCEPTED row even if it somehow has content', async () => {
    const { db } = await freshDb('ret-guard-accepted-content');
    const userId = await seedUser(db, 'guard-accepted');
    const id = await seedRequest(db, userId, 90, {
      status: 'ACCEPTED',
      disposition: 'ANSWER',
      answerText: 'should never be visible here, let alone redacted',
      citations: [{ documentId: 'doc_x', sourceVersion: 'v1', chunkIndex: 0, headingPath: [] }],
    });

    const result = await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);
    expect(result.redacted).toBe(0);
    const after = await readRequest(db, id);
    expect(after.answer_text).not.toBeNull();
    expect(after.content_redacted_at).toBeNull();
  }, 60_000);

  it('never touches a PROCESSING row even if it somehow has content', async () => {
    const { db } = await freshDb('ret-guard-processing-content');
    const userId = await seedUser(db, 'guard-processing');
    const id = await seedRequest(db, userId, 90, {
      status: 'PROCESSING',
      disposition: 'ANSWER',
      answerText: 'mid-flight content must not be touched',
      citations: [],
    });

    const result = await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);
    expect(result.redacted).toBe(0);
    const after = await readRequest(db, id);
    expect(after.answer_text).not.toBeNull();
    expect(after.content_redacted_at).toBeNull();
  }, 60_000);

  it('never touches a FAILED row even if it somehow has content', async () => {
    const { db } = await freshDb('ret-guard-failed-content');
    const userId = await seedUser(db, 'guard-failed');
    const id = await seedRequest(db, userId, 90, {
      status: 'FAILED',
      disposition: 'ANSWER',
      answerText: 'content on a failed row must not be touched',
      citations: [],
    });

    const result = await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW);
    expect(result.redacted).toBe(0);
    const after = await readRequest(db, id);
    expect(after.answer_text).not.toBeNull();
    expect(after.content_redacted_at).toBeNull();
  }, 60_000);
});

// ======================================================== re-running =====

describe('the run is safe to repeat', () => {
  it('a second run redacts nothing and changes nothing', async () => {
    const { db } = await freshDb('ret-idempotent');
    const userId = await seedUser(db, 'idempotent');
    const id = await seedRequest(db, userId, 45);
    const store = createAnswerRedactionStore(db.client);

    expect((await redactExpiredAnswers(store, NOW)).redacted).toBe(1);
    const afterFirst = await readRequest(db, id);

    const later = new Date(NOW.getTime() + 7 * DAY);
    expect((await redactExpiredAnswers(store, later)).redacted).toBe(0);

    const afterSecond = await readRequest(db, id);
    expect(afterSecond.answer_text).toBeNull();
    // The mark records the FIRST redaction, not the latest run.
    expect(afterSecond.content_redacted_at).toEqual(afterFirst.content_redacted_at);
  }, 60_000);

  it('drains a backlog larger than one batch', async () => {
    const { db } = await freshDb('ret-backlog');
    const userId = await seedUser(db, 'backlog');
    for (let i = 0; i < 12; i += 1) await seedRequest(db, userId, 45);

    const result = await redactExpiredAnswers(createAnswerRedactionStore(db.client), NOW, { batchSize: 5 });

    expect(result.redacted).toBe(12);
    expect(result.batches).toBe(3); // 5, 5, 2 -- the short batch ends it
    expect(result.incomplete).toBe(false);

    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM tutoring_requests WHERE content_redacted_at IS NULL`,
    );
    expect(rows[0]!.n).toBe('0');
  }, 60_000);

  it('runs concurrently without corrupting or double-counting rows', async () => {
    const { db, pool } = await freshDb('ret-concurrent');
    const userId = await seedUser(db, 'concurrent');
    for (let i = 0; i < 10; i += 1) await seedRequest(db, userId, 45);

    // `pool`, not `db.client`: two genuinely separate connections. This
    // is a basic sanity check, not Gate B's concurrency EVIDENCE --
    // nothing here forces the two runs to actually overlap (independent
    // security review, finding I-2), so it would pass even if run B
    // simply finished before run A started. The deterministic proof is
    // the next test, which forces real contention with a held lock.
    const [a, b] = await Promise.all([
      redactExpiredAnswers(createAnswerRedactionStore(pool), NOW, { batchSize: 5 }),
      redactExpiredAnswers(createAnswerRedactionStore(pool), NOW, { batchSize: 5 }),
    ]);

    expect(a.redacted + b.redacted).toBe(10);
    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM tutoring_requests WHERE content_redacted_at IS NULL`,
    );
    expect(rows[0]!.n).toBe('0');
  }, 60_000);

  it('deterministically skips a row locked by a concurrent transaction, and picks it up once the lock releases', async () => {
    const { db, pool } = await freshDb('ret-concurrent-locked');
    const userId = await seedUser(db, 'concurrent-locked');
    const lockedId = await seedRequest(db, userId, 45);
    const freeIds = [];
    for (let i = 0; i < 4; i += 1) freeIds.push(await seedRequest(db, userId, 45));

    // Forces real overlap, unlike the probabilistic test above: this
    // connection holds a row lock on `lockedId` for the entire retention
    // run below, so `FOR UPDATE SKIP LOCKED` is GUARANTEED to have
    // something to skip, not merely likely to.
    const locker = await pool.connect();
    await locker.query('BEGIN');
    await locker.query('SELECT id FROM tutoring_requests WHERE id = $1 FOR UPDATE', [lockedId]);

    try {
      const result = await redactExpiredAnswers(createAnswerRedactionStore(pool), NOW);
      expect(result.redacted).toBe(4); // the 4 unlocked rows, never the locked one
      expect((await readRequest(db, lockedId)).content_redacted_at).toBeNull();
      for (const id of freeIds) {
        expect((await readRequest(db, id)).content_redacted_at).not.toBeNull();
      }
    } finally {
      await locker.query('COMMIT');
      locker.release();
    }

    // A skipped row is not skipped forever: once the lock is gone, the
    // next run picks it up.
    const after = await redactExpiredAnswers(createAnswerRedactionStore(pool), NOW);
    expect(after.redacted).toBe(1);
    expect((await readRequest(db, lockedId)).content_redacted_at).not.toBeNull();
  }, 60_000);

  it('never touches a row mid-reconciliation -- an uncommitted PROCESSING-to-COMPLETED transition is invisible to a concurrent retention run', async () => {
    const { db, pool } = await freshDb('ret-vs-reconcile-race');
    const userId = await seedUser(db, 'vs-reconcile');
    // PROCESSING and already past the 30-day cutoff by age alone -- the
    // ONLY thing that may protect this row is the status guard, not age.
    const requestId = await seedRequest(db, userId, 45, {
      status: 'PROCESSING',
      disposition: null,
      answerText: null,
      citations: null,
    });

    const reconciler = await pool.connect();
    await reconciler.query('BEGIN');
    // Mirrors reconcileTutoringRequest's own UPDATE (acceptanceTransaction.ts),
    // left deliberately UNCOMMITTED so this test controls exactly what a
    // concurrent retention run can and cannot see.
    await reconciler.query(
      `UPDATE tutoring_requests
          SET status = 'COMPLETED', disposition = 'ANSWER', answer_text = 'Paris.',
              citations = '[]'::jsonb, reconciled_at = now()
        WHERE id = $1 AND status = 'PROCESSING'`,
      [requestId],
    );

    try {
      // A different connection, a different transaction, running while
      // the UPDATE above is still open -- under READ COMMITTED this
      // retention run's own snapshot sees the row exactly as it was
      // before the reconciliation started (status = 'PROCESSING',
      // answer_text = NULL), so it never matches the guard at all; it
      // is excluded by the WHERE clause itself, not merely skipped by
      // the row lock.
      const result = await redactExpiredAnswers(createAnswerRedactionStore(pool), NOW);
      expect(result.redacted).toBe(0);
    } finally {
      await reconciler.query('ROLLBACK');
      reconciler.release();
    }

    expect((await readRequest(db, requestId)).content_redacted_at).toBeNull();
  }, 60_000);
});

// =========================================================== replay ======

describe('replay after redaction, end to end against the real accept path', () => {
  it('a replay of a redacted request returns the stable no-longer-available response, never new content', async () => {
    const { db, pool } = await freshDb('ret-replay');
    const userId = await seedUser(db, 'replay');
    const now = new Date();
    const rawKey = `key_${randomUUID()}`;

    const accepted = await acceptTutoringRequest(pool, testKeys(), {
      userId,
      rawIdempotencyKey: rawKey,
      productId: 'product_1',
      topicId: 'topic_1',
      questionText: 'What is the capital of France?',
      estimatedCostPaise: 1,
      now,
    });
    expect(accepted.kind).toBe('ACCEPTED');
    const requestId = (accepted as { requestId: string }).requestId;

    const backdatedAcceptedAt = new Date(now.getTime() - 45 * DAY);
    await db.client.query(
      `UPDATE tutoring_requests
          SET status = 'COMPLETED', disposition = 'ANSWER', answer_text = 'Paris.',
              citations = '[]'::jsonb, actual_cost_paise = 1, reconciled_at = now(),
              accepted_at = $2, accepted_date_ist = $3
        WHERE id = $1`,
      [requestId, backdatedAcceptedAt, istDateString(backdatedAcceptedAt)],
    );

    const retentionResult = await redactExpiredAnswers(createAnswerRedactionStore(db.client), now);
    expect(retentionResult.redacted).toBe(1);

    const daily = await db.client.query<{ accepted_count: number }>(
      `SELECT accepted_count FROM daily_question_counts WHERE user_id = $1`,
      [userId],
    );
    const budgetBefore = await db.client.query<{ reserved_paise: number }>(
      `SELECT reserved_paise FROM monthly_budget_ledger`,
    );

    const replay = await acceptTutoringRequest(pool, testKeys(), {
      userId,
      rawIdempotencyKey: rawKey,
      productId: 'product_1',
      topicId: 'topic_1',
      questionText: 'What is the capital of France?',
      estimatedCostPaise: 1,
      now: new Date(),
    });

    expect(replay.kind).toBe('REPLAY_CONTENT_EXPIRED');
    if (replay.kind !== 'REPLAY_CONTENT_EXPIRED') throw new Error('unreachable: asserted above');
    expect(answerNoLongerAvailableMessage(replay)).toBe('Answer no longer available.');

    // No new usage count, no new budget reservation on the replay path.
    const dailyAfter = await db.client.query<{ accepted_count: number }>(
      `SELECT accepted_count FROM daily_question_counts WHERE user_id = $1`,
      [userId],
    );
    expect(Number(dailyAfter.rows[0]!.accepted_count)).toBe(Number(daily.rows[0]!.accepted_count));
    const budgetAfter = await db.client.query<{ reserved_paise: number }>(
      `SELECT reserved_paise FROM monthly_budget_ledger`,
    );
    expect(Number(budgetAfter.rows[0]!.reserved_paise)).toBe(Number(budgetBefore.rows[0]!.reserved_paise));
  }, 60_000);
});

import { createPgContentItemProgressRepository } from '@acos/core-cms';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ADMIN_URL, createTempDatabase, serverReachable, type TempDatabase } from './support/pgIndexHarness';

// content_item_progress — against real PostgreSQL (mirrors
// plus-pro-max-cms-phase1.integration.test.ts's own conventions).
// Covers migration 0069 (Learning Progress, Task 1 of 7):
//   - content_item_id must reference an ASSET content_items row, never
//     a CONTAINER (content_item_progress_targets_asset trigger).
//   - progress rows are CASCADE-deleted when the owning user is deleted.
//   - deleting a referenced content_items row is RESTRICTed while
//     progress rows still reference it.
//   - one row per (user_id, content_item_id) (unique index).
//   - status/completed_at pairing is enforced by a CHECK constraint.
//
// Covers migration 0070 (Learning Progress, Task 2 of 7):
//   - node_type on a content_items row cannot change once a
//     content_item_progress row references it
//     (content_items_node_type_stable_when_progress_exists trigger).
//   - node_type CAN still change freely while no progress row exists.
//   - the two triggers' real-concurrency interaction (0069's FOR SHARE
//     vs. 0070's implicit UPDATE row lock) is deterministic in both
//     orderings, proven via explicit cross-transaction sequencing
//     against two separate `pg` connections -- never a sleep/timeout
//     heuristic.
//
// Covers Task 3 of 7 (ContentItemProgressRepository):
//   - a concurrent recordView/markComplete pair for the same
//     (user, topic) converges to a single COMMITTED row, proven against
//     real concurrent connections from a `pg` Pool (not the in-memory
//     fake's single-threaded Map) -- see
//     packages/core-cms/src/contentItemProgressRepository.test.ts for
//     the repository's other (non-concurrency) unit tests, which run
//     against the fake per this package's own existing convention for
//     contentItemRepository.ts.

let reachable = false;
const open: TempDatabase[] = [];

beforeAll(async () => {
  reachable = await serverReachable();
}, 60_000);

afterAll(async () => {
  while (open.length > 0) await open.pop()!.drop();
});

async function freshDb(label: string): Promise<TempDatabase> {
  if (!reachable) {
    throw new Error(
      `PostgreSQL not reachable at ${ADMIN_URL}.\n` +
        `Start it first:  docker compose -f docker-compose.test.yml up -d`,
    );
  }
  const db = await createTempDatabase(label, {});
  open.push(db);
  return db;
}

async function seedUser(db: TempDatabase, suffix: string): Promise<string> {
  const id = `user_${suffix}`;
  await db.client.query(`INSERT INTO users (id, email) VALUES ($1, $2)`, [
    id,
    `learner_${suffix}@example.test`,
  ]);
  return id;
}

async function seedAsset(db: TempDatabase, suffix: string): Promise<string> {
  const id = `asset_${suffix}`;
  await db.client.query(
    `INSERT INTO content_items (id, owning_product_id, node_type, asset_kind, title, storage_key, bytes, status)
       VALUES ($1, 'ai_income_99', 'ASSET', 'video', $2, $3, 1024, 'PUBLISHED')`,
    [id, `Topic ${suffix}`, `storage/${suffix}`],
  );
  return id;
}

async function seedContainer(db: TempDatabase, suffix: string): Promise<string> {
  const id = `container_${suffix}`;
  await db.client.query(
    `INSERT INTO content_items (id, owning_product_id, node_type, title, status)
       VALUES ($1, 'ai_income_99', 'CONTAINER', $2, 'PUBLISHED')`,
    [id, `Chapter ${suffix}`],
  );
  return id;
}

async function insertProgress(
  db: TempDatabase,
  opts: {
    id: string;
    userId: string;
    contentItemId: string;
    status?: 'IN_PROGRESS' | 'COMPLETED';
    completedAt?: Date | null;
  },
): Promise<void> {
  const status = opts.status ?? 'IN_PROGRESS';
  const completedAt = opts.completedAt === undefined ? (status === 'COMPLETED' ? new Date() : null) : opts.completedAt;
  await db.client.query(
    `INSERT INTO content_item_progress (id, user_id, content_item_id, status, completed_at)
       VALUES ($1, $2, $3, $4, $5)`,
    [opts.id, opts.userId, opts.contentItemId, status, completedAt],
  );
}

describe('content_item_progress schema (migration 0069)', () => {
  it('rejects a content_item_id whose node_type is CONTAINER', async () => {
    const db = await freshDb('progress_container');
    const userId = await seedUser(db, 'a');
    const containerId = await seedContainer(db, 'a');

    await expect(
      insertProgress(db, { id: 'progress_a', userId, contentItemId: containerId }),
    ).rejects.toThrow(/must reference an ASSET/);
  });

  it('cascades progress rows when the owning user is deleted', async () => {
    const db = await freshDb('progress_cascade');
    const userId = await seedUser(db, 'b');
    const assetId = await seedAsset(db, 'b');
    await insertProgress(db, { id: 'progress_b', userId, contentItemId: assetId });

    await db.client.query(`DELETE FROM users WHERE id = $1`, [userId]);

    const { rows } = await db.client.query(
      `SELECT 1 FROM content_item_progress WHERE id = 'progress_b'`,
    );
    expect(rows).toHaveLength(0);
  });

  it('rejects deleting a content_items row (RESTRICT) while progress exists for it', async () => {
    const db = await freshDb('progress_restrict');
    const userId = await seedUser(db, 'c');
    const assetId = await seedAsset(db, 'c');
    await insertProgress(db, { id: 'progress_c', userId, contentItemId: assetId });

    await expect(db.client.query(`DELETE FROM content_items WHERE id = $1`, [assetId])).rejects.toThrow();
  });

  it('enforces one row per (user_id, content_item_id)', async () => {
    const db = await freshDb('progress_unique');
    const userId = await seedUser(db, 'd');
    const assetId = await seedAsset(db, 'd');
    await insertProgress(db, { id: 'progress_d1', userId, contentItemId: assetId });

    await expect(
      insertProgress(db, { id: 'progress_d2', userId, contentItemId: assetId }),
    ).rejects.toThrow(/duplicate key value/);
  });

  it('enforces status/completed_at pairing', async () => {
    const db = await freshDb('progress_pairing');
    const userId = await seedUser(db, 'e');
    const assetId = await seedAsset(db, 'e');

    // IN_PROGRESS with completed_at set -> CHECK violation.
    await expect(
      insertProgress(db, {
        id: 'progress_e1',
        userId,
        contentItemId: assetId,
        status: 'IN_PROGRESS',
        completedAt: new Date(),
      }),
    ).rejects.toThrow(/content_item_progress_completed_consistency/);

    // COMPLETED with completed_at null -> CHECK violation.
    await expect(
      insertProgress(db, {
        id: 'progress_e2',
        userId,
        contentItemId: assetId,
        status: 'COMPLETED',
        completedAt: null,
      }),
    ).rejects.toThrow(/content_item_progress_completed_consistency/);
  });
});

// Also nulls the ASSET-only columns so a successful ASSET -> CONTAINER
// flip satisfies content_items_node_shape (migration 0062) -- these
// tests only ever flip an ASSET seeded by seedAsset() to CONTAINER.
const updateNodeTypeSql = `UPDATE content_items SET node_type = $1, storage_key = NULL, asset_kind = NULL, bytes = NULL WHERE id = $2`;
const insertProgressSql = `INSERT INTO content_item_progress (id, user_id, content_item_id, status, completed_at) VALUES ($1, $2, $3, 'IN_PROGRESS', NULL)`;

type Settled<T> = { ok: true; value: T } | { ok: false; err: unknown };

/** Wraps a query promise so it is handled immediately (no unhandled-rejection
 * window) and can be awaited later without throwing. */
function toSettled<T>(p: Promise<T>): Promise<Settled<T>> {
  return p.then(
    (value) => ({ ok: true as const, value }),
    (err: unknown) => ({ ok: false as const, err }),
  );
}

/**
 * Blocks until Postgres itself reports `pid` as waiting on a lock (polling
 * `pg_stat_activity` from a third connection every 25ms), or fails the test
 * outright if `settled` resolves first -- which would mean the second
 * statement never actually contended for the lock, so the test proved
 * nothing about real concurrency. This is the actual barrier the earlier
 * review round required in place of "issued before committing": the
 * ordering guarantee comes from an observed server-side fact, not from
 * hoping the network/event-loop scheduled things a particular way.
 */
async function waitUntilBlockedOnLock(
  pool: Pool,
  pid: number,
  settled: Promise<unknown>,
  timeoutMs = 5000,
): Promise<void> {
  let raceEndedEarly = false;
  settled.then(() => {
    raceEndedEarly = true;
  });

  const probe = await pool.connect();
  try {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (raceEndedEarly) {
        throw new Error(
          'the second statement settled before Postgres ever reported it blocked on the lock -- ' +
            'the intended race window never opened, so this run proves nothing about real concurrency',
        );
      }
      const { rows } = await probe.query(
        `SELECT 1 FROM pg_stat_activity WHERE pid = $1 AND wait_event_type = 'Lock'`,
        [pid],
      );
      if (rows.length > 0) return;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
    throw new Error(`pid ${pid} never entered a Lock wait within ${timeoutMs}ms`);
  } finally {
    probe.release();
  }
}

describe('content_items node_type stability once progress exists (migration 0070)', () => {
  it('allows node_type to change on a content item with no progress rows', async () => {
    const db = await freshDb('nodetype_free');
    const assetId = await seedAsset(db, 'f');

    await db.client.query(updateNodeTypeSql, ['CONTAINER', assetId]);

    const { rows } = await db.client.query(`SELECT node_type FROM content_items WHERE id = $1`, [assetId]);
    expect(rows[0].node_type).toBe('CONTAINER');
  });

  it('rejects node_type change on a content item that has a progress row', async () => {
    const db = await freshDb('nodetype_locked');
    const userId = await seedUser(db, 'g');
    const assetId = await seedAsset(db, 'g');
    await insertProgress(db, { id: 'progress_g', userId, contentItemId: assetId });

    await expect(db.client.query(updateNodeTypeSql, ['CONTAINER', assetId])).rejects.toThrow(
      /node_type cannot change/,
    );
  });
});

// Real-concurrency proof that the two triggers' row-locking actually
// serializes the ASSET<->CONTAINER race (not just that each trigger
// works alone). Each case uses two separate `pg` connections from a
// Pool against the same temp database -- a single Client cannot hold
// two concurrent transactions -- and issues the second statement while
// the first transaction is still open and uncommitted. Issuing-before-
// committing is NOT itself the barrier (two sockets, no synchronization
// point between them -- a client-side race). The actual barrier is
// waitUntilBlockedOnLock(): a third connection polls pg_stat_activity
// until Postgres itself reports the second statement's backend PID
// waiting on a lock, and fails the test outright if the second
// statement settles before that is observed. Only once the block is
// server-confirmed does the first transaction commit. Nothing here
// waits on a timer to produce the ordering -- the poll interval is
// only how often we check, not what forces the result.
describe('content_items node_type vs. content_item_progress: real concurrency (migrations 0069 + 0070)', () => {
  it('insert-then-update: a concurrent node_type change loses to an uncommitted progress insert and is rejected against the now-current state', async () => {
    const db = await freshDb('race_insert_first');
    const userId = await seedUser(db, 'h');
    const assetId = await seedAsset(db, 'h');
    const progressId = 'progress_h';

    const pool = new Pool({ connectionString: db.url });
    try {
      const clientA = await pool.connect();
      const clientB = await pool.connect();
      try {
        const {
          rows: [{ pid: bPid }],
        } = await clientB.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');

        await clientA.query('BEGIN');
        await clientA.query(insertProgressSql, [progressId, userId, assetId]); // trigger takes FOR SHARE on assetId; succeeds, uncommitted

        await clientB.query('BEGIN');
        const bUpdate = clientB.query(updateNodeTypeSql, ['CONTAINER', assetId]); // issued while A still holds the lock
        const bSettled = toSettled(bUpdate); // attach a handler now -- the rejection can arrive before we next await anything

        await waitUntilBlockedOnLock(pool, bPid, bSettled); // real server-observed barrier; throws if B never actually blocked

        await clientA.query('COMMIT'); // releases the lock; B's pending UPDATE can now proceed and re-reads current state

        const bResult = await bSettled;
        expect(bResult.ok).toBe(false);
        if (!bResult.ok) {
          expect(bResult.err).toMatchObject({ message: expect.stringContaining('node_type cannot change') });
        }
        await clientB.query('ROLLBACK');

        const item = await db.client.query(`SELECT node_type FROM content_items WHERE id = $1`, [assetId]);
        expect(item.rows[0].node_type).toBe('ASSET');
        const progress = await db.client.query(
          `SELECT 1 FROM content_item_progress WHERE content_item_id = $1`,
          [assetId],
        );
        expect(progress.rowCount).toBe(1);
      } finally {
        clientA.release();
        clientB.release();
      }
    } finally {
      await pool.end();
    }
  });

  it('update-then-insert: a concurrent progress insert loses to an uncommitted node_type change and is rejected against the now-current state', async () => {
    const db = await freshDb('race_update_first');
    const userId = await seedUser(db, 'i');
    const assetId = await seedAsset(db, 'i');
    const progressId = 'progress_i';

    const pool = new Pool({ connectionString: db.url });
    try {
      const clientA = await pool.connect();
      const clientB = await pool.connect();
      try {
        const {
          rows: [{ pid: aPid }],
        } = await clientA.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');

        await clientB.query('BEGIN');
        await clientB.query(updateNodeTypeSql, ['CONTAINER', assetId]); // no progress rows yet; trigger permits it; succeeds, uncommitted

        await clientA.query('BEGIN');
        const aInsert = clientA.query(insertProgressSql, [progressId, userId, assetId]); // issued while B still holds the lock
        const aSettled = toSettled(aInsert); // attach a handler now -- same unhandled-rejection risk as above

        await waitUntilBlockedOnLock(pool, aPid, aSettled); // real server-observed barrier; throws if A never actually blocked

        await clientB.query('COMMIT'); // node_type becomes CONTAINER; releases the lock; A's pending INSERT can now proceed and re-reads current state

        const aResult = await aSettled;
        expect(aResult.ok).toBe(false);
        if (!aResult.ok) {
          expect(aResult.err).toMatchObject({ message: expect.stringContaining('must reference an ASSET') });
        }
        await clientA.query('ROLLBACK');

        const item = await db.client.query(`SELECT node_type FROM content_items WHERE id = $1`, [assetId]);
        expect(item.rows[0].node_type).toBe('CONTAINER');
        const progress = await db.client.query(
          `SELECT 1 FROM content_item_progress WHERE content_item_id = $1`,
          [assetId],
        );
        expect(progress.rowCount).toBe(0);
      } finally {
        clientA.release();
        clientB.release();
      }
    } finally {
      await pool.end();
    }
  });

  it('a non-node_type UPDATE (e.g. storage_key replacement) still succeeds on a content item that has progress rows', async () => {
    // Closes a documentation gap: the new trigger is scoped to node_type
    // only (BEFORE UPDATE OF "node_type"), so the publishReplacementTransaction
    // shape of update -- storage_key/asset_kind/bytes/updated_at, never
    // node_type -- must remain untouched by it even once progress exists.
    const db = await freshDb('nodetype_untouched_fields');
    const userId = await seedUser(db, 'j');
    const assetId = await seedAsset(db, 'j');
    await insertProgress(db, { id: 'progress_j', userId, contentItemId: assetId });

    await db.client.query(
      `UPDATE content_items SET storage_key = $2, asset_kind = $3, bytes = $4, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [assetId, 'storage/replaced', 'video', 2048],
    );

    const { rows } = await db.client.query(
      `SELECT node_type, storage_key, bytes FROM content_items WHERE id = $1`,
      [assetId],
    );
    expect(rows[0].node_type).toBe('ASSET');
    expect(rows[0].storage_key).toBe('storage/replaced');
    expect(Number(rows[0].bytes)).toBe(2048);
  });
});

// ContentItemProgressRepository real-concurrency proof (Task 3 of 7).
// Unlike the races above, this does NOT need the lock-wait-barrier
// pattern (waitUntilBlockedOnLock): `INSERT ... ON CONFLICT (user_id,
// content_item_id) DO UPDATE` is self-serializing via the unique index
// migration 0069 creates, with no cross-table race involved. Each
// statement is its own implicit single-statement transaction, so
// whichever one's UPDATE actually applies first commits and returns
// with whatever state existed at that moment -- a call that wins the
// race can legitimately return a RETURNING row that does not yet
// reflect the other, still-pending call's effect. What is NOT racy is
// the FINAL state once both have settled: recordView's SET list never
// names status/completed_at/first_viewed_at, and markComplete's SET
// list pins completed_at via COALESCE against the existing row, so
// neither possible arrival order can leave the row anywhere but
// COMPLETED with completed_at set exactly once and first_viewed_at
// untouched -- which is what this test asserts against the real,
// settled row, not against either individual call's own return value.
describe('ContentItemProgressRepository: real concurrency (migration 0069)', () => {
  it('a concurrent recordView and markComplete for the same user/topic converge to one COMPLETED row without disturbing first_viewed_at', async () => {
    const db = await freshDb('progress_repo_concurrency');
    const userId = await seedUser(db, 'k');
    const assetId = await seedAsset(db, 'k');

    const pool = new Pool({ connectionString: db.url });
    try {
      const repo = createPgContentItemProgressRepository(pool);

      // Seed sequentially first, capturing the baseline first_viewed_at
      // the race below must not disturb.
      const seeded = await repo.recordView(userId, assetId);
      const baselineFirstViewedAt = seeded.firstViewedAt;

      await Promise.all([repo.recordView(userId, assetId), repo.markComplete(userId, assetId)]);

      const { rows } = await db.client.query(
        `SELECT * FROM content_item_progress WHERE user_id = $1 AND content_item_id = $2`,
        [userId, assetId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('COMPLETED');
      expect(rows[0].completed_at).not.toBeNull();
      expect(rows[0].first_viewed_at).toEqual(baselineFirstViewedAt);
    } finally {
      await pool.end();
    }
  });

  // F3 (Task 8, post-review fix wave): an independent security reviewer
  // empirically reproduced two concurrent *first-time* recordView calls
  // for the same (user, topic) violating
  // content_item_progress_last_viewed_after_first (last_viewed_at >=
  // first_viewed_at) -- whichever call took the ON CONFLICT DO UPDATE
  // branch could write a last_viewed_at earlier than the first_viewed_at
  // the other call's INSERT branch had just set, failing the losing
  // request with a 500 even though the surviving row was otherwise
  // correct. recordView's SET list now uses GREATEST(last_viewed_at,
  // now()) instead of a bare now(), making last_viewed_at monotonic and
  // closing the race. This test is the reproduction: no seeded row, two
  // concurrent first-time calls via Promise.all against the real
  // database for a brand-new (user, topic) pair.
  it('two concurrent first-time recordView calls for a brand-new (user, topic) pair never violate last_viewed_at >= first_viewed_at', async () => {
    const db = await freshDb('progress_repo_first_view_race');
    const userId = await seedUser(db, 'l');
    const assetId = await seedAsset(db, 'l');

    const pool = new Pool({ connectionString: db.url });
    try {
      const repo = createPgContentItemProgressRepository(pool);

      const results = await Promise.all([repo.recordView(userId, assetId), repo.recordView(userId, assetId)]);
      // Neither call may throw -- both results are already asserted
      // above by `await`ing them without a rejection; this just confirms
      // Promise.all settled normally with two values.
      expect(results).toHaveLength(2);

      const { rows } = await db.client.query(
        `SELECT * FROM content_item_progress WHERE user_id = $1 AND content_item_id = $2`,
        [userId, assetId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('IN_PROGRESS');
      expect(rows[0].last_viewed_at.getTime()).toBeGreaterThanOrEqual(rows[0].first_viewed_at.getTime());
    } finally {
      await pool.end();
    }
  });

  // Important Finding 1 (Task 8 fix-wave review, PO-authorized follow-up
  // fix): the same race F3 closed in recordView was still reachable
  // through markComplete's own first-time-call path (two concurrent
  // first-time markComplete calls, or a first-time recordView racing a
  // first-time markComplete, for a brand-new (user, topic) pair) --
  // markComplete's own ON CONFLICT branch still set last_viewed_at to a
  // bare now(). markComplete's last_viewed_at now uses the same
  // GREATEST(...) pattern; status/completed_at are unchanged. This test
  // is the reproduction: no seeded row, two concurrent first-time
  // markComplete calls via Promise.all for a brand-new (user, topic)
  // pair.
  it('two concurrent first-time markComplete calls for a brand-new (user, topic) pair never violate last_viewed_at >= first_viewed_at', async () => {
    const db = await freshDb('progress_repo_first_complete_race');
    const userId = await seedUser(db, 'm');
    const assetId = await seedAsset(db, 'm');

    const pool = new Pool({ connectionString: db.url });
    try {
      const repo = createPgContentItemProgressRepository(pool);

      const results = await Promise.all([repo.markComplete(userId, assetId), repo.markComplete(userId, assetId)]);
      expect(results).toHaveLength(2);

      const { rows } = await db.client.query(
        `SELECT * FROM content_item_progress WHERE user_id = $1 AND content_item_id = $2`,
        [userId, assetId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('COMPLETED');
      expect(rows[0].completed_at).not.toBeNull();
      expect(rows[0].last_viewed_at.getTime()).toBeGreaterThanOrEqual(rows[0].first_viewed_at.getTime());
    } finally {
      await pool.end();
    }
  });
});

// Deterministic, sequential proof of the Product Owner's core invariant
// ("completion never regresses, and completed_at is set once and never
// moves") against the REAL repository SQL -- not the in-memory fake
// (packages/core-cms/src/contentItemProgressRepository.test.ts), and not
// via a timing-dependent race like the concurrency block above. Each
// call here is plain sequential await; nothing is run concurrently. This
// is what the fake-repo tests already prove and what the concurrency
// tests above prove under contention, but neither proves it as a direct,
// non-racy assertion against the real SQL's SET clauses -- e.g. that
// recordView's SET list never reintroduces status/completed_at, or that
// markComplete's COALESCE actually pins completed_at rather than
// overwriting it. Follows this file's sibling fake-repo test's own
// convention (contentItemProgressRepository.test.ts) of a short
// `setTimeout` between calls so a later timestamp would be visibly
// different from an earlier one if the bug existed, rather than merely
// asserting equality that could pass by both calls landing in the same
// tick regardless of correctness.
describe('ContentItemProgressRepository: sequential completion invariants against real Postgres', () => {
  it('recordView after markComplete never regresses status or moves completed_at', async () => {
    const db = await freshDb('progress_repo_seq_complete_then_view');
    const userId = await seedUser(db, 'o');
    const assetId = await seedAsset(db, 'o');

    const pool = new Pool({ connectionString: db.url });
    try {
      const repo = createPgContentItemProgressRepository(pool);

      const completed = await repo.markComplete(userId, assetId);
      expect(completed.status).toBe('COMPLETED');
      expect(completed.completedAt).not.toBeNull();

      await new Promise((resolve) => setTimeout(resolve, 10));

      const viewed = await repo.recordView(userId, assetId);
      expect(viewed.status).toBe('COMPLETED');
      expect(viewed.completedAt).toEqual(completed.completedAt);

      const { rows } = await db.client.query(
        `SELECT status, completed_at FROM content_item_progress WHERE user_id = $1 AND content_item_id = $2`,
        [userId, assetId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('COMPLETED');
      expect(rows[0].completed_at).toEqual(completed.completedAt);
    } finally {
      await pool.end();
    }
  });

  it('a second sequential markComplete call never moves completed_at', async () => {
    const db = await freshDb('progress_repo_seq_complete_twice');
    const userId = await seedUser(db, 'p');
    const assetId = await seedAsset(db, 'p');

    const pool = new Pool({ connectionString: db.url });
    try {
      const repo = createPgContentItemProgressRepository(pool);

      const first = await repo.markComplete(userId, assetId);
      expect(first.status).toBe('COMPLETED');
      expect(first.completedAt).not.toBeNull();

      await new Promise((resolve) => setTimeout(resolve, 10));

      const second = await repo.markComplete(userId, assetId);
      expect(second.status).toBe('COMPLETED');
      expect(second.completedAt).toEqual(first.completedAt);

      const { rows } = await db.client.query(
        `SELECT status, completed_at FROM content_item_progress WHERE user_id = $1 AND content_item_id = $2`,
        [userId, assetId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].status).toBe('COMPLETED');
      expect(rows[0].completed_at).toEqual(first.completedAt);
    } finally {
      await pool.end();
    }
  });
});

describe('ContentItemProgressRepository: listForUser against real Postgres', () => {
  it('returns only this user\'s rows among the given ids, via the real ANY($2::text[]) query', async () => {
    const db = await freshDb('progress_repo_list_for_user');
    const userId = await seedUser(db, 'q');
    const otherUserId = await seedUser(db, 'q2');
    const assetA = await seedAsset(db, 'q_a');
    const assetB = await seedAsset(db, 'q_b');
    const assetNotRequested = await seedAsset(db, 'q_c');

    const pool = new Pool({ connectionString: db.url });
    try {
      const repo = createPgContentItemProgressRepository(pool);
      await repo.markComplete(userId, assetA);
      await repo.recordView(userId, assetB);
      await repo.markComplete(userId, assetNotRequested);
      await repo.markComplete(otherUserId, assetA);

      const rows = await repo.listForUser(userId, [assetA, assetB]);

      expect(rows).toHaveLength(2);
      expect(rows.map((r) => r.contentItemId).sort()).toEqual([assetA, assetB].sort());
      expect(rows.every((r) => r.userId === userId)).toBe(true);
    } finally {
      await pool.end();
    }
  });

  it('returns an empty array for an empty contentItemIds list', async () => {
    const db = await freshDb('progress_repo_list_for_user_empty');
    const userId = await seedUser(db, 'r');
    const assetId = await seedAsset(db, 'r');

    const pool = new Pool({ connectionString: db.url });
    try {
      const repo = createPgContentItemProgressRepository(pool);
      await repo.markComplete(userId, assetId);

      const rows = await repo.listForUser(userId, []);

      expect(rows).toEqual([]);
    } finally {
      await pool.end();
    }
  });
});

// Important Finding 2 (Task 8 fix-wave review): F1 added
// `SET LOCAL lock_timeout = '2s'` around recordView/markComplete's
// upsert, but nothing proved it was actually applied and actually
// propagated a real Postgres lock-timeout violation to the caller
// (rather than, say, hanging indefinitely or being silently swallowed
// by withLockBoundedTransaction's catch/rethrow). This test holds a
// conflicting `FOR UPDATE` lock on the referenced content_items row
// from one connection (uncommitted), then calls recordView from a
// completely separate connection (the repository's own, acquired
// internally via pool.connect()) and asserts it rejects with Postgres
// error code 55P03 (lock_timeout) within a bounded, generous window --
// proving the 2s timeout is real and reaches the caller, not just
// present in the SQL text, and that the wait is bounded rather than
// indefinite.
describe('ContentItemProgressRepository: F1 lock_timeout actually applies and propagates', () => {
  it('recordView rejects with 55P03 within a bounded window when the content_items row is already locked FOR UPDATE elsewhere', async () => {
    const db = await freshDb('progress_repo_lock_timeout');
    const userId = await seedUser(db, 'n');
    const assetId = await seedAsset(db, 'n');

    const pool = new Pool({ connectionString: db.url });
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      // Takes a conflicting row lock on content_items(id) and never
      // commits for the duration of this test -- FOR UPDATE conflicts
      // with the FOR SHARE migration 0069's trigger takes, so the
      // repository call below is guaranteed to contend for the same row.
      await holder.query(`SELECT 1 FROM content_items WHERE id = $1 FOR UPDATE`, [assetId]);

      const repo = createPgContentItemProgressRepository(pool);

      const startedAt = Date.now();
      let caught: unknown;
      try {
        await repo.recordView(userId, assetId);
      } catch (error) {
        caught = error;
      }
      const elapsedMs = Date.now() - startedAt;

      expect(caught).toMatchObject({ code: '55P03' });
      // Bounded, not hanging indefinitely: well above a near-zero (i.e.
      // the timeout actually elapsed, this didn't fail for some other
      // reason) and well below a sane upper bound (i.e. nothing is
      // waiting past the 2s lock_timeout plus generous scheduling
      // slack).
      expect(elapsedMs).toBeGreaterThan(1000);
      expect(elapsedMs).toBeLessThan(5000);

      // No row should have been committed by the failed call.
      const { rows } = await db.client.query(
        `SELECT 1 FROM content_item_progress WHERE user_id = $1 AND content_item_id = $2`,
        [userId, assetId],
      );
      expect(rows).toHaveLength(0);
    } finally {
      await holder.query('ROLLBACK').catch(() => undefined);
      holder.release();
      await pool.end();
    }
  }, 10_000);
});

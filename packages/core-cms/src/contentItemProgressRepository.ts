import type { SqlClient } from './contentItemRepository';
import type { SqlPool } from './contentReplacementTransaction';
import type { ContentItemProgress } from './types';

// Read/write side of content_item_progress (migration 0069, Learning
// Progress Task 3). Mirrors contentItemRepository.ts's convention of a
// small, table-backed repository against the shared `SqlClient`
// interface, reusing that same interface (not redefining it) per
// contentReplacementTransaction.ts's own import style.
//
// Both methods are plain upserts (`INSERT ... ON CONFLICT (user_id,
// content_item_id) DO UPDATE`) against the unique index migration 0069
// creates -- there is no separate "does a row already exist" read
// before writing. recordView's SET list never names status/
// completed_at/first_viewed_at, so a second (or concurrent) call can
// never regress a COMPLETED row back to IN_PROGRESS or move
// completed_at/first_viewed_at -- that invariant is structural (visible
// in the column list below), not a WHERE guard. markComplete's SET list
// pins completed_at via COALESCE against the existing row, so a second
// (or concurrent) call is idempotent: completed_at is set once and never
// moves again.
//
// F1 (Task 8, post-review fix wave): both upserts fire migration 0069's
// enforce_content_item_progress_targets_asset trigger, which takes a
// `FOR SHARE` lock on the referenced content_items row. Against a small
// pool (apps/web/src/server/db.ts, max 5) with no bound on that wait, one
// stalled admin transaction holding the row could stall all customer
// traffic sharing the pool. Each upsert now runs inside its own explicit
// transaction with `SET LOCAL lock_timeout = '2s'` set first, so the
// write fails fast (Postgres error code 55P03) instead of blocking
// indefinitely -- the error propagates to the caller unchanged (no
// swallow, no retry). This needs a pinned connection held across
// BEGIN/SET LOCAL/upsert/COMMIT, which the single-statement `SqlClient`
// interface can't express, so both methods now take the broader
// `SqlPool` shape (imported from contentReplacementTransaction.ts,
// which already defines and exports it, rather than redefining an
// equivalent interface here) and acquire/release a pinned connection the
// same way that file's publishReplacementTransaction() does.
//
// F3 (Task 8, post-review fix wave, later extended to markComplete):
// both methods' `last_viewed_at` SET-list entry uses
// `GREATEST("content_item_progress"."last_viewed_at", now())` instead
// of a bare `now()`, so two concurrent first-time upserts for the same
// brand-new (user, topic) pair can never have the ON CONFLICT branch
// write a last_viewed_at earlier than the other call's INSERT branch
// just set as first_viewed_at -- which would otherwise violate
// content_item_progress_last_viewed_after_first (last_viewed_at >=
// first_viewed_at). This also makes last_viewed_at monotonic (never
// moves backwards) as a side benefit. Originally applied to recordView
// only; a follow-up review found the identical race reachable through
// markComplete's own first-time-call path (e.g. two concurrent
// first-time markComplete calls, or a first-time recordView racing a
// first-time markComplete), so the same change was applied there too --
// nothing else in markComplete's SET list changed: `status` and
// `completed_at`'s COALESCE pinning are exactly as before.

export interface ContentItemProgressRepository {
  /**
   * Records that `userId` viewed `contentItemId`'s topic, creating an
   * `IN_PROGRESS` row on first call. On any later call -- including one
   * racing a concurrent `markComplete` for the same pair -- only
   * `last_viewed_at`/`updated_at` advance; an existing `COMPLETED`
   * status and its `completed_at` are left untouched.
   */
  recordView(userId: string, contentItemId: string): Promise<ContentItemProgress>;

  /**
   * Marks `userId`'s progress on `contentItemId`'s topic `COMPLETED`,
   * creating the row directly as `COMPLETED` if none exists yet.
   * Idempotent: a second (or concurrent) call never moves `completed_at`
   * once set.
   */
  markComplete(userId: string, contentItemId: string): Promise<ContentItemProgress>;

  /**
   * `userId`'s progress rows among `contentItemIds` only — the read side
   * the plan's "future read API" note described: a plain filtered read,
   * never a stored or computed percentage. Callers aggregate (counts,
   * percentages, per-lesson completion) over the returned rows
   * themselves. Returns `[]` for an empty `contentItemIds` (never "every
   * row for this user").
   */
  listForUser(userId: string, contentItemIds: readonly string[]): Promise<ContentItemProgress[]>;
}

interface ContentItemProgressRow {
  id: string;
  user_id: string;
  content_item_id: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  first_viewed_at: Date;
  last_viewed_at: Date;
  completed_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function toContentItemProgress(row: ContentItemProgressRow): ContentItemProgress {
  return {
    id: row.id,
    userId: row.user_id,
    contentItemId: row.content_item_id,
    status: row.status,
    firstViewedAt: row.first_viewed_at,
    lastViewedAt: row.last_viewed_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Runs `run` against a pinned connection inside a transaction with a
 * bounded `lock_timeout`, mirroring contentReplacementTransaction.ts's
 * publishReplacementTransaction() acquire/BEGIN/COMMIT-or-ROLLBACK/
 * release shape. `SET LOCAL` scopes the timeout to this transaction only
 * -- it never leaks onto the pinned connection after release.
 */
async function withLockBoundedTransaction<T>(pool: SqlPool, run: (client: SqlClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(`SET LOCAL lock_timeout = '2s'`);
    const result = await run(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    // Best-effort rollback: if this throws too, the original error (e.g.
    // the 55P03 lock_timeout violation) is the one worth surfacing.
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

export function createPgContentItemProgressRepository(sql: SqlPool): ContentItemProgressRepository {
  return {
    async recordView(userId, contentItemId) {
      return withLockBoundedTransaction(sql, async (client) => {
        const { rows } = await client.query(
          `INSERT INTO "content_item_progress"
               ("id", "user_id", "content_item_id", "status", "first_viewed_at", "last_viewed_at", "completed_at", "created_at", "updated_at")
           VALUES
               (gen_random_uuid()::text, $1, $2, 'IN_PROGRESS', now(), now(), NULL, now(), now())
           ON CONFLICT ("user_id", "content_item_id") DO UPDATE SET
               "last_viewed_at" = GREATEST("content_item_progress"."last_viewed_at", now()),
               "updated_at" = now()
           RETURNING *`,
          [userId, contentItemId],
        );
        return toContentItemProgress(rows[0] as ContentItemProgressRow);
      });
    },

    async markComplete(userId, contentItemId) {
      return withLockBoundedTransaction(sql, async (client) => {
        const { rows } = await client.query(
          `INSERT INTO "content_item_progress"
               ("id", "user_id", "content_item_id", "status", "first_viewed_at", "last_viewed_at", "completed_at", "created_at", "updated_at")
           VALUES
               (gen_random_uuid()::text, $1, $2, 'COMPLETED', now(), now(), now(), now(), now())
           ON CONFLICT ("user_id", "content_item_id") DO UPDATE SET
               "status" = 'COMPLETED',
               "last_viewed_at" = GREATEST("content_item_progress"."last_viewed_at", now()),
               "completed_at" = COALESCE("content_item_progress"."completed_at", now()),
               "updated_at" = now()
           RETURNING *`,
          [userId, contentItemId],
        );
        return toContentItemProgress(rows[0] as ContentItemProgressRow);
      });
    },

    async listForUser(userId, contentItemIds) {
      if (contentItemIds.length === 0) return [];
      const { rows } = await sql.query(
        `SELECT * FROM "content_item_progress" WHERE "user_id" = $1 AND "content_item_id" = ANY($2::text[])`,
        [userId, contentItemIds],
      );
      return (rows as ContentItemProgressRow[]).map(toContentItemProgress);
    },
  };
}

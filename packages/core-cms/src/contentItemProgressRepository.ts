import type { SqlClient } from './contentItemRepository';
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

export function createPgContentItemProgressRepository(sql: SqlClient): ContentItemProgressRepository {
  return {
    async recordView(userId, contentItemId) {
      const { rows } = await sql.query(
        `INSERT INTO "content_item_progress"
             ("id", "user_id", "content_item_id", "status", "first_viewed_at", "last_viewed_at", "completed_at", "created_at", "updated_at")
         VALUES
             (gen_random_uuid()::text, $1, $2, 'IN_PROGRESS', now(), now(), NULL, now(), now())
         ON CONFLICT ("user_id", "content_item_id") DO UPDATE SET
             "last_viewed_at" = now(),
             "updated_at" = now()
         RETURNING *`,
        [userId, contentItemId],
      );
      return toContentItemProgress(rows[0] as ContentItemProgressRow);
    },

    async markComplete(userId, contentItemId) {
      const { rows } = await sql.query(
        `INSERT INTO "content_item_progress"
             ("id", "user_id", "content_item_id", "status", "first_viewed_at", "last_viewed_at", "completed_at", "created_at", "updated_at")
         VALUES
             (gen_random_uuid()::text, $1, $2, 'COMPLETED', now(), now(), now(), now(), now())
         ON CONFLICT ("user_id", "content_item_id") DO UPDATE SET
             "status" = 'COMPLETED',
             "last_viewed_at" = now(),
             "completed_at" = COALESCE("content_item_progress"."completed_at", now()),
             "updated_at" = now()
         RETURNING *`,
        [userId, contentItemId],
      );
      return toContentItemProgress(rows[0] as ContentItemProgressRow);
    },
  };
}

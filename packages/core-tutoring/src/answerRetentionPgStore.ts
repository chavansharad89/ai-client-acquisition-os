import type { AnswerRedactionStore } from './answerRetention';
import type { SqlClient } from './accountingRepository';

// PostgreSQL wiring for answer-content retention.
// -----------------------------------------------------------------------
// Same `WITH ... FOR UPDATE SKIP LOCKED ... UPDATE ... FROM` shape as
// `packages/core-payments/src/webhookPgStore.ts`'s `createRedactionStore`:
// the CTE bounds the statement to `limit` rows (so a long-untended
// backlog cannot hold a lock across the path every request acceptance
// takes) and `FOR UPDATE SKIP LOCKED` lets two concurrent runs divide the
// eligible rows between them instead of blocking on each other.
//
// The guard differs from the webhook precedent on purpose: this UPDATE
// must only ever touch a row that is `COMPLETED` with answer content
// still present. `ACCEPTED`/`PROCESSING` rows are in flight and must
// never be touched here (see `answerRetention.ts`'s header comment);
// `FAILED` rows never had content; `REFUSED` rows already have
// `answer_text`/`citations` null from `reconcileTutoringRequest`'s own
// refusal path, so `answer_text IS NOT NULL` already excludes them --
// there is no separate case to special-case for either.
// -----------------------------------------------------------------------

export function createAnswerRedactionStore(sql: SqlClient): AnswerRedactionStore {
  return {
    async redactBatch(cutoff, limit, now) {
      const result = await sql.query(
        `WITH due AS (
           SELECT id
             FROM tutoring_requests
            WHERE status = 'COMPLETED'
              AND answer_text IS NOT NULL
              AND content_redacted_at IS NULL
              AND accepted_at <= $1
            ORDER BY accepted_at
            LIMIT $2
            FOR UPDATE SKIP LOCKED
         )
         UPDATE tutoring_requests AS t
            SET answer_text = NULL,
                citations = NULL,
                content_redacted_at = $3,
                updated_at = $3
           FROM due
          WHERE t.id = due.id`,
        [cutoff, limit, now],
      );
      return result.rowCount ?? 0;
    },
  };
}

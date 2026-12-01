// Stage 3, Task 4, Phase 1 (CMS-PO-018-STAGE3-AUTH-001): the persistence
// interfaces and Postgres-backed read/idempotent-create methods for the
// schema migration 0072 creates, per the approved design in
// `requirement/CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md`.
//
// Deliberately NOT included here: any method that performs the atomic
// accept/replay-classify/count/reserve sequence (Phase 3), budget
// reservation or reconciliation (Phase 4), or route wiring (Phase 5) —
// this interface is schema access only. `SqlClient` is this package's
// own small, locally-scoped interface, matching every other package's
// convention in this repository (e.g.
// packages/core-cms/src/contentItemRepository.ts) rather than a shared
// one, so this repository can be exercised against a real `pg.Pool`, a
// `pg.PoolClient` inside a transaction (Phase 3/4), or a test fake.
// -----------------------------------------------------------------------

export interface SqlClient {
  query(
    sql: string,
    params?: readonly unknown[],
  ): Promise<{ rows: unknown[]; rowCount: number | null }>;
}

export type TutoringRequestStatus = 'ACCEPTED' | 'PROCESSING' | 'COMPLETED' | 'REFUSED' | 'FAILED';
export type TutoringRequestDisposition = 'ANSWER' | 'PARTIAL_ANSWER' | 'REFUSE';
export type MonthlyBudgetLedgerStatus = 'OPEN' | 'SUSPENDED' | 'CLOSED';

// Task 6D-B (CMS-PO-018-STAGE3-TASK6D-GENERATION-001, Decision 4A): mirrors
// `generation.ts`'s `Citation` shape exactly (text-source, bound to the
// exact source version — no `page`), so `reconcileTutoringRequest`'s
// callers (the ask-route) can pass a pipeline `Citation[]` directly as
// this JSONB column's value with no conversion. Stored as plain JSONB;
// no schema/migration change is needed for this shape change.
export interface PersistedCitation {
  readonly documentId: string;
  readonly sourceVersion: string;
  readonly chunkIndex: number;
  readonly headingPath: readonly string[];
}

/** The permanent audit/idempotency/financial record for one accepted request, as read back from `tutoring_requests`. `answerText`/`citations` are independently nullable from every other field — the ONLY columns the approved 30-day content-retention narrowing job may ever clear. */
export interface PersistedTutoringRequest {
  readonly id: string;
  readonly idempotencyKeyDigest: string;
  readonly keyVersion: number;
  readonly userId: string;
  readonly productId: string;
  readonly topicId: string;
  readonly acceptedAt: Date;
  /** 'YYYY-MM-DD', Asia/Kolkata calendar date at acceptance. */
  readonly acceptedDateIst: string;
  /** 'YYYY-MM', Asia/Kolkata calendar month at acceptance — the acceptance-month this request's cost belongs to, per Stage 3 Architecture Decision 2, regardless of when it is later reconciled. */
  readonly acceptedMonthIst: string;
  readonly status: TutoringRequestStatus;
  readonly payloadFingerprint: string;
  readonly disposition: TutoringRequestDisposition | null;
  readonly answerText: string | null;
  readonly citations: readonly PersistedCitation[] | null;
  readonly refusalReason: string | null;
  readonly estimatedCostPaise: number;
  readonly actualCostPaise: number | null;
  readonly reconciledAt: Date | null;
  readonly contentRedactedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface MonthlyBudgetLedgerRow {
  readonly monthIst: string;
  readonly reservedPaise: number;
  readonly reconciledPaise: number;
  readonly ceilingPaise: number;
  readonly status: MonthlyBudgetLedgerStatus;
  readonly updatedAt: Date;
}

export interface TutoringAccountingRepository {
  /**
   * The exact digest a caller has already computed for one candidate
   * `key_version` (see `idempotencyDigest.ts`'s `candidateDigestsForLookup`)
   * — this method never computes or chooses a digest itself, and never
   * tries more than the one `(userId, idempotencyKeyDigest)` pair given.
   * Trying multiple key-version candidates across a rotation-overlap
   * window is the caller's responsibility (Phase 3), by calling this
   * once per candidate until one matches or all are exhausted.
   */
  findRequestByUserAndKeyDigest(
    userId: string,
    idempotencyKeyDigest: string,
  ): Promise<PersistedTutoringRequest | null>;

  /** The current count for `(userId, dateIst)`, or `0` if no row exists yet (never `null` — an absent row means zero accepted questions that day, not an unknown state). */
  findDailyQuestionCount(userId: string, dateIst: string): Promise<number>;

  /** The current month's ledger row, or `null` if it has not been created yet (Phase 4's lazy-creation path, not this method's job). */
  findMonthlyBudgetLedger(monthIst: string): Promise<MonthlyBudgetLedgerRow | null>;

  /**
   * Idempotently ensures a `monthly_budget_ledger` row exists for
   * `monthIst`, created with `ceilingPaise` if absent
   * (`INSERT ... ON CONFLICT (month_ist) DO NOTHING`). Performs no
   * reservation of its own — concurrent callers racing to create the
   * same month's row both succeed harmlessly, per the Gate A revision's
   * own analysis of this exact race. Phase 4 builds the actual
   * reservation statement on top of this.
   */
  ensureMonthlyBudgetLedgerExists(monthIst: string, ceilingPaise: number): Promise<void>;
}

interface RawTutoringRequestRow {
  id: string;
  idempotency_key_digest: string;
  key_version: number;
  user_id: string;
  product_id: string;
  topic_id: string;
  accepted_at: Date;
  accepted_date_ist: Date | string;
  accepted_month_ist: string;
  status: string;
  payload_fingerprint: string;
  disposition: string | null;
  answer_text: string | null;
  citations: unknown;
  refusal_reason: string | null;
  estimated_cost_paise: number;
  actual_cost_paise: number | null;
  reconciled_at: Date | null;
  content_redacted_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

const REQUEST_COLUMNS = `id, idempotency_key_digest, key_version, user_id, product_id, topic_id,
       accepted_at, accepted_date_ist, accepted_month_ist, status, payload_fingerprint,
       disposition, answer_text, citations, refusal_reason, estimated_cost_paise,
       actual_cost_paise, reconciled_at, content_redacted_at, created_at, updated_at`;

export function createPgTutoringAccountingRepository(sql: SqlClient): TutoringAccountingRepository {
  return {
    async findRequestByUserAndKeyDigest(userId, idempotencyKeyDigest) {
      const { rows } = await sql.query(
        `SELECT ${REQUEST_COLUMNS} FROM tutoring_requests WHERE user_id = $1 AND idempotency_key_digest = $2`,
        [userId, idempotencyKeyDigest],
      );
      return rows[0] ? mapRequestRow(rows[0] as RawTutoringRequestRow) : null;
    },

    async findDailyQuestionCount(userId, dateIst) {
      const { rows } = await sql.query(
        `SELECT accepted_count FROM daily_question_counts WHERE user_id = $1 AND date_ist = $2`,
        [userId, dateIst],
      );
      const row = rows[0] as { accepted_count: number } | undefined;
      return row ? Number(row.accepted_count) : 0;
    },

    async findMonthlyBudgetLedger(monthIst) {
      const { rows } = await sql.query(
        `SELECT month_ist, reserved_paise, reconciled_paise, ceiling_paise, status, updated_at
           FROM monthly_budget_ledger WHERE month_ist = $1`,
        [monthIst],
      );
      return rows[0] ? mapLedgerRow(rows[0] as RawLedgerRow) : null;
    },

    async ensureMonthlyBudgetLedgerExists(monthIst, ceilingPaise) {
      await sql.query(
        `INSERT INTO monthly_budget_ledger (month_ist, ceiling_paise) VALUES ($1, $2)
         ON CONFLICT (month_ist) DO NOTHING`,
        [monthIst, ceilingPaise],
      );
    },
  };
}

interface RawLedgerRow {
  month_ist: string;
  reserved_paise: number;
  reconciled_paise: number;
  ceiling_paise: number;
  status: string;
  updated_at: Date;
}

function mapLedgerRow(row: RawLedgerRow): MonthlyBudgetLedgerRow {
  return {
    monthIst: row.month_ist,
    reservedPaise: Number(row.reserved_paise),
    reconciledPaise: Number(row.reconciled_paise),
    ceilingPaise: Number(row.ceiling_paise),
    status: row.status as MonthlyBudgetLedgerStatus,
    updatedAt: row.updated_at,
  };
}

function mapRequestRow(row: RawTutoringRequestRow): PersistedTutoringRequest {
  return {
    id: row.id,
    idempotencyKeyDigest: row.idempotency_key_digest,
    keyVersion: Number(row.key_version),
    userId: row.user_id,
    productId: row.product_id,
    topicId: row.topic_id,
    acceptedAt: row.accepted_at,
    acceptedDateIst:
      row.accepted_date_ist instanceof Date
        ? row.accepted_date_ist.toISOString().slice(0, 10)
        : row.accepted_date_ist,
    acceptedMonthIst: row.accepted_month_ist,
    status: row.status as TutoringRequestStatus,
    payloadFingerprint: row.payload_fingerprint,
    disposition: row.disposition as TutoringRequestDisposition | null,
    answerText: row.answer_text,
    citations: row.citations === null ? null : (row.citations as readonly PersistedCitation[]),
    refusalReason: row.refusal_reason,
    estimatedCostPaise: Number(row.estimated_cost_paise),
    actualCostPaise: row.actual_cost_paise === null ? null : Number(row.actual_cost_paise),
    reconciledAt: row.reconciled_at,
    contentRedactedAt: row.content_redacted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

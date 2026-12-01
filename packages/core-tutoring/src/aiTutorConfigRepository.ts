import { randomUUID } from 'node:crypto';

// CMS-PO-021 v1.6 §6b (Stage 1: AI Tutor configuration persistence,
// ADMINISTRATIVE RECORDS ONLY). Read/write side of
// ai_tutor_config_versions (migration 0075).
// -----------------------------------------------------------------------
// Mirrors this repository's existing convention for a small,
// table-backed repository with its own locally-defined SqlClient
// interface (packages/core-cms/src/planDisplayNameRepository.ts;
// packages/core-subscriptions/src/subscriptionPeriodRepository.ts) --
// not @acos/db, not Prisma Client. No existing table of this shape in
// this repository is queried through Prisma's generated client; this
// one is no exception.
//
// APPEND-ONLY, BY DESIGN: there is no `update`/`delete` method on
// AiTutorConfigVersionRepository, and none is ever authorized to be
// added under Stage 1 (CMS-PO-021 §6b.2/§6b.4). The database-level
// triggers in migration 0075 are the actual enforcement; this
// repository's interface simply never offers a way to attempt the
// operations those triggers would reject.
//
// NO "CURRENT VERSION" CONCEPT: there is no `getCurrent`/
// `findActiveVersion` method, and `list`/`findById` never label any
// record as current or active. Every record is an inert,
// equally-weighted administrative entry (§6b.2).
//
// `CreateAiTutorConfigVersionInput`'s three mandatory numeric fields
// are typed as their exact literal values (50, 50_000, 300), and its
// three explicitly-permitted-unresolved fields are typed as literal
// `null` -- not merely `number`/`string | null`. This makes it a
// COMPILE-TIME error for any caller to construct this input with an
// unapproved value or a non-null value for an unresolved field; the
// runtime validation in aiTutorConfigValidation.ts is what actually
// narrows an arbitrary HTTP request body down to this literal shape
// before this repository ever sees it. `createdBy` is deliberately the
// one field this input requires as a plain string -- the caller (the
// API route) is responsible for sourcing it from the authenticated
// session, never from the request body; this repository has no way to
// know where its caller got that value, and does not attempt to.
// -----------------------------------------------------------------------

export interface SqlClient {
  query(
    sql: string,
    params?: readonly unknown[],
  ): Promise<{ rows: unknown[]; rowCount: number | null }>;
}

export interface AiTutorConfigVersion {
  readonly id: string;
  readonly dailyAcceptedRequestLimit: number;
  readonly monthlyBudgetPaise: number;
  readonly maxOutputTokens: number;
  readonly geminiModel: string | null;
  readonly fxRate: number | null;
  readonly fxRateUpdatedAt: Date | null;
  readonly perRequestReservationPaise: number | null;
  readonly createdBy: string;
  readonly createdAt: Date;
}

export interface CreateAiTutorConfigVersionInput {
  readonly dailyAcceptedRequestLimit: 50;
  readonly monthlyBudgetPaise: 50_000;
  readonly maxOutputTokens: 300;
  readonly geminiModel: null;
  readonly fxRate: null;
  readonly fxRateUpdatedAt: null;
  readonly perRequestReservationPaise: null;
  readonly createdBy: string;
}

export interface ListAiTutorConfigVersionsOptions {
  /** Defaults to 50 if omitted. Bounded to a sane maximum (200) regardless of what is requested. */
  readonly limit?: number;
  /** Keyset pagination cursor: return records strictly older than this (createdAt, id) pair. */
  readonly before?: { readonly createdAt: Date; readonly id: string };
}

export interface AiTutorConfigVersionRepository {
  /** Inserts one new, permanent configuration-version record. Never updates or deletes any existing record. */
  create(input: CreateAiTutorConfigVersionInput): Promise<AiTutorConfigVersion>;
  /**
   * Administrative history only -- ordered newest-first by
   * (created_at, id), both descending for a stable tiebreak. Never
   * labels any record as current or active, and never infers one from
   * position in this list (§6b.2).
   */
  list(options?: ListAiTutorConfigVersionsOptions): Promise<readonly AiTutorConfigVersion[]>;
  findById(id: string): Promise<AiTutorConfigVersion | null>;
}

interface AiTutorConfigVersionRow {
  id: string;
  daily_accepted_request_limit: number;
  monthly_budget_paise: number;
  max_output_tokens: number;
  gemini_model: string | null;
  fx_rate: number | null;
  fx_rate_updated_at: Date | null;
  per_request_reservation_paise: number | null;
  created_by: string;
  created_at: Date;
}

const COLUMNS = `id, daily_accepted_request_limit, monthly_budget_paise, max_output_tokens,
       gemini_model, fx_rate, fx_rate_updated_at, per_request_reservation_paise,
       created_by, created_at`;

function toAiTutorConfigVersion(row: AiTutorConfigVersionRow): AiTutorConfigVersion {
  return {
    id: row.id,
    dailyAcceptedRequestLimit: Number(row.daily_accepted_request_limit),
    monthlyBudgetPaise: Number(row.monthly_budget_paise),
    maxOutputTokens: Number(row.max_output_tokens),
    geminiModel: row.gemini_model,
    fxRate: row.fx_rate === null ? null : Number(row.fx_rate),
    fxRateUpdatedAt: row.fx_rate_updated_at,
    perRequestReservationPaise:
      row.per_request_reservation_paise === null ? null : Number(row.per_request_reservation_paise),
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 200;

export function createPgAiTutorConfigVersionRepository(sql: SqlClient): AiTutorConfigVersionRepository {
  return {
    async create(input) {
      const id = randomUUID();
      const { rows } = await sql.query(
        `INSERT INTO ai_tutor_config_versions
           (id, daily_accepted_request_limit, monthly_budget_paise, max_output_tokens,
            gemini_model, fx_rate, fx_rate_updated_at, per_request_reservation_paise, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING ${COLUMNS}`,
        [
          id,
          input.dailyAcceptedRequestLimit,
          input.monthlyBudgetPaise,
          input.maxOutputTokens,
          input.geminiModel,
          input.fxRate,
          input.fxRateUpdatedAt,
          input.perRequestReservationPaise,
          input.createdBy,
        ],
      );
      return toAiTutorConfigVersion(rows[0] as AiTutorConfigVersionRow);
    },

    async list(options) {
      const limit = Math.min(Math.max(1, options?.limit ?? DEFAULT_LIST_LIMIT), MAX_LIST_LIMIT);
      if (options?.before) {
        const { rows } = await sql.query(
          `SELECT ${COLUMNS} FROM ai_tutor_config_versions
            WHERE (created_at, id) < ($1, $2)
            ORDER BY created_at DESC, id DESC
            LIMIT $3`,
          [options.before.createdAt, options.before.id, limit],
        );
        return (rows as AiTutorConfigVersionRow[]).map(toAiTutorConfigVersion);
      }
      const { rows } = await sql.query(
        `SELECT ${COLUMNS} FROM ai_tutor_config_versions
          ORDER BY created_at DESC, id DESC
          LIMIT $1`,
        [limit],
      );
      return (rows as AiTutorConfigVersionRow[]).map(toAiTutorConfigVersion);
    },

    async findById(id) {
      const { rows } = await sql.query(`SELECT ${COLUMNS} FROM ai_tutor_config_versions WHERE id = $1`, [id]);
      const row = rows[0] as AiTutorConfigVersionRow | undefined;
      return row ? toAiTutorConfigVersion(row) : null;
    },
  };
}

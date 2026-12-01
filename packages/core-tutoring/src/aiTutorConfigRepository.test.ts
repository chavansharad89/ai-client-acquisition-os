import { describe, expect, it } from 'vitest';

import { createPgAiTutorConfigVersionRepository, type CreateAiTutorConfigVersionInput, type SqlClient } from './aiTutorConfigRepository';

// Fake-pool unit tests, mirroring acceptanceTransaction.test.ts's own
// convention: these prove the repository's query-construction logic
// (what SQL it issues, how it maps rows back), not real PostgreSQL
// behavior (the append-only triggers, the CHECK constraints, and real
// concurrency are covered only by the real-PostgreSQL integration
// suite, tests/integration/ai-tutor-config.integration.test.ts).

interface FakeRow {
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

function fakeSql(rows: FakeRow[] = []): SqlClient {
  let nextCreatedAt = 0;
  return {
    async query(sql, params = []) {
      if (sql.includes('INSERT INTO ai_tutor_config_versions')) {
        const row: FakeRow = {
          id: params[0] as string,
          daily_accepted_request_limit: params[1] as number,
          monthly_budget_paise: params[2] as number,
          max_output_tokens: params[3] as number,
          gemini_model: params[4] as string | null,
          fx_rate: params[5] as number | null,
          fx_rate_updated_at: params[6] as Date | null,
          per_request_reservation_paise: params[7] as number | null,
          created_by: params[8] as string,
          created_at: new Date(nextCreatedAt++),
        };
        rows.push(row);
        return { rows: [row], rowCount: 1 };
      }
      if (sql.includes('WHERE id = $1')) {
        const match = rows.find((r) => r.id === params[0]);
        return { rows: match ? [match] : [], rowCount: match ? 1 : 0 };
      }
      if (sql.includes('WHERE (created_at, id) < ($1, $2)')) {
        const [beforeCreatedAt, beforeId, limit] = params as [Date, string, number];
        const sorted = [...rows].sort((a, b) => b.created_at.getTime() - a.created_at.getTime() || (a.id < b.id ? 1 : -1));
        const filtered = sorted.filter(
          (r) => r.created_at.getTime() < beforeCreatedAt.getTime() || (r.created_at.getTime() === beforeCreatedAt.getTime() && r.id < beforeId),
        );
        return { rows: filtered.slice(0, limit), rowCount: null };
      }
      if (sql.includes('SELECT') && sql.includes('ORDER BY created_at DESC')) {
        const [limit] = params as [number];
        const sorted = [...rows].sort((a, b) => b.created_at.getTime() - a.created_at.getTime() || (a.id < b.id ? 1 : -1));
        return { rows: sorted.slice(0, limit), rowCount: null };
      }
      throw new Error(`fakeSql: unrecognized query: ${sql}`);
    },
  };
}

const VALID_INPUT: CreateAiTutorConfigVersionInput = {
  dailyAcceptedRequestLimit: 50,
  monthlyBudgetPaise: 50_000,
  maxOutputTokens: 300,
  geminiModel: null,
  fxRate: null,
  fxRateUpdatedAt: null,
  perRequestReservationPaise: null,
  createdBy: 'admin-user-1',
};

describe('createPgAiTutorConfigVersionRepository — create', () => {
  it('inserts a record with a generated id and the exact given values', async () => {
    const repo = createPgAiTutorConfigVersionRepository(fakeSql());
    const record = await repo.create(VALID_INPUT);
    expect(record.id).toBeTruthy();
    expect(record.dailyAcceptedRequestLimit).toBe(50);
    expect(record.monthlyBudgetPaise).toBe(50_000);
    expect(record.maxOutputTokens).toBe(300);
    expect(record.geminiModel).toBeNull();
    expect(record.fxRate).toBeNull();
    expect(record.fxRateUpdatedAt).toBeNull();
    expect(record.perRequestReservationPaise).toBeNull();
    expect(record.createdBy).toBe('admin-user-1');
    expect(record.createdAt).toBeInstanceOf(Date);
  });

  it('two calls produce two records with distinct generated ids', async () => {
    const rows: FakeRow[] = [];
    const repo = createPgAiTutorConfigVersionRepository(fakeSql(rows));
    const a = await repo.create(VALID_INPUT);
    const b = await repo.create(VALID_INPUT);
    expect(a.id).not.toBe(b.id);
    expect(rows).toHaveLength(2);
  });
});

describe('createPgAiTutorConfigVersionRepository — findById', () => {
  it('returns the matching record', async () => {
    const repo = createPgAiTutorConfigVersionRepository(fakeSql());
    const created = await repo.create(VALID_INPUT);
    const found = await repo.findById(created.id);
    expect(found).toEqual(created);
  });

  it('returns null for an unknown id', async () => {
    const repo = createPgAiTutorConfigVersionRepository(fakeSql());
    const found = await repo.findById('nonexistent-id');
    expect(found).toBeNull();
  });
});

describe('createPgAiTutorConfigVersionRepository — list', () => {
  it('returns every created record, newest first, with no record labeled current or active', async () => {
    const repo = createPgAiTutorConfigVersionRepository(fakeSql());
    const a = await repo.create(VALID_INPUT);
    const b = await repo.create(VALID_INPUT);
    const list = await repo.list();
    expect(list).toHaveLength(2);
    expect(list[0]!.id).toBe(b.id);
    expect(list[1]!.id).toBe(a.id);
    for (const record of list) {
      expect(record).not.toHaveProperty('isCurrent');
      expect(record).not.toHaveProperty('isActive');
    }
  });

  it('respects an explicit limit', async () => {
    const repo = createPgAiTutorConfigVersionRepository(fakeSql());
    await repo.create(VALID_INPUT);
    await repo.create(VALID_INPUT);
    await repo.create(VALID_INPUT);
    const list = await repo.list({ limit: 2 });
    expect(list).toHaveLength(2);
  });

  it('paginates via the before cursor', async () => {
    const repo = createPgAiTutorConfigVersionRepository(fakeSql());
    const a = await repo.create(VALID_INPUT);
    const b = await repo.create(VALID_INPUT);
    await repo.create(VALID_INPUT);
    const firstPage = await repo.list({ limit: 1 });
    expect(firstPage).toHaveLength(1);
    const secondPage = await repo.list({ limit: 1, before: { createdAt: firstPage[0]!.createdAt, id: firstPage[0]!.id } });
    expect(secondPage).toHaveLength(1);
    expect(secondPage[0]!.id).toBe(b.id);
    const thirdPage = await repo.list({ limit: 1, before: { createdAt: secondPage[0]!.createdAt, id: secondPage[0]!.id } });
    expect(thirdPage[0]!.id).toBe(a.id);
  });
});

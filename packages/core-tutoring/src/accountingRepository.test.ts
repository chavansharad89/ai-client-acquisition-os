import { describe, expect, it } from 'vitest';

import { createPgTutoringAccountingRepository, type SqlClient } from './accountingRepository';

// A minimal fake SqlClient recognizing only the exact statements this
// repository issues (Phase 1 scope: simple reads + one idempotent
// insert, never the atomic accept/reserve/reconcile sequence Phase 3/4
// build later). Not a general-purpose SQL engine -- this proves the
// repository maps rows correctly and issues the right lookup keys, not
// Postgres's own constraint/locking behavior, which is Gate B's job
// against a real database.
function fakeSql(): SqlClient & {
  requests: Map<string, Record<string, unknown>>;
  dailyCounts: Map<string, number>;
  ledgers: Map<string, Record<string, unknown>>;
} {
  const requests = new Map<string, Record<string, unknown>>();
  const dailyCounts = new Map<string, number>();
  const ledgers = new Map<string, Record<string, unknown>>();

  return {
    requests,
    dailyCounts,
    ledgers,
    async query(sql: string, params: readonly unknown[] = []) {
      if (sql.includes('FROM tutoring_requests WHERE user_id')) {
        const [userId, digest] = params as [string, string];
        const row = requests.get(`${userId}:${digest}`);
        return row ? { rows: [row], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (sql.includes('FROM daily_question_counts')) {
        const [userId, dateIst] = params as [string, string];
        const count = dailyCounts.get(`${userId}:${dateIst}`);
        return count === undefined ? { rows: [], rowCount: 0 } : { rows: [{ accepted_count: count }], rowCount: 1 };
      }
      if (sql.includes('SELECT month_ist')) {
        const [monthIst] = params as [string];
        const row = ledgers.get(monthIst);
        return row ? { rows: [row], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (sql.includes('INSERT INTO monthly_budget_ledger')) {
        const [monthIst, ceilingPaise] = params as [string, number];
        if (ledgers.has(monthIst)) return { rows: [], rowCount: 0 }; // ON CONFLICT DO NOTHING
        ledgers.set(monthIst, {
          month_ist: monthIst,
          reserved_paise: 0,
          reconciled_paise: 0,
          ceiling_paise: ceilingPaise,
          status: 'OPEN',
          updated_at: new Date(),
        });
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`fakeSql: unrecognized query: ${sql}`);
    },
  };
}

function requestRow(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    id: 'req_1',
    idempotency_key_digest: 'digest_abc',
    key_version: 2,
    user_id: 'user_1',
    product_id: 'prod_1',
    topic_id: 'topic_1',
    accepted_at: new Date('2026-11-22T10:00:00Z'),
    accepted_date_ist: '2026-11-22',
    accepted_month_ist: '2026-11',
    status: 'ACCEPTED',
    payload_fingerprint: 'fp_abc',
    disposition: null,
    answer_text: null,
    citations: null,
    refusal_reason: null,
    estimated_cost_paise: 10,
    actual_cost_paise: null,
    reconciled_at: null,
    content_redacted_at: null,
    created_at: new Date('2026-11-22T10:00:00Z'),
    updated_at: new Date('2026-11-22T10:00:00Z'),
    ...overrides,
  };
}

describe('createPgTutoringAccountingRepository', () => {
  it('findRequestByUserAndKeyDigest returns null for an unseen (user, digest) pair', async () => {
    const repo = createPgTutoringAccountingRepository(fakeSql());
    expect(await repo.findRequestByUserAndKeyDigest('user_1', 'digest_abc')).toBeNull();
  });

  it('findRequestByUserAndKeyDigest maps an existing row, preserving the audit/content-nullability distinction', async () => {
    const sql = fakeSql();
    sql.requests.set('user_1:digest_abc', requestRow());
    const repo = createPgTutoringAccountingRepository(sql);

    const found = await repo.findRequestByUserAndKeyDigest('user_1', 'digest_abc');
    expect(found).not.toBeNull();
    expect(found!.id).toBe('req_1');
    expect(found!.keyVersion).toBe(2);
    expect(found!.answerText).toBeNull();
    expect(found!.estimatedCostPaise).toBe(10);
  });

  it('findRequestByUserAndKeyDigest never matches a different user with the same digest', async () => {
    const sql = fakeSql();
    sql.requests.set('user_1:digest_abc', requestRow());
    const repo = createPgTutoringAccountingRepository(sql);

    expect(await repo.findRequestByUserAndKeyDigest('user_2', 'digest_abc')).toBeNull();
  });

  it('findDailyQuestionCount returns 0, not null, for a user/day with no row yet', async () => {
    const repo = createPgTutoringAccountingRepository(fakeSql());
    expect(await repo.findDailyQuestionCount('user_1', '2026-11-22')).toBe(0);
  });

  it('findDailyQuestionCount returns the stored count when a row exists', async () => {
    const sql = fakeSql();
    sql.dailyCounts.set('user_1:2026-11-22', 7);
    const repo = createPgTutoringAccountingRepository(sql);
    expect(await repo.findDailyQuestionCount('user_1', '2026-11-22')).toBe(7);
  });

  it('findMonthlyBudgetLedger returns null before the month row is created', async () => {
    const repo = createPgTutoringAccountingRepository(fakeSql());
    expect(await repo.findMonthlyBudgetLedger('2026-11')).toBeNull();
  });

  it('ensureMonthlyBudgetLedgerExists creates the row with the given ceiling', async () => {
    const repo = createPgTutoringAccountingRepository(fakeSql());
    await repo.ensureMonthlyBudgetLedgerExists('2026-11', 50000);

    const ledger = await repo.findMonthlyBudgetLedger('2026-11');
    expect(ledger).toEqual({
      monthIst: '2026-11',
      reservedPaise: 0,
      reconciledPaise: 0,
      ceilingPaise: 50000,
      status: 'OPEN',
      updatedAt: expect.any(Date),
    });
  });

  it('ensureMonthlyBudgetLedgerExists is idempotent: a second call for the same month does not alter the existing row', async () => {
    const sql = fakeSql();
    const repo = createPgTutoringAccountingRepository(sql);
    await repo.ensureMonthlyBudgetLedgerExists('2026-11', 50000);
    await repo.ensureMonthlyBudgetLedgerExists('2026-11', 99999); // a concurrent "creator" with a different ceiling

    const ledger = await repo.findMonthlyBudgetLedger('2026-11');
    expect(ledger!.ceilingPaise).toBe(50000); // the FIRST creator's ceiling wins, per ON CONFLICT DO NOTHING
  });
});

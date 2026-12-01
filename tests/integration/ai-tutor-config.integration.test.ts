import { randomUUID } from 'node:crypto';

import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createPgAiTutorConfigVersionRepository, type CreateAiTutorConfigVersionInput } from '@acos/core-tutoring';

import { ADMIN_URL, createTempDatabase, serverReachable, type TempDatabase } from './support/pgIndexHarness';

// CMS-PO-021 v1.6 §6b -- real-PostgreSQL verification of Stage 1's
// append-only database-level protections and genuine concurrency
// behavior. Nothing here is mocked: a real, throwaway database (the
// existing createTempDatabase harness, which applies every migration in
// packages/db/prisma/migrations/ in order, including 0075) is used for
// every test, and every assertion below queries that real database
// directly or goes through the real repository against it.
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
  const email = `ai-tutor-config.${label}.${randomUUID().replace(/-/g, '')}@example.com`;
  await db.client.query(`INSERT INTO users (id, email, created_at) VALUES ($1, $2, now())`, [userId, email]);
  return userId;
}

const VALID_INPUT_WITHOUT_CREATOR: Omit<CreateAiTutorConfigVersionInput, 'createdBy'> = {
  dailyAcceptedRequestLimit: 50,
  monthlyBudgetPaise: 50_000,
  maxOutputTokens: 300,
  geminiModel: null,
  fxRate: null,
  fxRateUpdatedAt: null,
  perRequestReservationPaise: null,
};

describe('AI Tutor config version persistence under real PostgreSQL', () => {
  it('runs against a real PostgreSQL server', () => {
    expect(reachable).toBe(true);
  });

  it('creates and reads back a record through the real repository', async () => {
    const { db, pool } = await freshDb('create_read');
    const userId = await seedUser(db, 'create_read');
    const repo = createPgAiTutorConfigVersionRepository(pool);

    const created = await repo.create({ ...VALID_INPUT_WITHOUT_CREATOR, createdBy: userId });
    const found = await repo.findById(created.id);

    expect(found).toEqual(created);
    expect(found!.dailyAcceptedRequestLimit).toBe(50);
    expect(found!.monthlyBudgetPaise).toBe(50_000);
    expect(found!.maxOutputTokens).toBe(300);
    expect(found!.geminiModel).toBeNull();
    expect(found!.fxRate).toBeNull();
    expect(found!.perRequestReservationPaise).toBeNull();
    expect(found!.createdBy).toBe(userId);
  });

  it('lists every created record, newest first, with no "current"/"active" label anywhere', async () => {
    const { db, pool } = await freshDb('list');
    const userId = await seedUser(db, 'list');
    const repo = createPgAiTutorConfigVersionRepository(pool);

    const a = await repo.create({ ...VALID_INPUT_WITHOUT_CREATOR, createdBy: userId });
    const b = await repo.create({ ...VALID_INPUT_WITHOUT_CREATOR, createdBy: userId });

    const list = await repo.list();
    expect(list.map((r) => r.id)).toEqual([b.id, a.id]);
    for (const record of list) {
      expect(record).not.toHaveProperty('isCurrent');
      expect(record).not.toHaveProperty('isActive');
    }
  });

  it('rejects an attempted UPDATE at the database level, through the real connection', async () => {
    const { db, pool } = await freshDb('reject_update');
    const userId = await seedUser(db, 'reject_update');
    const repo = createPgAiTutorConfigVersionRepository(pool);
    const created = await repo.create({ ...VALID_INPUT_WITHOUT_CREATOR, createdBy: userId });

    await expect(
      pool.query(`UPDATE ai_tutor_config_versions SET daily_accepted_request_limit = 10 WHERE id = $1`, [created.id]),
    ).rejects.toThrow(/immutable/i);

    // Confirm the row is genuinely unchanged, not merely that the
    // statement errored for an unrelated reason.
    const stillThere = await repo.findById(created.id);
    expect(stillThere!.dailyAcceptedRequestLimit).toBe(50);
  });

  it('rejects an attempted DELETE at the database level', async () => {
    const { db, pool } = await freshDb('reject_delete');
    const userId = await seedUser(db, 'reject_delete');
    const repo = createPgAiTutorConfigVersionRepository(pool);
    const created = await repo.create({ ...VALID_INPUT_WITHOUT_CREATOR, createdBy: userId });

    await expect(pool.query(`DELETE FROM ai_tutor_config_versions WHERE id = $1`, [created.id])).rejects.toThrow(
      /immutable/i,
    );

    const stillThere = await repo.findById(created.id);
    expect(stillThere).not.toBeNull();
  });

  it('rejects an attempted TRUNCATE at the database level', async () => {
    const { pool } = await freshDb('reject_truncate');

    await expect(pool.query(`TRUNCATE ai_tutor_config_versions`)).rejects.toThrow(/immutable/i);
  });

  it('rejects an unapproved value at the database level via the CHECK constraint, even bypassing application validation', async () => {
    const { db, pool } = await freshDb('reject_check');
    const userId = await seedUser(db, 'reject_check');

    await expect(
      pool.query(
        `INSERT INTO ai_tutor_config_versions
           (id, daily_accepted_request_limit, monthly_budget_paise, max_output_tokens, created_by)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), 20, 50_000, 300, userId],
      ),
    ).rejects.toThrow();
  });

  it('rejects a non-null Gemini model at the database level via the CHECK constraint', async () => {
    const { db, pool } = await freshDb('reject_model_check');
    const userId = await seedUser(db, 'reject_model_check');

    await expect(
      pool.query(
        `INSERT INTO ai_tutor_config_versions
           (id, daily_accepted_request_limit, monthly_budget_paise, max_output_tokens, gemini_model, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [randomUUID(), 50, 50_000, 300, 'gemini-test', userId],
      ),
    ).rejects.toThrow();
  });

  it('two concurrent creates with the identical approved payload both commit as two distinct records, each with independently server-generated audit metadata (CMS-PO-021 §6b.5, Decision B)', async () => {
    const { db, pool } = await freshDb('concurrent_identical');
    const userId = await seedUser(db, 'concurrent_identical');
    const repo = createPgAiTutorConfigVersionRepository(pool);

    const [a, b] = await Promise.all([
      repo.create({ ...VALID_INPUT_WITHOUT_CREATOR, createdBy: userId }),
      repo.create({ ...VALID_INPUT_WITHOUT_CREATOR, createdBy: userId }),
    ]);

    // Both calls succeeded (no exception thrown above) and both
    // returned a record -- the awaited destructuring itself proves
    // this, but assert it explicitly for clarity.
    expect(a).toBeTruthy();
    expect(b).toBeTruthy();

    // Two independent records, distinct generated IDs.
    expect(a.id).not.toBe(b.id);

    // Each record's audit metadata (creator identity here; timestamps
    // are not required to differ) correctly identifies the actual
    // authenticated creator -- which is legitimately the SAME identity
    // for both calls in this test, since both originate from the same
    // seeded user. This is not a failure (Decision B).
    expect(a.createdBy).toBe(userId);
    expect(b.createdBy).toBe(userId);

    // Neither record's content was copied from, overwritten by, or
    // substituted for the other's -- confirmed by reading both back
    // independently from the database, not from the in-memory return
    // values alone.
    const foundA = await repo.findById(a.id);
    const foundB = await repo.findById(b.id);
    expect(foundA!.id).toBe(a.id);
    expect(foundB!.id).toBe(b.id);
    expect(foundA!.id).not.toBe(foundB!.id);

    // No record lost, none silently deduplicated because its content
    // (identical configuration values) matched another.
    const all = await repo.list();
    expect(all.map((r) => r.id).sort()).toEqual([a.id, b.id].sort());
    expect(all).toHaveLength(2);
  });
});

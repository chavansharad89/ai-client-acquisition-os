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

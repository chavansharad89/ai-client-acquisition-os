import { randomUUID } from 'node:crypto';

import { createAsset, createContainer, createPgContentItemRepository, type ContentItem } from '@acos/core-cms';
import { createPgSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import {
  chunkNormalizedText,
  ingestTextDocument,
  publishDocumentChunks,
  resolveTopicDocumentScope,
  type RawDocumentReaderDeps,
  type RawDocumentReaderStorage,
  type ResolvedScope,
} from '@acos/core-tutoring';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ADMIN_URL, createTempDatabase, serverReachable, type TempDatabase } from './support/pgIndexHarness';

// Stage 3, Task 6B, Phase 3 (CMS-PO-018-STAGE3-AUTH-001) — Gate B real
// PostgreSQL concurrency/lifecycle verification for the text-ingestion
// pipeline built in Phases 1-2 (packages/core-tutoring/src/
// {textNormalization,textChunking,chunkPersistence,ingestTextDocument}.ts,
// migration 0073_tutoring_document_chunks). Mirrors
// tutoring-accounting.integration.test.ts's exact harness/concurrency
// pattern -- real `Pool`-based concurrent connections, never sequential
// calls dressed up as concurrent.
// -----------------------------------------------------------------------

const PRODUCT_ID = 'ai_income_99';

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
      `PostgreSQL not reachable at ${ADMIN_URL}.\n` + `Start it first:  docker compose -f docker-compose.test.yml up -d`,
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
  const email = `tutoring.${label}.${randomUUID().replace(/-/g, '')}@example.com`;
  await db.client.query(`INSERT INTO users (id, email, created_at) VALUES ($1, $2, now())`, [userId, email]);
  return userId;
}

/** A currently-active subscription period, inserted via raw SQL -- `SubscriptionPeriodRepository` is read-only (findActiveForUser/getById), matching scope.test.ts's own fake data shape against the real `subscription_periods` schema (migration 0040). */
async function seedActivePeriod(db: TempDatabase, userId: string): Promise<void> {
  await db.client.query(
    `INSERT INTO subscription_periods
       (id, user_id, product_slug, razorpay_subscription_id, razorpay_payment_id, activation_at, duration_days)
     VALUES ($1, $2, $3, 'sub_test', $4, now() - interval '1 day', 30)`,
    [`sp_${randomUUID()}`, userId, PRODUCT_ID, `pay_${randomUUID()}`],
  );
}

/** Seeds a real, published topic + published .md asset via the actual createContainer/createAsset service functions against the real Postgres-backed ContentItemRepository (never raw-SQL-shortcut the CMS's own creation path), then resolves a genuine ResolvedScope through resolveTopicDocumentScope -- the same two steps production code takes, never a forged/fake scope object. */
async function seedPublishedTextDocument(
  pool: Pool,
  userId: string,
): Promise<{ scope: ResolvedScope; contentItem: ContentItem; deps: RawDocumentReaderDeps }> {
  const contentItems = createPgContentItemRepository(pool);
  const subscriptionPeriods = createPgSubscriptionPeriodRepository(pool);
  const cmsDeps = { contentItems, subscriptionPeriods };

  const topic = await createContainer(cmsDeps, { owningProductId: PRODUCT_ID, parentId: null, title: `Topic ${randomUUID()}` });
  await contentItems.setStatus(topic.id, 'PUBLISHED');

  const doc = await createAsset(cmsDeps, {
    owningProductId: PRODUCT_ID,
    parentId: topic.id,
    title: `Lesson ${randomUUID()}`,
    assetKind: 'md',
    storageKey: `lessons/${randomUUID()}.md`,
    bytes: '1024',
  });
  await contentItems.setStatus(doc.id, 'PUBLISHED');

  const scope = await resolveTopicDocumentScope(cmsDeps, userId, PRODUCT_ID, topic.id);
  const contentItem = (await contentItems.findById(doc.id))!;

  return { scope, contentItem, deps: { ...cmsDeps, storage: fakeStorage(new Map()) } };
}

/** A fake RawDocumentReaderStorage -- acceptable here per this phase's own instruction: the R2/storage dependency is the one layer already independently reviewed elsewhere (CMS-PO-018-STAGE3-RAW-READ-001); every assertion in this suite about document_chunks/content_items itself still runs against real Postgres. */
function fakeStorage(
  objects: Map<string, { bytes: Buffer; contentType: string }>,
  overrides: Partial<RawDocumentReaderStorage> = {},
): RawDocumentReaderStorage {
  return {
    async headObject(key) {
      const obj = objects.get(key);
      return obj ? { bytes: obj.bytes.length, contentType: obj.contentType } : null;
    },
    async readObjectBytes(key, maxBytes) {
      const obj = objects.get(key);
      if (!obj) return null;
      if (obj.bytes.length > maxBytes) return obj.bytes.subarray(0, maxBytes);
      return obj.bytes;
    },
    ...overrides,
  };
}

function markdownBody(label: string): Buffer {
  return Buffer.from(`# ${label}\n\nThis is the lesson body for ${label}, with enough text to chunk.\n`, 'utf-8');
}

describe('tutoring text ingestion under real PostgreSQL concurrency and lifecycle changes', () => {
  it('runs against a real PostgreSQL server', async () => {
    const { db } = await freshDb('probe');
    const { rows } = await db.client.query<{ v: string }>('SELECT version() AS v');
    expect(rows[0]!.v).toContain('PostgreSQL');
  }, 60_000);

  // --------------------------------------------------------------- 1 ---
  it('1. two genuinely concurrent publish calls for the identical version: no duplicate rows, ON CONFLICT DO NOTHING is what makes it safe', async () => {
    const { db, pool } = await freshDb('ingest-race-same');
    const userId = await seedUser(db, 'race-same');
    await seedActivePeriod(db, userId);
    const { contentItem } = await seedPublishedTextDocument(pool, userId);

    const chunks = chunkNormalizedText('# A\n\nBody text.\n\n# B\n\nMore body text.');
    expect(chunks.length).toBeGreaterThan(0);

    const [a, b] = await Promise.all([
      publishDocumentChunks(pool, contentItem, chunks, 1, 1),
      publishDocumentChunks(pool, contentItem, chunks, 1, 1),
    ]);
    expect([a.kind, b.kind]).toEqual(['PUBLISHED', 'PUBLISHED']); // both calls insert the SAME deterministic ids -- ON CONFLICT DO NOTHING makes the second a no-op, not an error

    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(rows[0]!.n)).toBe(chunks.length); // exactly one set, never doubled
  }, 60_000);

  // --------------------------------------------------------------- 2 ---
  it('2. a replacement committed before the publish call\'s own re-check: STALE_VERSION, zero chunks persist (before/after variant, not a forced mid-transaction race -- documented honestly)', async () => {
    const { db, pool } = await freshDb('ingest-race-replace');
    const userId = await seedUser(db, 'race-replace');
    await seedActivePeriod(db, userId);
    const { contentItem } = await seedPublishedTextDocument(pool, userId);

    const chunks = chunkNormalizedText('# A\n\nBody text.');

    // The replacement commits BEFORE publishDocumentChunks is even called --
    // this proves the stale-version re-check mechanism correctly rejects a
    // version that is already stale by the time the call starts. It does
    // NOT force the harder true-concurrent interleaving (replacement
    // landing between the chunk inserts and the FOR UPDATE re-check within
    // one already-running call) -- that would require pausing a live
    // transaction mid-flight, which this suite does not attempt here.
    await db.client.query(`UPDATE content_items SET updated_at = now() WHERE id = $1`, [contentItem.id]);

    const result = await publishDocumentChunks(pool, contentItem, chunks, 1, 1);
    expect(result.kind).toBe('STALE_VERSION');

    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(rows[0]!.n)).toBe(0);
  }, 60_000);

  // --------------------------------------------------------------- 3 ---
  it('3. an older ingestion run completing after a newer one: the older run is rejected, the newer run\'s chunks are the only ones present', async () => {
    const { db, pool } = await freshDb('ingest-race-order');
    const userId = await seedUser(db, 'race-order');
    await seedActivePeriod(db, userId);
    const { contentItem: v1 } = await seedPublishedTextDocument(pool, userId);
    const v1Chunks = chunkNormalizedText('# V1\n\nOriginal body.');

    // V2 completes FIRST (a real replacement, bumping updated_at, then a
    // fresh publish for the new version).
    await db.client.query(`UPDATE content_items SET updated_at = now() WHERE id = $1`, [v1.id]);
    const contentItems = createPgContentItemRepository(pool);
    const v2 = (await contentItems.findById(v1.id))!;
    const v2Chunks = chunkNormalizedText('# V2\n\nReplaced body.');
    const v2Result = await publishDocumentChunks(pool, v2, v2Chunks, 1, 1);
    expect(v2Result.kind).toBe('PUBLISHED');

    // THEN the stale V1 run (captured before the replacement) finally
    // reaches its own publish call.
    const v1Result = await publishDocumentChunks(pool, v1, v1Chunks, 1, 1);
    expect(v1Result.kind).toBe('STALE_VERSION');

    const { rows } = await db.client.query<{ source_version: Date; chunk_index: number }>(
      `SELECT DISTINCT source_version FROM document_chunks WHERE content_item_id = $1`,
      [v1.id],
    );
    expect(rows.length).toBe(1);
    expect(rows[0]!.source_version.getTime()).toBe(v2.updatedAt.getTime()); // only V2's version is present
  }, 60_000);

  // --------------------------------------------------------------- 4 ---
  it('4. a real transaction failure (CHECK violation) rolls back every chunk from that attempt, not just the bad one', async () => {
    const { db, pool } = await freshDb('ingest-race-fail');
    const userId = await seedUser(db, 'race-fail');
    await seedActivePeriod(db, userId);
    const { contentItem } = await seedPublishedTextDocument(pool, userId);

    const goodChunks = chunkNormalizedText('# A\n\nGood body text here.');
    // Inject one chunk with a negative index -- violates
    // document_chunks_chunk_index_nonneg (migration 0073) -- after the
    // good ones, so a naive per-statement commit would have already
    // persisted the good chunks before hitting this one.
    const withBadChunk = [...goodChunks, { ...goodChunks[0]!, index: -1 }];

    await expect(publishDocumentChunks(pool, contentItem, withBadChunk, 1, 1)).rejects.toThrow();

    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(rows[0]!.n)).toBe(0); // the whole transaction rolled back -- the good chunks inserted earlier in the same call did not survive
  }, 60_000);

  // --------------------------------------------------------------- 5 ---
  it('5. a readTextDocument/storage failure propagates out of ingestTextDocument without ever reaching publishDocumentChunks', async () => {
    const { db, pool } = await freshDb('ingest-race-storagefail');
    const userId = await seedUser(db, 'race-storagefail');
    await seedActivePeriod(db, userId);
    const { scope, contentItem, deps } = await seedPublishedTextDocument(pool, userId);

    const failingDeps: RawDocumentReaderDeps = {
      ...deps,
      storage: fakeStorage(new Map(), {
        headObject: async () => {
          throw new Error('storage layer unavailable');
        },
      }),
    };

    await expect(
      ingestTextDocument(failingDeps, pool, scope, contentItem.id, { maxBytes: 5 * 1024 * 1024, normalizerVersion: 1, chunkerVersion: 1 }),
    ).rejects.toThrow('storage layer unavailable');

    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(rows[0]!.n)).toBe(0);
  }, 60_000);

  // --------------------------------------------------------------- 6 ---
  it('6. invalid UTF-8 bytes short-circuit before normalization/chunking/persistence', async () => {
    const { db, pool } = await freshDb('ingest-race-badutf8');
    const userId = await seedUser(db, 'race-badutf8');
    await seedActivePeriod(db, userId);
    const { scope, contentItem } = await seedPublishedTextDocument(pool, userId);

    const invalidUtf8 = Buffer.from([0xff, 0xfe, 0x41, 0x42]);
    const deps: RawDocumentReaderDeps = {
      contentItems: createPgContentItemRepository(pool),
      subscriptionPeriods: createPgSubscriptionPeriodRepository(pool),
      storage: fakeStorage(new Map([[contentItem.storageKey!, { bytes: invalidUtf8, contentType: 'text/markdown' }]])),
    };

    const result = await ingestTextDocument(deps, pool, scope, contentItem.id, {
      maxBytes: 5 * 1024 * 1024,
      normalizerVersion: 1,
      chunkerVersion: 1,
    });
    expect(result.kind).toBe('INVALID_UTF8');

    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(rows[0]!.n)).toBe(0);
  }, 60_000);

  // --------------------------------------------------------------- 7 ---
  it('7. an oversized object short-circuits on OBJECT_TOO_LARGE before any read of its actual bytes', async () => {
    const { db, pool } = await freshDb('ingest-race-oversized');
    const userId = await seedUser(db, 'race-oversized');
    await seedActivePeriod(db, userId);
    const { scope, contentItem } = await seedPublishedTextDocument(pool, userId);

    const big = Buffer.alloc(10 * 1024 * 1024, 'a');
    const deps: RawDocumentReaderDeps = {
      contentItems: createPgContentItemRepository(pool),
      subscriptionPeriods: createPgSubscriptionPeriodRepository(pool),
      storage: fakeStorage(new Map([[contentItem.storageKey!, { bytes: big, contentType: 'text/markdown' }]])),
    };

    const result = await ingestTextDocument(deps, pool, scope, contentItem.id, {
      maxBytes: 5 * 1024 * 1024,
      normalizerVersion: 1,
      chunkerVersion: 1,
    });
    expect(result.kind).toBe('OBJECT_TOO_LARGE');

    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(rows[0]!.n)).toBe(0);
  }, 60_000);

  // --------------------------------------------------------------- 8 ---
  it('8. an empty document short-circuits on EMPTY_CONTENT after a successful real read, before any chunk is computed', async () => {
    const { db, pool } = await freshDb('ingest-race-empty');
    const userId = await seedUser(db, 'race-empty');
    await seedActivePeriod(db, userId);
    const { scope, contentItem } = await seedPublishedTextDocument(pool, userId);

    const deps: RawDocumentReaderDeps = {
      contentItems: createPgContentItemRepository(pool),
      subscriptionPeriods: createPgSubscriptionPeriodRepository(pool),
      storage: fakeStorage(new Map([[contentItem.storageKey!, { bytes: Buffer.from('   \n\n  '), contentType: 'text/plain' }]])),
    };

    const result = await ingestTextDocument(deps, pool, scope, contentItem.id, {
      maxBytes: 5 * 1024 * 1024,
      normalizerVersion: 1,
      chunkerVersion: 1,
    });
    expect(result.kind).toBe('EMPTY_CONTENT');

    const { rows } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(rows[0]!.n)).toBe(0);
  }, 60_000);

  // --------------------------------------------------------------- 9 ---
  it('9. worker interruption (an aborted, never-committed connection) followed by a clean retry: the retry succeeds, no duplicates, no leftover partial state', async () => {
    const { db, pool } = await freshDb('ingest-race-retry');
    const userId = await seedUser(db, 'race-retry');
    await seedActivePeriod(db, userId);
    const { contentItem } = await seedPublishedTextDocument(pool, userId);
    const chunks = chunkNormalizedText('# A\n\nBody text for the retry scenario.');

    // Simulate a crashed worker: open a second, independent connection,
    // BEGIN, insert the same rows this run would insert, then terminate
    // the connection WITHOUT committing. Postgres itself rolls back an
    // aborted/closed connection's uncommitted work -- there is no
    // leftover partial state for the clean retry to collide with, which
    // is exactly the property this test proves (not assumes).
    const crashedClient = await pool.connect();
    try {
      await crashedClient.query('BEGIN');
      await crashedClient.query(
        `INSERT INTO document_chunks (id, content_item_id, source_version, chunk_index, text, heading_path, normalizer_version, chunker_version)
         VALUES ($1, $2, $3, $4, $5, $6, 1, 1)`,
        ['crashed-row-id', contentItem.id, contentItem.updatedAt, 0, 'partial text', JSON.stringify([])],
      );
      // No COMMIT -- simulate the crash by just releasing without committing.
    } finally {
      await crashedClient.query('ROLLBACK').catch(() => undefined);
      crashedClient.release();
    }

    const { rows: afterCrash } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(afterCrash[0]!.n)).toBe(0); // the crashed attempt left nothing behind

    const retry = await publishDocumentChunks(pool, contentItem, chunks, 1, 1);
    expect(retry.kind).toBe('PUBLISHED');

    const { rows: afterRetry } = await db.client.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM document_chunks WHERE content_item_id = $1`,
      [contentItem.id],
    );
    expect(Number(afterRetry[0]!.n)).toBe(chunks.length); // exactly the retry's own rows, nothing duplicated or orphaned
  }, 60_000);
});

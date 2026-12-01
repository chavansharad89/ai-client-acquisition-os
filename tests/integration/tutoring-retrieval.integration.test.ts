import { randomUUID } from 'node:crypto';

import { createAsset, createContainer, createPgContentItemRepository, type ContentItem } from '@acos/core-cms';
import { createPgSubscriptionPeriodRepository } from '@acos/core-subscriptions';
import {
  chunkNormalizedText,
  computeChunkId,
  publishDocumentChunks,
  resolveTopicDocumentScope,
  retrieveRelevantChunks,
  type ResolvedScope,
  type RetrieveRelevantChunksDeps,
} from '@acos/core-tutoring';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { ADMIN_URL, createTempDatabase, serverReachable, type TempDatabase } from './support/pgIndexHarness';

// Stage 3, Task 6C-B (CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001) -- real
// PostgreSQL verification for `retrieveRelevantChunks`
// (packages/core-tutoring/src/retrieveRelevantChunks.ts), covering the
// task's own Section 4 test list. Mirrors
// tutoring-text-ingestion.integration.test.ts's exact harness pattern:
// real seeded content_items/document_chunks rows, real SQL execution,
// never a fake standing in for a database-dependent guarantee. Honesty
// standard carried forward from Task 6B Phase 3: a "concurrent" scenario
// is only called genuinely concurrent if it actually uses Promise.all
// against independent connections; otherwise it is labelled a
// before/after sequencing and the limitation is stated, not hidden.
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
    throw new Error(`PostgreSQL not reachable at ${ADMIN_URL}.\n` + `Start it first:  docker compose -f docker-compose.test.yml up -d`);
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

async function seedActivePeriod(db: TempDatabase, userId: string): Promise<void> {
  await db.client.query(
    `INSERT INTO subscription_periods
       (id, user_id, product_slug, razorpay_subscription_id, razorpay_payment_id, activation_at, duration_days)
     VALUES ($1, $2, $3, 'sub_test', $4, now() - interval '1 day', 30)`,
    [`sp_${randomUUID()}`, userId, PRODUCT_ID, `pay_${randomUUID()}`],
  );
}

function depsFor(pool: Pool): RetrieveRelevantChunksDeps {
  return {
    contentItems: createPgContentItemRepository(pool),
    subscriptionPeriods: createPgSubscriptionPeriodRepository(pool),
  };
}

/**
 * Seeds a real published topic + a real published .md leaf document, ingests real chunks for `text` via the actual
 * publishDocumentChunks, and resolves a genuine ResolvedScope -- never a forged scope object.
 *
 * `chunkingOptions` is passed straight through to the real `chunkNormalizedText` (default: `{}`, i.e. the
 * production default of `DEFAULT_MAX_CHUNK_CHARS` = 1500). Some tests below deliberately seed several short
 * heading-delimited sections and need each section to land in its OWN chunk (e.g. to assert ranking order across
 * chunks, or to produce more than 20 chunks to exercise the result-count clamp) -- the real chunker greedily packs
 * consecutive sections into one chunk whenever their combined length still fits under `maxChars`, so a small
 * `maxChars` is the correct, honest way to force a multi-chunk document in a test, not a workaround for a chunker
 * bug (confirmed empirically against the real `chunkNormalizedText` before use here, not guessed).
 */
async function seedTopicWithIngestedDocument(
  pool: Pool,
  userId: string,
  text: string,
  chunkingOptions: Parameters<typeof chunkNormalizedText>[1] = {},
): Promise<{ scope: ResolvedScope; topic: ContentItem; doc: ContentItem }> {
  const cmsDeps = depsFor(pool);
  const topic = await createContainer(cmsDeps, { owningProductId: PRODUCT_ID, parentId: null, title: `Topic ${randomUUID()}` });
  await cmsDeps.contentItems.setStatus(topic.id, 'PUBLISHED');

  const created = await createAsset(cmsDeps, {
    owningProductId: PRODUCT_ID,
    parentId: topic.id,
    title: `Lesson ${randomUUID()}`,
    assetKind: 'md',
    storageKey: `lessons/${randomUUID()}.md`,
    bytes: '1024',
  });
  await cmsDeps.contentItems.setStatus(created.id, 'PUBLISHED');
  const doc = (await cmsDeps.contentItems.findById(created.id))!;

  const chunks = chunkNormalizedText(text, chunkingOptions);
  const publishResult = await publishDocumentChunks(pool, doc, chunks, 1, 1);
  expect(publishResult.kind).toBe('PUBLISHED');

  const scope = await resolveTopicDocumentScope(cmsDeps, userId, PRODUCT_ID, topic.id);
  return { scope, topic, doc };
}

describe('lexical retrieval under real PostgreSQL', () => {
  it('runs against a real PostgreSQL server', async () => {
    const { db } = await freshDb('probe');
    const { rows } = await db.client.query<{ v: string }>('SELECT version() AS v');
    expect(rows[0]!.v).toContain('PostgreSQL');
  }, 60_000);

  // ----------------------------------------------------------- lexical ---
  it('1. a query matching seeded chunk text returns it; a clearly irrelevant query returns nothing', async () => {
    const { db, pool } = await freshDb('retr-match');
    const userId = await seedUser(db, 'match');
    await seedActivePeriod(db, userId);
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, '# Photosynthesis\n\nPlants convert sunlight into chemical energy.');
    void db;

    const hit = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'sunlight energy');
    expect(hit.kind).toBe('RESULTS');
    if (hit.kind === 'RESULTS') expect(hit.chunks.length).toBeGreaterThan(0);

    const miss = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'quantum chromodynamics');
    expect(miss.kind).toBe('RESULTS');
    if (miss.kind === 'RESULTS') expect(miss.chunks.length).toBe(0);
  }, 60_000);

  it('2. ranking orders a chunk with higher term density above one with lower density', async () => {
    const { db, pool } = await freshDb('retr-rank');
    const userId = await seedUser(db, 'rank');
    await seedActivePeriod(db, userId);
    // `ts_rank_cd` (cover density, no length normalization) does NOT reward
    // raw term repetition -- it only rewards the matched terms appearing
    // CLOSE TOGETHER (a tight "cover"). Confirmed empirically against real
    // Postgres before writing this test: a chunk with "ocean" repeated 3x
    // and "current" repeated 2x, but no closer together than the Sparse
    // chunk's single adjacent "ocean current" pair, ranks EXACTLY EQUAL to
    // Sparse (0.1 == 0.1) -- repetition alone proved not to move the rank,
    // so this test instead varies actual term PROXIMITY: "Dense" has
    // "ocean" and "current" immediately adjacent; "Sparse" has them
    // separated by many unrelated words, widening the cover and provably
    // lowering ts_rank_cd (measured directly: 0.1 vs. ~0.0043).
    const sparseBody =
      'ocean mentioned briefly here and there eventually leading all the way through many additional padding words before finally reaching the related topic of related matters and some more filler content padding this out nicely before we get to the word current much later in this long sentence about many other things entirely.';
    const text = `# Dense\n\nocean current patterns affect climate significantly across the globe.\n\n# Sparse\n\n${sparseBody}`;
    // maxChars/overlapChars chosen, and verified empirically against the
    // real chunker and real Postgres before writing this test (not
    // assumed), to produce: "Dense" and "Sparse" as separate chunks with
    // no overlap bleed-through, and "ocean"/"current" both landing in the
    // SAME "Sparse" chunk (so it is a genuine competing match, not a
    // non-match) -- while still being far enough apart there that
    // `ts_rank_cd` (cover density, no length normalization) scores it far
    // below "Dense"'s tight adjacent "ocean current" pair (measured
    // directly: 0.1 vs. 0.0025). Repetition alone was tried first and
    // found NOT to move `ts_rank_cd` at all when both chunks still shared
    // the same tightest-cover width -- this test varies actual term
    // PROXIMITY instead, which is what `ts_rank_cd` actually measures.
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, text, { maxChars: 300, overlapChars: 0 });

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'ocean current');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') {
      expect(result.chunks.length).toBeGreaterThanOrEqual(2);
      expect(result.chunks[0]!.headingPath).toEqual(['Dense']);
    }
  }, 60_000);

  it('3. identical query run twice produces byte-identical ordering (determinism)', async () => {
    const { db, pool } = await freshDb('retr-determinism');
    const userId = await seedUser(db, 'determinism');
    await seedActivePeriod(db, userId);
    const { scope } = await seedTopicWithIngestedDocument(
      pool,
      userId,
      '# One\n\nalgorithm complexity analysis.\n\n# Two\n\nalgorithm complexity analysis.',
    );

    const a = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'algorithm complexity');
    const b = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'algorithm complexity');
    expect(a.kind).toBe('RESULTS');
    expect(b.kind).toBe('RESULTS');
    if (a.kind === 'RESULTS' && b.kind === 'RESULTS') {
      expect(a.chunks.map((c) => c.chunkIndex)).toEqual(b.chunks.map((c) => c.chunkIndex));
    }
  }, 60_000);

  it('4. empty/whitespace-only query returns EMPTY_QUERY; a query over 500 chars returns QUERY_TOO_LONG', async () => {
    const { db, pool } = await freshDb('retr-limits');
    const userId = await seedUser(db, 'limits');
    await seedActivePeriod(db, userId);
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nbody text here.');

    expect((await retrieveRelevantChunks(depsFor(pool), pool, scope, '   ')).kind).toBe('EMPTY_QUERY');
    expect((await retrieveRelevantChunks(depsFor(pool), pool, scope, 'x'.repeat(501))).kind).toBe('QUERY_TOO_LONG');
  }, 60_000);

  it('5. a request for more than 20 results is clamped to exactly 20', async () => {
    const { db, pool } = await freshDb('retr-clamp');
    const userId = await seedUser(db, 'clamp');
    await seedActivePeriod(db, userId);
    // 25 short, independently-matching paragraphs. maxChars: 60 forces
    // each section into its own chunk (confirmed empirically: at the
    // production default of 1500 chars these 25 short sections would
    // all pack into a single chunk, which would never exercise the
    // >20-chunk clamp this test exists to prove).
    const body = Array.from({ length: 25 }, (_, i) => `# Section ${i}\n\nbenchmark keyword appears here number ${i}.`).join('\n\n');
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, body, { maxChars: 60 });

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'benchmark keyword', { maxResults: 1000 });
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(20);
  }, 60_000);

  it('6. malformed FTS syntax (unbalanced quotes/operators) never raises -- websearch_to_tsquery handles it safely', async () => {
    const { db, pool } = await freshDb('retr-malformed');
    const userId = await seedUser(db, 'malformed');
    await seedActivePeriod(db, userId);
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nordinary lesson text.');

    await expect(retrieveRelevantChunks(depsFor(pool), pool, scope, '"unterminated quote AND OR NOT ((( ')).resolves.toMatchObject({
      kind: 'RESULTS',
    });
  }, 60_000);

  // ----------------------------------------------------- source version ---
  it('7. current-version chunks are eligible (baseline)', async () => {
    const { db, pool } = await freshDb('retr-version-baseline');
    const userId = await seedUser(db, 'version-baseline');
    await seedActivePeriod(db, userId);
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nversion baseline marker phrase.');

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'version baseline marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBeGreaterThan(0);
  }, 60_000);

  it('8. replacing a document WITHOUT re-ingesting makes its previously-ingested chunks completely ineligible', async () => {
    const { db, pool } = await freshDb('retr-version-stale');
    const userId = await seedUser(db, 'version-stale');
    await seedActivePeriod(db, userId);
    const { scope, doc } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nreplacement staleness marker phrase.');

    // A real replacement: bump updated_at directly, never re-ingest.
    await db.client.query(`UPDATE content_items SET updated_at = now() WHERE id = $1`, [doc.id]);

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'replacement staleness marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(0); // rows still exist in document_chunks, but are version-stale
  }, 60_000);

  it('9. a document with zero ingested chunks (never ingested) contributes nothing, no error', async () => {
    const { db, pool } = await freshDb('retr-version-never-ingested');
    const userId = await seedUser(db, 'version-never');
    await seedActivePeriod(db, userId);
    const cmsDeps = depsFor(pool);
    const topic = await createContainer(cmsDeps, { owningProductId: PRODUCT_ID, parentId: null, title: `Topic ${randomUUID()}` });
    await cmsDeps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(cmsDeps, {
      owningProductId: PRODUCT_ID,
      parentId: topic.id,
      title: 'Never Ingested',
      assetKind: 'md',
      storageKey: `lessons/${randomUUID()}.md`,
      bytes: '10',
    });
    await cmsDeps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(cmsDeps, userId, PRODUCT_ID, topic.id);

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'anything at all');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(0);
  }, 60_000);

  // -------------------------------------------------------- lifecycle ---
  it('10. published document with published ancestors is eligible (baseline)', async () => {
    const { db, pool } = await freshDb('retr-lifecycle-baseline');
    const userId = await seedUser(db, 'lc-baseline');
    await seedActivePeriod(db, userId);
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nlifecycle baseline marker phrase.');
    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'lifecycle baseline marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBeGreaterThan(0);
  }, 60_000);

  it('11. a leaf document is excluded once its own direct parent (the topic itself) is archived AFTER scope resolution -- the per-document live re-check, not the one-time scope snapshot, is what catches this', async () => {
    const { db, pool } = await freshDb('retr-lifecycle-topic-archived');
    const userId = await seedUser(db, 'lc-topic-archived');
    await seedActivePeriod(db, userId);
    const cmsDeps = depsFor(pool);

    // resolveTopicDocumentScope only admits a topic's DIRECT ASSET
    // children (confirmed by reading scope.ts directly) -- so scope
    // resolution must succeed FIRST (topic published), and the ancestor
    // whose status changes must do so AFTER that, for this to actually
    // exercise retrieveRelevantChunks's own live re-check rather than
    // being rejected earlier by resolveTopicDocumentScope itself.
    const { scope, topic } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\ntopic archived after scope resolution marker.');

    await cmsDeps.contentItems.setStatus(topic.id, 'ARCHIVED');

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'topic archived after scope resolution marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(0);
  }, 60_000);

  it('12. a leaf document is excluded once its own direct parent (the topic) is set to DRAFT AFTER scope resolution', async () => {
    const { db, pool } = await freshDb('retr-lifecycle-topic-draft');
    const userId = await seedUser(db, 'lc-topic-draft');
    await seedActivePeriod(db, userId);
    const cmsDeps = depsFor(pool);

    const { scope, topic } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\ntopic drafted after scope resolution marker.');
    await cmsDeps.contentItems.setStatus(topic.id, 'DRAFT');

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'topic drafted after scope resolution marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(0);
  }, 60_000);

  it('13. a deep tree (grandparent archived AFTER scope resolution; topic and leaf both remain PUBLISHED on their own rows) is excluded -- proves the FULL ancestor walk, not just the immediate parent, is enforced by the live per-document re-check', async () => {
    const { db, pool } = await freshDb('retr-lifecycle-deep');
    const userId = await seedUser(db, 'lc-deep');
    await seedActivePeriod(db, userId);
    const cmsDeps = depsFor(pool);

    const root = await createContainer(cmsDeps, { owningProductId: PRODUCT_ID, parentId: null, title: 'Root' });
    await cmsDeps.contentItems.setStatus(root.id, 'PUBLISHED');

    const topic = await createContainer(cmsDeps, { owningProductId: PRODUCT_ID, parentId: root.id, title: 'Topic' });
    await cmsDeps.contentItems.setStatus(topic.id, 'PUBLISHED');

    const leaf = await createAsset(cmsDeps, {
      owningProductId: PRODUCT_ID,
      parentId: topic.id,
      title: 'Deep leaf',
      assetKind: 'md',
      storageKey: `lessons/${randomUUID()}.md`,
      bytes: '10',
    });
    await cmsDeps.contentItems.setStatus(leaf.id, 'PUBLISHED');
    const leafRow = (await cmsDeps.contentItems.findById(leaf.id))!;
    const chunks = chunkNormalizedText('# A\n\ndeep ancestor archival exclusion marker phrase.');
    expect((await publishDocumentChunks(pool, leafRow, chunks, 1, 1)).kind).toBe('PUBLISHED');

    // Scope resolution succeeds HERE, while root is still published --
    // topic's own ancestor-walk check (root) passes at this moment.
    const scope = await resolveTopicDocumentScope(cmsDeps, userId, PRODUCT_ID, topic.id);

    // NOW archive the root -- several levels above the leaf, with topic
    // and leaf both still PUBLISHED on their own rows. A leaf-only or
    // immediate-parent-only check would incorrectly still admit this;
    // only a full ancestor walk up to root, re-run live inside
    // retrieveRelevantChunks (via getPublishedContentItemForPlans on the
    // leaf itself), catches it.
    await cmsDeps.contentItems.setStatus(root.id, 'ARCHIVED');

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'deep ancestor archival exclusion marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(0);
  }, 60_000);

  // ------------------------------------------------- authorization ---
  it('14. cross-user isolation: a scope resolved for user A never surfaces a document outside what A actually resolved', async () => {
    const { db, pool } = await freshDb('retr-cross-user');
    const userA = await seedUser(db, 'cross-user-a');
    const userB = await seedUser(db, 'cross-user-b');
    await seedActivePeriod(db, userA);
    await seedActivePeriod(db, userB);

    // Distinguishing words must survive `websearch_to_tsquery('english', ...)`
    // stopword removal on BOTH sides of the comparison -- a single-letter
    // marker like "A" is itself an English stopword and would be silently
    // stripped from the query, making it match on the shared "user ...
    // exclusive marker phrase" wording alone (confirmed empirically: this
    // test originally used "A"/"B" as the markers and failed for exactly
    // this reason, not because of a real cross-user leak).
    const { scope: scopeA } = await seedTopicWithIngestedDocument(pool, userA, '# Giraffe\n\nuser giraffe exclusive marker phrase.');
    const { scope: scopeB } = await seedTopicWithIngestedDocument(pool, userB, '# Dolphin\n\nuser dolphin exclusive marker phrase.');

    const aSearchingForB = await retrieveRelevantChunks(depsFor(pool), pool, scopeA, 'user dolphin exclusive marker');
    expect(aSearchingForB.kind).toBe('RESULTS');
    if (aSearchingForB.kind === 'RESULTS') expect(aSearchingForB.chunks.length).toBe(0);

    const bSearchingForA = await retrieveRelevantChunks(depsFor(pool), pool, scopeB, 'user giraffe exclusive marker');
    expect(bSearchingForA.kind).toBe('RESULTS');
    if (bSearchingForA.kind === 'RESULTS') expect(bSearchingForA.chunks.length).toBe(0);
  }, 60_000);

  it('15. cross-topic isolation: a real second document under a different topic (same user) never appears unless actually in scope', async () => {
    const { db, pool } = await freshDb('retr-cross-topic');
    const userId = await seedUser(db, 'cross-topic');
    await seedActivePeriod(db, userId);

    const { scope: scopeTopicOne } = await seedTopicWithIngestedDocument(pool, userId, '# One\n\ntopic one exclusive marker phrase.');
    await seedTopicWithIngestedDocument(pool, userId, '# Two\n\ntopic two exclusive marker phrase.');

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scopeTopicOne, 'topic two exclusive marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(0); // real, matching chunks exist -- just not in this scope
  }, 60_000);

  // -------------------------------------------------- database/security ---
  it('16. SQL injection: a query string containing drop-table syntax is treated as inert search text, never executed', async () => {
    const { db, pool } = await freshDb('retr-sqli');
    const userId = await seedUser(db, 'sqli');
    await seedActivePeriod(db, userId);
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nordinary lesson content for injection test.');

    const malicious = "'; DROP TABLE document_chunks; --";
    await expect(retrieveRelevantChunks(depsFor(pool), pool, scope, malicious)).resolves.toMatchObject({ kind: 'RESULTS' });

    // The table must still exist and be queryable afterward.
    const { rows } = await db.client.query<{ n: string }>(`SELECT count(*)::text AS n FROM document_chunks`);
    expect(Number(rows[0]!.n)).toBeGreaterThan(0);
  }, 60_000);

  it('17. a database failure on the chunk-fetch query propagates as a thrown error, never a silently-empty RESULTS', async () => {
    const { db, pool } = await freshDb('retr-db-failure');
    const userId = await seedUser(db, 'db-failure');
    await seedActivePeriod(db, userId);
    const { scope } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nfailure path marker phrase.');

    // Real CMS deps (lifecycle checks succeed normally); only the
    // retrieval SQL's own pool parameter is broken, isolating the
    // failure to the chunk-fetch statement specifically.
    const brokenPool = { query: async () => { throw new Error('simulated database failure'); } };
    await expect(retrieveRelevantChunks(depsFor(pool), brokenPool as unknown as Pool, scope, 'failure path marker')).rejects.toThrow(
      'simulated database failure',
    );
  }, 60_000);

  it('18. concurrent replacement vs. retrieval: honestly a before/after sequencing, not a forced mid-call race (documented, not overclaimed)', async () => {
    const { db, pool } = await freshDb('retr-concurrent-replace');
    const userId = await seedUser(db, 'concurrent-replace');
    await seedActivePeriod(db, userId);
    const { scope, doc } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nconcurrent replacement marker phrase.');

    // This is the identical honesty standard Task 6B Phase 3 already
    // established: retrieveRelevantChunks has no internal pause point to
    // hook a controlled interleaving into without modifying production
    // code, which this task does not authorize. The replacement commits
    // BEFORE the retrieval call starts -- proving the live re-check
    // (via getPublishedContentItemForPlans's own fresh updated_at read)
    // correctly excludes a version that is already stale by call time,
    // not the harder "replacement lands mid-call" interleaving.
    await db.client.query(`UPDATE content_items SET updated_at = now() WHERE id = $1`, [doc.id]);

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'concurrent replacement marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(0);
  }, 60_000);

  it('19. concurrent lifecycle change (archive) vs. retrieval: same honesty standard -- before/after sequencing', async () => {
    const { db, pool } = await freshDb('retr-concurrent-archive');
    const userId = await seedUser(db, 'concurrent-archive');
    await seedActivePeriod(db, userId);
    const { scope, doc } = await seedTopicWithIngestedDocument(pool, userId, '# A\n\nconcurrent archive marker phrase.');

    const cmsDeps = depsFor(pool);
    await cmsDeps.contentItems.setStatus(doc.id, 'ARCHIVED');

    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'concurrent archive marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') expect(result.chunks.length).toBe(0);
  }, 60_000);

  it('20. unnest pairs each document with ITS OWN version, never a cross-product -- two documents, only the one with a matching live version is eligible', async () => {
    const { db, pool } = await freshDb('retr-version-pairing');
    const userId = await seedUser(db, 'version-pairing');
    await seedActivePeriod(db, userId);
    const cmsDeps = depsFor(pool);

    const topic = await createContainer(cmsDeps, { owningProductId: PRODUCT_ID, parentId: null, title: 'Pairing Topic' });
    await cmsDeps.contentItems.setStatus(topic.id, 'PUBLISHED');

    const docA = await createAsset(cmsDeps, {
      owningProductId: PRODUCT_ID,
      parentId: topic.id,
      title: 'Doc A',
      assetKind: 'md',
      storageKey: `lessons/${randomUUID()}.md`,
      bytes: '10',
    });
    await cmsDeps.contentItems.setStatus(docA.id, 'PUBLISHED');
    const docARow = (await cmsDeps.contentItems.findById(docA.id))!;
    expect((await publishDocumentChunks(pool, docARow, chunkNormalizedText('# A\n\npairing marker alpha phrase.'), 1, 1)).kind).toBe('PUBLISHED');

    const docB = await createAsset(cmsDeps, {
      owningProductId: PRODUCT_ID,
      parentId: topic.id,
      title: 'Doc B',
      assetKind: 'md',
      storageKey: `lessons/${randomUUID()}.md`,
      bytes: '10',
    });
    await cmsDeps.contentItems.setStatus(docB.id, 'PUBLISHED');
    const docBRow = (await cmsDeps.contentItems.findById(docB.id))!;
    expect((await publishDocumentChunks(pool, docBRow, chunkNormalizedText('# B\n\npairing marker beta phrase.'), 1, 1)).kind).toBe('PUBLISHED');

    // Make doc B stale (replaced, never re-ingested) -- doc A stays current.
    await db.client.query(`UPDATE content_items SET updated_at = now() WHERE id = $1`, [docB.id]);

    const scope = await resolveTopicDocumentScope(cmsDeps, userId, PRODUCT_ID, topic.id);
    const result = await retrieveRelevantChunks(depsFor(pool), pool, scope, 'pairing marker');
    expect(result.kind).toBe('RESULTS');
    if (result.kind === 'RESULTS') {
      expect(result.chunks.length).toBe(1);
      expect(result.chunks[0]!.contentItemId).toBe(docA.id); // only A, never B's stale chunks, never a cross-matched pairing
    }
  }, 60_000);
});

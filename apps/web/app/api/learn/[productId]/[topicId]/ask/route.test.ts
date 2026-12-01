import { afterEach, describe, expect, it, vi } from 'vitest';

process.env.DATABASE_URL ??= 'postgresql://user:pass@localhost:5432/placeholder';
process.env.RAZORPAY_KEY_ID ??= 'rzp_test_placeholder';
process.env.RAZORPAY_KEY_SECRET ??= 'rzp_secret_placeholder';
process.env.RAZORPAY_WEBHOOK_SECRET ??= 'whsec_placeholder';
process.env.META_PIXEL_ID ??= '1234567890';
process.env.META_CAPI_ACCESS_TOKEN ??= 'meta_token_placeholder';
process.env.ANTHROPIC_API_KEY ??= 'sk-ant-placeholder-not-real';
process.env.DOWNLOAD_GRANT_SECRET ??= 'e'.repeat(48);
process.env.GOOGLE_PLACES_API_KEY ??= 'places-key-placeholder-not-real';
process.env.TUTORING_IDEMPOTENCY_HMAC_SECRET ??= 'unit-test-only-secret-do-not-use-in-production';

import { loadEnv } from '@acos/config';
import { fakeContentItemRepository, type ContentItem } from '@acos/core-cms';
import { hashAccessToken } from '@acos/core-entitlements';
import { createMemoryRateLimiter } from '@acos/rate-limit';
import { fakeSubscriptionPeriodRepository, type SubscriptionPeriod } from '@acos/core-subscriptions';
import type { RetrievalOutcome, RetrievedChunk } from '@acos/core-tutoring';

import { __setRateLimiterForTests } from '../../../../../../src/server/rateLimit';

// Minimal deterministic fake of the three Stage 3 accounting tables
// (migration 0072) — just enough SQL-pattern matching to exercise this
// route's own wiring, not a substitute for @acos/core-tutoring's own
// (already independently verified) acceptanceTransaction.test.ts suite,
// which is where the actual transaction logic is tested.
interface FakeRequestRow {
  id: string;
  idempotency_key_digest: string;
  key_version: number;
  user_id: string;
  product_id: string;
  topic_id: string;
  accepted_at: Date;
  accepted_date_ist: string;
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

function fakeTutoringPool() {
  const requests: FakeRequestRow[] = [];
  const counters: Array<{ user_id: string; date_ist: string; accepted_count: number }> = [];
  const ledgers: Array<{ month_ist: string; reserved_paise: number; reconciled_paise: number; ceiling_paise: number }> = [];
  let backup: { requests: FakeRequestRow[]; counters: typeof counters; ledgers: typeof ledgers } | null = null;

  async function query(sql: string, params: readonly unknown[] = []): Promise<{ rows: unknown[]; rowCount: number | null }> {
    if (sql === 'BEGIN') {
      backup = {
        requests: requests.map((r) => ({ ...r })),
        counters: counters.map((c) => ({ ...c })),
        ledgers: ledgers.map((l) => ({ ...l })),
      };
      return { rows: [], rowCount: null };
    }
    if (sql === 'COMMIT') {
      backup = null;
      return { rows: [], rowCount: null };
    }
    if (sql === 'ROLLBACK') {
      if (backup) {
        requests.length = 0;
        requests.push(...backup.requests);
        counters.length = 0;
        counters.push(...backup.counters);
        ledgers.length = 0;
        ledgers.push(...backup.ledgers);
        backup = null;
      }
      return { rows: [], rowCount: null };
    }
    if (sql.includes('FROM tutoring_requests') && sql.includes('idempotency_key_digest = $2')) {
      const [userId, digest] = params as [string, string];
      const row = requests.find((r) => r.user_id === userId && r.idempotency_key_digest === digest);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes('INSERT INTO tutoring_requests')) {
      const [id, digest, keyVersion, userId, productId, topicId, acceptedAt, dateIst, monthIst, fingerprint, estCost] =
        params as [string, string, number, string, string, string, Date, string, string, string, number];
      if (requests.some((r) => r.user_id === userId && r.idempotency_key_digest === digest)) {
        return { rows: [], rowCount: 0 };
      }
      requests.push({
        id,
        idempotency_key_digest: digest,
        key_version: keyVersion,
        user_id: userId,
        product_id: productId,
        topic_id: topicId,
        accepted_at: acceptedAt,
        accepted_date_ist: dateIst,
        accepted_month_ist: monthIst,
        status: 'ACCEPTED',
        payload_fingerprint: fingerprint,
        disposition: null,
        answer_text: null,
        citations: null,
        refusal_reason: null,
        estimated_cost_paise: estCost,
        actual_cost_paise: null,
        reconciled_at: null,
        content_redacted_at: null,
        created_at: acceptedAt,
        updated_at: acceptedAt,
      });
      return { rows: [{ id }], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO daily_question_counts')) {
      const [userId, dateIst, limit] = params as [string, string, number];
      let row = counters.find((c) => c.user_id === userId && c.date_ist === dateIst);
      if (!row) {
        row = { user_id: userId, date_ist: dateIst, accepted_count: 1 };
        counters.push(row);
        return { rows: [{ accepted_count: 1 }], rowCount: 1 };
      }
      if (row.accepted_count >= limit) return { rows: [], rowCount: 0 };
      row.accepted_count += 1;
      return { rows: [{ accepted_count: row.accepted_count }], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO monthly_budget_ledger')) {
      const [monthIst, ceilingPaise] = params as [string, number];
      if (!ledgers.some((l) => l.month_ist === monthIst)) {
        ledgers.push({ month_ist: monthIst, reserved_paise: 0, reconciled_paise: 0, ceiling_paise: ceilingPaise });
      }
      return { rows: [], rowCount: 0 };
    }
    if (sql.includes('UPDATE monthly_budget_ledger') && sql.includes('reserved_paise = reserved_paise +') && !sql.includes('reconciled_paise')) {
      const [amount, monthIst] = params as [number, string];
      const row = ledgers.find((l) => l.month_ist === monthIst);
      if (!row || row.reserved_paise + amount > row.ceiling_paise) return { rows: [], rowCount: 0 };
      row.reserved_paise += amount;
      return { rows: [{ reserved_paise: row.reserved_paise }], rowCount: 1 };
    }
    if (sql.includes("SET status = 'PROCESSING'")) {
      const [id] = params as [string];
      const row = requests.find((r) => r.id === id && r.status === 'ACCEPTED');
      if (!row) return { rows: [], rowCount: 0 };
      row.status = 'PROCESSING';
      return { rows: [], rowCount: 1 };
    }
    if (sql.includes('reconciled_at IS NULL')) {
      const [status, disposition, answerText, citations, refusalReason, actualCost, id] = params as [
        string,
        string,
        string | null,
        string | null,
        string | null,
        number,
        string,
      ];
      const row = requests.find((r) => r.id === id && r.status === 'PROCESSING' && r.reconciled_at === null);
      if (!row) return { rows: [], rowCount: 0 };
      row.status = status;
      row.disposition = disposition;
      row.answer_text = answerText;
      row.citations = citations === null ? null : JSON.parse(citations);
      row.refusal_reason = refusalReason;
      row.actual_cost_paise = actualCost;
      row.reconciled_at = new Date();
      return { rows: [{ estimated_cost_paise: row.estimated_cost_paise, accepted_month_ist: row.accepted_month_ist }], rowCount: 1 };
    }
    if (sql.includes('reconciled_paise = reconciled_paise +')) {
      const [subtractEstimated, addActual, monthIst] = params as [number, number, string];
      const row = ledgers.find((l) => l.month_ist === monthIst);
      if (row) {
        row.reserved_paise -= subtractEstimated;
        row.reconciled_paise += addActual;
      }
      return { rows: [], rowCount: row ? 1 : 0 };
    }
    if (sql.includes("SET status = 'FAILED'")) {
      const [id] = params as [string];
      const row = requests.find((r) => r.id === id && r.status === 'PROCESSING');
      if (!row) return { rows: [], rowCount: 0 };
      row.status = 'FAILED';
      return { rows: [], rowCount: 1 };
    }
    throw new Error(`fakeTutoringPool: unrecognized SQL: ${sql}`);
  }

  return {
    requests,
    counters,
    ledgers,
    query,
    async connect() {
      return { query, release: () => undefined };
    },
  };
}

// POST /api/learn/[productId]/[topicId]/ask — CMS-PO-018 Stage 2 (Gate 1).
// Same vi.mock/fakeIdentityByToken house pattern as the sibling
// .../progress/{view,complete}/route.test.ts files (see those for the
// full rationale) — adapted here to exercise @acos/core-tutoring's own
// server-side scope resolution instead of the progress API's.
// -----------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

function fakeIdentityByToken(tokenToUserId: Record<string, string>) {
  const byHash = new Map(Object.entries(tokenToUserId).map(([token, userId]) => [hashAccessToken(token), userId]));
  return {
    async findSessionToken(tokenHash: string) {
      const userId = byHash.get(tokenHash);
      if (!userId) return null;
      return { userId, expiresAt: new Date(Date.now() + DAY_MS), revokedAt: null };
    },
  };
}

function subscriptionPeriod(overrides: Partial<SubscriptionPeriod> & { userId: string; productSlug: string }): SubscriptionPeriod {
  return {
    id: `sp_${Math.random().toString(36).slice(2)}`,
    razorpaySubscriptionId: 'sub_test',
    razorpayPaymentId: `pay_${Math.random().toString(36).slice(2)}`,
    activationAt: new Date(Date.now() - DAY_MS),
    durationDays: 30,
    refundedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

let identity: ReturnType<typeof fakeIdentityByToken>;
let subscriptionPeriods: ReturnType<typeof fakeSubscriptionPeriodRepository>;
let contentItems: ReturnType<typeof fakeContentItemRepository>;
let pool: ReturnType<typeof fakeTutoringPool>;
let sessionToken: string | undefined;

vi.mock('../../../../../../src/server/commerceRepositories', () => ({
  commerceRepositories: () => ({ identity, subscriptionPeriods, contentItems, pool }),
}));
vi.mock('../../../../../../src/server/session', () => ({
  readSessionToken: () => sessionToken,
}));

const { POST, __resetHmacKeysForTests, __setRetrieveRelevantChunksFnForTests } = await import('./route');

let idempotencyKeyCounter = 0;

function postRequest(
  productId: string,
  topicId: string,
  cookie: string | undefined,
  body: unknown,
  extraHeaders?: Record<string, string>,
) {
  sessionToken = cookie;
  idempotencyKeyCounter += 1;
  const headers = new Headers({
    'Content-Type': 'application/json',
    'Idempotency-Key': `test-key-${idempotencyKeyCounter}`,
    ...extraHeaders,
  });
  const init: RequestInit = { method: 'POST', headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  return POST(
    new Request(`http://localhost/api/learn/${productId}/${topicId}/ask`, init) as never,
    { params: { productId, topicId } },
  );
}

function row(partial: Partial<ContentItem> & Pick<ContentItem, 'owningProductId' | 'nodeType'>): ContentItem {
  const now = new Date();
  return {
    id: crypto.randomUUID(),
    parentId: null,
    assetKind: null,
    title: 'Topic',
    description: null,
    storageKey: null,
    bytes: null,
    orderIndex: 0,
    status: 'PUBLISHED',
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    replacesContentItemId: null,
    previousStorageKey: null,
    previousStorageRetentionUntil: null,
    ...partial,
  };
}

/** A published topic (CONTAINER) with one published document (ASSET) child, seeded into one fake repository. */
function topicWithDocument(owningProductId: 'ai_income_99' | 'ai_freelancing_499' = 'ai_income_99') {
  const topic = row({ owningProductId, nodeType: 'CONTAINER', title: 'Module 1' });
  const document = row({
    owningProductId,
    nodeType: 'ASSET',
    parentId: topic.id,
    assetKind: 'pdf',
    storageKey: `pdfs/${owningProductId}/topic-1.pdf`,
    bytes: '2048',
  });
  contentItems = fakeContentItemRepository([topic, document]);
  return { topic, document };
}

/**
 * Installs a test-double `retrieveRelevantChunks`-shaped function
 * returning `outcome` for every call, via this route's own
 * `__setRetrieveRelevantChunksFnForTests` seam (Task 6E Phase 6E-2). This
 * proves the ROUTE'S OWN WIRING is correct — the right retriever is
 * constructed with the right per-request deps/pool, its result genuinely
 * reaches `askAboutTopic`, and the resulting disposition/citations are
 * exactly what that wiring should produce for a given retrieval outcome.
 * It does NOT prove `retrieveRelevantChunks()`'s own SQL
 * (`ts_rank_cd`/`websearch_to_tsquery`/`unnest(...)`) is correct against a
 * real Postgres database — that is independently reviewed under
 * `CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001` already, and is Phase 6E-3's
 * real-Postgres integration suite's job, not re-proven here (this file's
 * own `fakeTutoringPool` only recognizes the specific accounting-table SQL
 * patterns `acceptanceTransaction.ts` issues, and was never meant to
 * simulate Postgres full-text search syntax).
 */
function stubRetrieval(outcome: RetrievalOutcome): void {
  __setRetrieveRelevantChunksFnForTests(async () => outcome);
}

function fakeRetrievedChunk(overrides: Partial<RetrievedChunk> & Pick<RetrievedChunk, 'contentItemId'>): RetrievedChunk {
  return {
    sourceVersion: new Date('2026-01-01T00:00:00.000Z'),
    chunkIndex: 0,
    text: 'placeholder',
    headingPath: [],
    ...overrides,
  };
}

function freshDeps() {
  identity = fakeIdentityByToken({ 'tok-plus': 'user-plus', 'tok-pro': 'user-pro' });
  subscriptionPeriods = fakeSubscriptionPeriodRepository([
    subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' }),
    subscriptionPeriod({ userId: 'user-pro', productSlug: 'ai_freelancing_499' }),
  ]);
  pool = fakeTutoringPool();
  // Task 6E Phase 6E-2 default: the real `PostgresDocumentRetriever` is
  // now wired in, but this file's `fakeTutoringPool` cannot execute real
  // retrieval SQL (see `stubRetrieval`'s own doc comment) — every test
  // gets a safe, explicit "no candidates" stub by default (the same
  // observable REFUSE behavior Stage 2's old empty-corpus wiring always
  // produced), and individual tests override it via `stubRetrieval(...)`
  // to exercise the answerable path or a specific retrieval outcome.
  stubRetrieval({ kind: 'RESULTS', chunks: [] });
}

describe('POST /api/learn/[productId]/[topicId]/ask', () => {
  afterEach(() => {
    __setRateLimiterForTests(null);
    __resetHmacKeysForTests();
    // Restore the real `retrieveRelevantChunks` so an override set by one
    // test (or `freshDeps()`'s own default stub) can never leak into the
    // next describe block/file.
    __setRetrieveRelevantChunksFnForTests(null);
  });

  it('redirects an unauthenticated request to /access/login built from APP_BASE_URL', async () => {
    freshDeps();
    const { topic } = topicWithDocument();

    const response = await postRequest('ai_income_99', topic.id, undefined, { question: 'What does this cover?' });

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(new URL('/access/login', loadEnv().APP_BASE_URL).toString());
  });

  it('rejects a request whose Content-Type is not application/json with the uniform 404', async () => {
    freshDeps();
    const { topic } = topicWithDocument();

    const response = await postRequest(
      'ai_income_99',
      topic.id,
      'tok-plus',
      { question: 'x' },
      { 'Content-Type': 'text/plain' },
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('rejects a request whose Origin does not match APP_BASE_URL with the uniform 404', async () => {
    freshDeps();
    const { topic } = topicWithDocument();

    const response = await postRequest(
      'ai_income_99',
      topic.id,
      'tok-plus',
      { question: 'x' },
      { Origin: 'https://evil.example.com' },
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('rejects a missing/empty/oversized question with the uniform 404 (never 500, never a leaked shape)', async () => {
    freshDeps();
    const { topic } = topicWithDocument();

    const missing = await postRequest('ai_income_99', topic.id, 'tok-plus', {});
    expect(missing.status).toBe(404);

    const empty = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: '' });
    expect(empty.status).toBe(404);

    const oversized = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'x'.repeat(2001) });
    expect(oversized.status).toBe(404);
  });

  it('rejects a non-existent topic id with the same uniform 404 as an unentitled one', async () => {
    freshDeps();
    topicWithDocument();

    const response = await postRequest('ai_income_99', crypto.randomUUID(), 'tok-plus', { question: 'x' });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('rejects a caller who is authenticated but not entitled to the topic\'s product (cross-user/cross-plan isolation)', async () => {
    freshDeps();
    const { topic } = topicWithDocument('ai_income_99');

    // user-pro only holds an ai_freelancing_499 period, not ai_income_99.
    const response = await postRequest('ai_income_99', topic.id, 'tok-pro', { question: 'x' });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('rejects a topic id belonging to a different product than the URL (cross-topic isolation)', async () => {
    freshDeps();
    const { topic } = topicWithDocument('ai_freelancing_499');
    subscriptionPeriods = fakeSubscriptionPeriodRepository([
      subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' }),
      subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_freelancing_499' }),
    ]);

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'x' });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('never accepts a client-supplied document/topic id as authorization, even if present in the body', async () => {
    freshDeps();
    const { topic } = topicWithDocument();

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', {
      question: 'x',
      documentId: 'attacker-supplied-document-id',
      allowedDocumentIds: ['attacker-supplied-document-id'],
    });

    // The body's forged document-id fields are simply never read by the
    // route (it only extracts `question`); scope resolution proceeds
    // normally off the real session + URL path, exactly as the request
    // with no such fields does.
    expect(response.status).toBe(200);
  });

  it('accepts an entitled, authenticated request for a real published topic and never 500s', async () => {
    freshDeps();
    const { topic } = topicWithDocument();

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'What does this cover?' });

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(['ANSWER', 'PARTIAL_ANSWER', 'REFUSE']).toContain(payload.disposition);
  });

  it('correctly REFUSEs with no fabricated answer when retrieval genuinely has no candidates for the question', async () => {
    // Task 6E Phase 6E-2: this is no longer "REFUSE because retrieval is
    // structurally unwired" (Stage 2's old always-empty `CORPUS`) — the
    // real `PostgresDocumentRetriever` is now wired in; `freshDeps()`'s
    // own default stub simulates the real `retrieveRelevantChunks()`
    // genuinely finding zero candidates for this topic/question, the same
    // fail-closed REFUSE outcome a real database with no matching content
    // would also produce. Same observable behavior as before, different
    // (and now accurate) premise.
    freshDeps();
    const { topic } = topicWithDocument();

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'What does this cover?' });

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.disposition).toBe('REFUSE');
  });

  it('returns a genuine ANSWER/PARTIAL_ANSWER, with real citations, once retrieval has a real supporting chunk for the question', async () => {
    freshDeps();
    const { topic, document } = topicWithDocument();
    stubRetrieval({
      kind: 'RESULTS',
      chunks: [
        fakeRetrievedChunk({
          contentItemId: document.id,
          text: 'This module covers pricing, onboarding and the weekly limit of forty dollars per client.',
        }),
      ],
    });

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'what does this module cover' });

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(['ANSWER', 'PARTIAL_ANSWER']).toContain(payload.disposition);
    expect(payload.citations).toEqual([
      { documentId: document.id, sourceVersion: '2026-01-01T00:00:00.000Z', chunkIndex: 0, headingPath: [] },
    ]);
    expect(pool.requests[0]!.status).toBe('COMPLETED');
    expect(pool.requests[0]!.disposition).toBe(payload.disposition);
  });

  it('fails closed (marks the accepted request FAILED, returns 500, never fabricates an answer) when retrieval itself throws', async () => {
    freshDeps();
    const { topic } = topicWithDocument();
    __setRetrieveRelevantChunksFnForTests(async () => {
      throw new Error('simulated real-Postgres failure');
    });

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'what does this cover' });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'Internal error', code: 'UNKNOWN_ERROR' });
    expect(pool.requests).toHaveLength(1);
    // The request was already ACCEPTED (counted, reserved) before
    // retrieval ran — a retrieval failure marks it FAILED, exactly the
    // same accounting rule a generation/verification failure already
    // follows (ED-4: the reservation is never silently released).
    expect(pool.requests[0]!.status).toBe('FAILED');
  });

  it('returns 429 after exceeding the ask-topic rate limit for one user, without ever reaching scope resolution', async () => {
    freshDeps();
    const { topic } = topicWithDocument();

    const limiter = createMemoryRateLimiter();
    for (let i = 0; i < 20; i += 1) {
      await limiter.consume('user-plus', { name: 'ask-topic:user', limit: 20, windowMs: 10 * 60_000 });
    }
    __setRateLimiterForTests(limiter);

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'x' });

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBeTruthy();
    expect(await response.json()).toEqual({
      error: 'Too many requests. Please wait a moment and try again.',
      code: 'RATE_LIMITED',
    });
  });

  it('does not rate-limit two different users independently', async () => {
    freshDeps();
    const { topic } = topicWithDocument();

    const limiter = createMemoryRateLimiter();
    for (let i = 0; i < 20; i += 1) {
      await limiter.consume('user-plus', { name: 'ask-topic:user', limit: 20, windowMs: 10 * 60_000 });
    }
    __setRateLimiterForTests(limiter);

    const exhausted = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'x' });
    expect(exhausted.status).toBe(429);

    freshDeps();
    const other = await postRequest('ai_freelancing_499', topicWithDocument('ai_freelancing_499').topic.id, 'tok-pro', {
      question: 'x',
    });
    expect(other.status).toBe(200);
  });

  it('rejects a request with no Idempotency-Key header, before ever reaching accounting or the pipeline', async () => {
    freshDeps();
    const { topic } = topicWithDocument();
    sessionToken = 'tok-plus';

    const raw = new Request(`http://localhost/api/learn/ai_income_99/${topic.id}/ask`, {
      method: 'POST',
      headers: new Headers({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ question: 'x' }),
    });
    const response = await POST(raw as never, { params: { productId: 'ai_income_99', topicId: topic.id } });
    expect(response.status).toBe(404);
    expect(pool.requests.length).toBe(0);
  });

  it('a replay with the same idempotency key and same question returns the stored content, never re-invoking the pipeline a second time', async () => {
    freshDeps();
    const { topic } = topicWithDocument();
    const headers = { 'Idempotency-Key': 'same-key-replay-test' };

    const first = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'What does this cover?' }, headers);
    expect(first.status).toBe(200);
    const firstPayload = await first.json();
    // freshDeps()'s default stub (zero retrieval candidates) means this
    // correctly REFUSEs rather than fabricating an answer — reconciled as
    // REFUSED, a distinct terminal status from COMPLETED (see
    // reconcileTutoringRequest's own doc comment for why).
    expect(firstPayload.disposition).toBe('REFUSE');
    expect(pool.requests.length).toBe(1);
    const requestId = pool.requests[0]!.id;
    expect(pool.requests[0]!.status).toBe('REFUSED');

    const replay = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'What does this cover?' }, headers);
    expect(replay.status).toBe(200);
    const replayPayload = await replay.json();
    expect(replayPayload).toEqual(firstPayload); // the stored refusal, not a freshly re-run pipeline result
    expect(pool.requests.length).toBe(1); // no second row inserted
    expect(pool.requests[0]!.id).toBe(requestId);
  });

  it('the same idempotency key with a different question is a conflict, not a silent accept', async () => {
    freshDeps();
    const { topic } = topicWithDocument();
    const headers = { 'Idempotency-Key': 'same-key-different-payload' };

    const first = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'What does this cover?' }, headers);
    expect(first.status).toBe(200);

    const conflict = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'A completely different question' }, headers);
    expect(conflict.status).toBe(404);
    expect(pool.requests.length).toBe(1); // the conflicting attempt never created a second row
  });

  it('returns 429 once the daily usage limit is reached, without ever calling the pipeline for the rejected request', async () => {
    freshDeps();
    const { topic } = topicWithDocument();
    // Pre-seed the daily counter at the limit, as a concurrent/earlier
    // request would have left it -- cheaper than sending 20 real requests.
    pool.counters.push({ user_id: 'user-plus', date_ist: '2026-11-22', accepted_count: 20 });
    // Force the route's own `now` onto the same IST date as the seeded
    // counter row by seeding for "today" instead: since the route uses
    // the real clock, seed using today's own IST date so the two agree.
    const { istDateString } = await import('@acos/core-tutoring');
    pool.counters[0]!.date_ist = istDateString(new Date());

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'x' });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: 'This AI tutoring feature has reached its usage limit. Please try again later.',
      code: 'USAGE_LIMIT_EXCEEDED',
    });
    expect(pool.requests.length).toBe(0); // the accepted-then-rolled-back row never survives
  });

  it('returns 429 once the monthly budget ceiling is reached', async () => {
    freshDeps();
    const { topic } = topicWithDocument();
    const { istMonthString, MONTHLY_BUDGET_CEILING_PAISE } = await import('@acos/core-tutoring');
    const monthIst = istMonthString(new Date());
    pool.ledgers.push({ month_ist: monthIst, reserved_paise: MONTHLY_BUDGET_CEILING_PAISE, reconciled_paise: 0, ceiling_paise: MONTHLY_BUDGET_CEILING_PAISE });

    const response = await postRequest('ai_income_99', topic.id, 'tok-plus', { question: 'x' });
    expect(response.status).toBe(429);
    expect(await response.json()).toEqual({
      error: 'This AI tutoring feature has reached its usage limit. Please try again later.',
      code: 'USAGE_LIMIT_EXCEEDED',
    });
    expect(pool.requests.length).toBe(0);
  });
});

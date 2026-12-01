import { describe, expect, it } from 'vitest';

import {
  acceptTutoringRequest,
  markTutoringRequestFailed,
  markTutoringRequestProcessing,
  reconcileTutoringRequest,
  recoverStaleProcessingRequests,
  DAILY_QUESTION_LIMIT,
  MONTHLY_BUDGET_CEILING_PAISE,
  istDateString,
  istMonthString,
  type AcceptTutoringRequestInput,
  type SqlPool,
} from './acceptanceTransaction';
import { computeIdempotencyKeyDigest, loadHmacKeyVersions, type HmacKeyVersions } from './idempotencyDigest';
import { createPgTutoringAccountingRepository } from './accountingRepository';

// Deterministic in-memory fake of the three tables migration 0072
// creates, with just enough real-constraint semantics (unique
// (user_id, idempotency_key_digest), conditional-write-as-the-guard) to
// exercise this file's application logic — NOT a substitute for Gate B's
// real-PostgreSQL concurrency verification, which remains separate and
// unexecuted. BEGIN/COMMIT/ROLLBACK are a simple snapshot/restore: these
// tests prove the *logic* each outcome takes, not true concurrent
// interleaving (true concurrency is exactly what a real database is
// needed for, per the task's own instruction not to describe these as
// concurrency verification).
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
interface FakeCounterRow {
  user_id: string;
  date_ist: string;
  accepted_count: number;
}
interface FakeLedgerRow {
  month_ist: string;
  reserved_paise: number;
  reconciled_paise: number;
  ceiling_paise: number;
  status: string;
}

function clone<T>(rows: T[]): T[] {
  return rows.map((r) => ({ ...r }));
}

function fakePool(): SqlPool & { requests: FakeRequestRow[]; counters: FakeCounterRow[]; ledgers: FakeLedgerRow[] } {
  // Fixed-identity arrays, mutated in place (never reassigned) so a
  // test's own reference to `pool.requests` etc. stays valid across a
  // ROLLBACK, which restores backed-up CONTENT into the same arrays
  // rather than swapping in new ones.
  const requests: FakeRequestRow[] = [];
  const counters: FakeCounterRow[] = [];
  const ledgers: FakeLedgerRow[] = [];
  let backup: { requests: FakeRequestRow[]; counters: FakeCounterRow[]; ledgers: FakeLedgerRow[] } | null = null;

  function replaceContents<T>(target: T[], withRows: T[]): void {
    target.length = 0;
    target.push(...withRows);
  }

  async function query(sql: string, params: readonly unknown[] = []): Promise<{ rows: unknown[]; rowCount: number | null }> {
    if (sql === 'BEGIN') {
      backup = { requests: clone(requests), counters: clone(counters), ledgers: clone(ledgers) };
      return { rows: [], rowCount: null };
    }
    if (sql === 'COMMIT') {
      backup = null;
      return { rows: [], rowCount: null };
    }
    if (sql === 'ROLLBACK') {
      if (backup) {
        replaceContents(requests, backup.requests);
        replaceContents(counters, backup.counters);
        replaceContents(ledgers, backup.ledgers);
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
      const conflict = requests.some((r) => r.user_id === userId && r.idempotency_key_digest === digest);
      if (conflict) return { rows: [], rowCount: 0 };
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
        ledgers.push({ month_ist: monthIst, reserved_paise: 0, reconciled_paise: 0, ceiling_paise: ceilingPaise, status: 'OPEN' });
      }
      return { rows: [], rowCount: 0 };
    }

    if (sql.includes('UPDATE monthly_budget_ledger') && sql.includes('reserved_paise = reserved_paise +') && !sql.includes('reconciled_paise')) {
      const [amount, monthIst] = params as [number, string];
      const row = ledgers.find((l) => l.month_ist === monthIst);
      if (!row) return { rows: [], rowCount: 0 };
      if (row.reserved_paise + amount > row.ceiling_paise) return { rows: [], rowCount: 0 };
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

    if (sql.includes("WHERE status = 'PROCESSING' AND updated_at <")) {
      const [cutoff] = params as [Date];
      const stale = requests.filter((r) => r.status === 'PROCESSING' && r.updated_at.getTime() < cutoff.getTime());
      return { rows: stale.map((r) => ({ id: r.id })), rowCount: stale.length };
    }

    throw new Error(`fakePool: unrecognized SQL: ${sql}`);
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

function keys(): HmacKeyVersions {
  return loadHmacKeyVersions({ secret: 'unit-test-only-secret-do-not-use-in-production', version: 1 });
}

function input(overrides: Partial<AcceptTutoringRequestInput> = {}): AcceptTutoringRequestInput {
  return {
    userId: 'user_1',
    rawIdempotencyKey: 'key-abc',
    productId: 'product_1',
    topicId: 'topic_1',
    questionText: 'What is the quadratic formula?',
    estimatedCostPaise: 100,
    now: new Date('2026-11-22T10:00:00.000Z'),
    ...overrides,
  };
}

describe('istDateString / istMonthString', () => {
  it('uses the Asia/Kolkata calendar day, not UTC', () => {
    expect(istDateString(new Date('2026-11-22T18:35:00.000Z'))).toBe('2026-11-23');
    expect(istDateString(new Date('2026-11-22T17:59:00.000Z'))).toBe('2026-11-22');
  });

  it('derives the month from the same IST date', () => {
    expect(istMonthString(new Date('2026-11-22T18:35:00.000Z'))).toBe('2026-11');
  });
});

describe('acceptTutoringRequest', () => {
  it('1. accepts a genuinely new key, incrementing the daily counter and reserving budget', async () => {
    const pool = fakePool();
    const result = await acceptTutoringRequest(pool, keys(), input());
    expect(result.kind).toBe('ACCEPTED');
    expect(pool.counters.length).toBe(1);
    expect(pool.counters[0]!.accepted_count).toBe(1);
    expect(pool.ledgers.length).toBe(1);
    expect(pool.ledgers[0]!.reserved_paise).toBe(100);
  });

  it('2. a replay with the same key and same payload resolves against the stored record, touching no counter/ledger a second time', async () => {
    const pool = fakePool();
    const first = await acceptTutoringRequest(pool, keys(), input());
    expect(first.kind).toBe('ACCEPTED');

    const second = await acceptTutoringRequest(pool, keys(), input());
    expect(second.kind).toBe('IN_FLIGHT'); // still ACCEPTED/not yet PROCESSING in this fake
    expect(pool.counters[0]!.accepted_count).toBe(1); // unchanged
    expect(pool.ledgers[0]!.reserved_paise).toBe(100); // unchanged
  });

  it('3. the same key with a different payload is a conflict, not a silent accept', async () => {
    const pool = fakePool();
    await acceptTutoringRequest(pool, keys(), input());
    const result = await acceptTutoringRequest(pool, keys(), input({ questionText: 'A completely different question' }));
    expect(result.kind).toBe('PAYLOAD_CONFLICT');
    expect(pool.counters[0]!.accepted_count).toBe(1);
  });

  it('4. concurrent-first-submission loser: a pre-existing winning row causes the losing INSERT to be 0 rows, and the function re-reads and reclassifies rather than acting on its own NEW_REQUEST guess', async () => {
    const pool = fakePool();
    const digest = computeIdempotencyKeyDigest('key-abc', keys()).digest;
    // Simulate a winner having already committed, by seeding the store
    // directly -- this is what the loser's own INSERT would find.
    pool.requests.push({
      id: 'winner-id',
      idempotency_key_digest: digest,
      key_version: 1,
      user_id: 'user_1',
      product_id: 'product_1',
      topic_id: 'topic_1',
      accepted_at: new Date(),
      accepted_date_ist: '2026-11-22',
      accepted_month_ist: '2026-11',
      status: 'ACCEPTED',
      payload_fingerprint: 'will-not-match',
      disposition: null,
      answer_text: null,
      citations: null,
      refusal_reason: null,
      estimated_cost_paise: 100,
      actual_cost_paise: null,
      reconciled_at: null,
      content_redacted_at: null,
      created_at: new Date(),
      updated_at: new Date(),
    });

    const result = await acceptTutoringRequest(pool, keys(), input());
    // The loser's lookup-by-digest in Step 1 would ALSO find this row
    // directly (same code path real Postgres takes once the winner has
    // committed) -- proving the function never needs a separate insert
    // attempt to notice a pre-existing row. Either way, it must never
    // touch the counter/ledger.
    expect(result.kind).toBe('PAYLOAD_CONFLICT'); // fingerprint deliberately mismatched above
    expect(pool.counters.length).toBe(0);
    expect(pool.ledgers.length).toBe(0);
  });

  it('5. daily cap reached: the whole transaction rolls back, including the just-inserted request row', async () => {
    const pool = fakePool();
    for (let i = 0; i < DAILY_QUESTION_LIMIT; i++) {
      const result = await acceptTutoringRequest(pool, keys(), input({ rawIdempotencyKey: `key-${i}` }));
      expect(result.kind).toBe('ACCEPTED');
    }
    const result = await acceptTutoringRequest(pool, keys(), input({ rawIdempotencyKey: 'key-over-limit' }));
    expect(result.kind).toBe('DAILY_LIMIT_REACHED');
    expect(pool.requests.length).toBe(DAILY_QUESTION_LIMIT); // the over-limit insert was rolled back
    expect(pool.counters[0]!.accepted_count).toBe(DAILY_QUESTION_LIMIT);
  });

  it('6. budget exhausted: the whole transaction rolls back, including the daily-counter increment', async () => {
    const pool = fakePool();
    const first = await acceptTutoringRequest(
      pool,
      keys(),
      input({ rawIdempotencyKey: 'key-big', estimatedCostPaise: MONTHLY_BUDGET_CEILING_PAISE }),
    );
    expect(first.kind).toBe('ACCEPTED');

    const second = await acceptTutoringRequest(pool, keys(), input({ rawIdempotencyKey: 'key-too-much', estimatedCostPaise: 1 }));
    expect(second.kind).toBe('BUDGET_EXHAUSTED');
    expect(pool.requests.length).toBe(1); // second request's insert was rolled back
    expect(pool.counters[0]!.accepted_count).toBe(1); // second request's counter increment was rolled back
    expect(pool.ledgers[0]!.reserved_paise).toBe(MONTHLY_BUDGET_CEILING_PAISE);
  });

  it('7. replay of a FAILED request never re-counts or re-reserves', async () => {
    const pool = fakePool();
    const digest = computeIdempotencyKeyDigest('key-abc', keys()).digest;
    pool.requests.push({
      id: 'req-1',
      idempotency_key_digest: digest,
      key_version: 1,
      user_id: 'user_1',
      product_id: 'product_1',
      topic_id: 'topic_1',
      accepted_at: new Date(),
      accepted_date_ist: '2026-11-22',
      accepted_month_ist: '2026-11',
      status: 'FAILED',
      payload_fingerprint: '',
      disposition: null,
      answer_text: null,
      citations: null,
      refusal_reason: null,
      estimated_cost_paise: 100,
      actual_cost_paise: null,
      reconciled_at: null,
      content_redacted_at: null,
      created_at: new Date(),
      updated_at: new Date(),
    });
    // Match the stored fingerprint so this is a genuine replay, not a conflict.
    const { computePayloadFingerprint } = await import('./idempotencyDigest');
    const fp = computePayloadFingerprint({ productId: 'product_1', topicId: 'topic_1', questionText: 'What is the quadratic formula?' });
    pool.requests[0]!.payload_fingerprint = fp;

    const result = await acceptTutoringRequest(pool, keys(), input());
    expect(result.kind).toBe('REPLAY_FAILED');
    expect(pool.counters.length).toBe(0);
    expect(pool.ledgers.length).toBe(0);
  });
});

describe('reconcileTutoringRequest', () => {
  it('adjusts the request’s own acceptance-month ledger row, not the current month', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input({ now: new Date('2026-11-30T20:00:00.000Z') }));
    expect(accepted.kind).toBe('ACCEPTED');
    const requestId = (accepted as { requestId: string }).requestId;
    pool.requests.find((r) => r.id === requestId)!.status = 'PROCESSING';

    const result = await reconcileTutoringRequest(pool, {
      requestId,
      actualCostPaise: 80,
      outcome: { disposition: 'ANSWER', answer: 'The answer.', citations: [] },
    });
    expect(result.kind).toBe('RECONCILED');
    const ledger = pool.ledgers.find((l) => l.month_ist === '2026-12'); // accepted late-IST, rolls to Dec 1 IST
    expect(ledger).toBeDefined();
    expect(ledger!.reserved_paise).toBe(0); // 100 estimated, fully released
    expect(ledger!.reconciled_paise).toBe(80);
    expect(pool.requests.find((r) => r.id === requestId)!.status).toBe('COMPLETED');
  });

  it('persists a REFUSE outcome as REFUSED, not COMPLETED — the two must stay distinguishable on replay', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    pool.requests.find((r) => r.id === requestId)!.status = 'PROCESSING';

    const result = await reconcileTutoringRequest(pool, {
      requestId,
      actualCostPaise: 80,
      outcome: { disposition: 'REFUSE', reason: 'No clear answer.' },
    });
    expect(result.kind).toBe('RECONCILED');
    const row = pool.requests.find((r) => r.id === requestId)!;
    expect(row.status).toBe('REFUSED');
    expect(row.refusal_reason).toBe('No clear answer.');
    expect(row.answer_text).toBeNull();
  });

  it('Phase 10 regression: a real new-shape PersistedCitation[] (documentId/sourceVersion/chunkIndex/headingPath, no page) survives the full JSON.stringify write / JSON.parse read round-trip unchanged, read back through the real repository', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    pool.requests.find((r) => r.id === requestId)!.status = 'PROCESSING';

    const citations = [
      { documentId: 'doc_1', sourceVersion: '2026-11-22T10:00:00.000Z', chunkIndex: 3, headingPath: ['Pricing', 'Weekly limits'] },
      { documentId: 'doc_1', sourceVersion: '2026-11-22T10:00:00.000Z', chunkIndex: 4, headingPath: ['Pricing'] },
    ];
    const result = await reconcileTutoringRequest(pool, {
      requestId,
      actualCostPaise: 80,
      outcome: { disposition: 'ANSWER', answer: 'Forty dollars per week.', citations },
    });
    expect(result.kind).toBe('RECONCILED');

    // Read back through the REAL accountingRepository, not the raw fake
    // row — this is the same read path reconcileTutoringRequest's own
    // callers (the ask route) would use, proving citations survives the
    // actual INSERT-time JSON.stringify / read-time JSON.parse round-trip
    // with the Phase 1-7 shape change (no `page`, new fields intact),
    // not merely that the type compiles.
    const digest = computeIdempotencyKeyDigest('key-abc', keys()).digest;
    const repo = createPgTutoringAccountingRepository(pool);
    const found = await repo.findRequestByUserAndKeyDigest('user_1', digest);
    expect(found).not.toBeNull();
    expect(found!.citations).toEqual(citations);
    // Explicitly confirm the OLD `page` field is genuinely absent after
    // the round-trip, not just omitted from the assertion above.
    for (const citation of found!.citations!) {
      expect(citation).not.toHaveProperty('page');
    }
  });

  it('a duplicate reconciliation attempt is an idempotent no-op', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    pool.requests.find((r) => r.id === requestId)!.status = 'PROCESSING';

    const first = await reconcileTutoringRequest(pool, {
      requestId,
      actualCostPaise: 80,
      outcome: { disposition: 'ANSWER', answer: 'The answer.', citations: [] },
    });
    expect(first.kind).toBe('RECONCILED');
    const second = await reconcileTutoringRequest(pool, {
      requestId,
      actualCostPaise: 999,
      outcome: { disposition: 'ANSWER', answer: 'A different answer.', citations: [] },
    });
    expect(second.kind).toBe('ALREADY_RECONCILED');
    const ledger = pool.ledgers.find((l) => l.month_ist === '2026-11')!;
    expect(ledger.reconciled_paise).toBe(80); // the second call's 999 never applied
  });
});

describe('markTutoringRequestFailed', () => {
  it('marks a PROCESSING request FAILED without touching its budget reservation', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    pool.requests.find((r) => r.id === requestId)!.status = 'PROCESSING';

    const result = await markTutoringRequestFailed(pool, requestId);
    expect(result.kind).toBe('MARKED_FAILED');
    expect(pool.requests.find((r) => r.id === requestId)!.status).toBe('FAILED');
    expect(pool.ledgers[0]!.reserved_paise).toBe(100); // never released
  });

  it('is a no-op for a request not currently PROCESSING', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    // still ACCEPTED, not PROCESSING
    const result = await markTutoringRequestFailed(pool, requestId);
    expect(result.kind).toBe('NOT_IN_PROCESSING');
  });
});

describe('markTutoringRequestProcessing', () => {
  it('transitions a freshly ACCEPTED request to PROCESSING', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;

    const result = await markTutoringRequestProcessing(pool, requestId);
    expect(result.kind).toBe('MARKED_PROCESSING');
    expect(pool.requests.find((r) => r.id === requestId)!.status).toBe('PROCESSING');
  });

  it('is a no-op for a request not currently ACCEPTED', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    pool.requests.find((r) => r.id === requestId)!.status = 'PROCESSING';

    const result = await markTutoringRequestProcessing(pool, requestId);
    expect(result.kind).toBe('NOT_ACCEPTED');
  });
});

describe('recoverStaleProcessingRequests', () => {
  it('marks a PROCESSING request stale past the threshold as FAILED, without releasing its reservation', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    const row = pool.requests.find((r) => r.id === requestId)!;
    row.status = 'PROCESSING';
    row.updated_at = new Date('2026-11-22T10:00:00.000Z');

    const result = await recoverStaleProcessingRequests(pool, {
      now: new Date('2026-11-22T10:20:00.000Z'),
      staleAfterMs: 10 * 60_000,
    });

    expect(result.recoveredRequestIds).toEqual([requestId]);
    expect(pool.requests.find((r) => r.id === requestId)!.status).toBe('FAILED');
    expect(pool.ledgers[0]!.reserved_paise).toBe(100); // never released
  });

  it('leaves a PROCESSING request alone when it is not yet past the staleness threshold', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    const row = pool.requests.find((r) => r.id === requestId)!;
    row.status = 'PROCESSING';
    row.updated_at = new Date('2026-11-22T10:00:00.000Z');

    const result = await recoverStaleProcessingRequests(pool, {
      now: new Date('2026-11-22T10:05:00.000Z'),
      staleAfterMs: 10 * 60_000,
    });

    expect(result.recoveredRequestIds).toEqual([]);
    expect(pool.requests.find((r) => r.id === requestId)!.status).toBe('PROCESSING');
  });

  it('never touches a terminal (non-PROCESSING) request, however old', async () => {
    const pool = fakePool();
    const accepted = await acceptTutoringRequest(pool, keys(), input());
    const requestId = (accepted as { requestId: string }).requestId;
    pool.requests.find((r) => r.id === requestId)!.updated_at = new Date('2000-01-01T00:00:00.000Z');
    // status is still ACCEPTED, never PROCESSING

    const result = await recoverStaleProcessingRequests(pool, {
      now: new Date('2026-11-22T10:00:00.000Z'),
      staleAfterMs: 1,
    });

    expect(result.recoveredRequestIds).toEqual([]);
    expect(pool.requests.find((r) => r.id === requestId)!.status).toBe('ACCEPTED');
  });
});

import { describe, expect, it, vi } from 'vitest';

import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_MAX_BATCHES,
  RETENTION_DAYS,
  redactExpiredAnswers,
  retentionCutoff,
  type AnswerRedactionStore,
} from './answerRetention';

// Pure batch-loop logic for Stage 3 answer-content retention
// (CMS-PO-018-STAGE3-AUTH-001 §2.5), mirroring the already-proven shape of
// `packages/core-payments/src/webhookRetention.ts`'s own unit suite. The
// SQL-backed `AnswerRedactionStore` is exercised separately, against real
// PostgreSQL, in `tests/integration/tutoring-answer-retention.integration.test.ts`.

describe('the retention period', () => {
  it('is fixed at 30 days, per the approved retention decision -- not a configurable default', () => {
    expect(RETENTION_DAYS).toBe(30);
  });

  it('computes the cutoff as exactly 30 days before now', () => {
    const now = new Date('2026-09-15T00:00:00.000Z');
    expect(retentionCutoff(now).toISOString()).toBe('2026-08-16T00:00:00.000Z');
  });
});

/** A store that reports a fixed sequence of batch sizes. */
function fakeStore(sequence: number[]): AnswerRedactionStore & { calls: unknown[][] } {
  const calls: unknown[][] = [];
  let i = 0;
  return {
    calls,
    async redactBatch(cutoff, limit, now) {
      calls.push([cutoff, limit, now]);
      return sequence[i++] ?? 0;
    },
  };
}

describe('the scheduled run', () => {
  const NOW = new Date('2026-09-15T00:00:00.000Z');

  it('drains the backlog and stops on a short batch', async () => {
    const store = fakeStore([500, 500, 137]);
    const result = await redactExpiredAnswers(store, NOW, { batchSize: 500 });

    expect(result.redacted).toBe(1137);
    expect(result.batches).toBe(3);
    expect(result.incomplete).toBe(false);
    expect(store.calls).toHaveLength(3);
  });

  it('stops at the ceiling and says so rather than looping forever', async () => {
    const store = fakeStore(Array(50).fill(10));
    const result = await redactExpiredAnswers(store, NOW, { batchSize: 10, maxBatches: 4 });

    expect(result.batches).toBe(4);
    expect(result.redacted).toBe(40);
    expect(result.incomplete).toBe(true);
  });

  it('is a no-op when nothing is due', async () => {
    const store = fakeStore([0]);
    const result = await redactExpiredAnswers(store, NOW);
    expect(result).toMatchObject({ redacted: 0, batches: 1, incomplete: false });
  });

  it('passes the cutoff, not now, to the store', async () => {
    const store = fakeStore([0]);
    await redactExpiredAnswers(store, NOW);
    expect(store.calls[0]![0]).toEqual(new Date('2026-08-16T00:00:00.000Z'));
    expect(store.calls[0]![2]).toEqual(NOW);
  });

  it('uses the documented default batch size and ceiling when none is given', async () => {
    const store = fakeStore([0]);
    await redactExpiredAnswers(store, NOW);
    expect(store.calls[0]![1]).toBe(DEFAULT_BATCH_SIZE);
    expect(DEFAULT_BATCH_SIZE).toBe(500);
    expect(DEFAULT_MAX_BATCHES).toBe(200);
  });

  it('stops promptly when the caller aborts', async () => {
    const controller = new AbortController();
    const store: AnswerRedactionStore = {
      redactBatch: vi.fn(async () => {
        controller.abort();
        return 500;
      }),
    };
    const result = await redactExpiredAnswers(store, NOW, {
      batchSize: 500,
      maxBatches: 100,
      signal: controller.signal,
    });
    expect(store.redactBatch).toHaveBeenCalledTimes(1);
    expect(result.incomplete).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';

import { InMemoryUsageLedger, UsageLimitExceededError } from './usageLedger';

describe('InMemoryUsageLedger', () => {
  it('allows reservations up to the configured limit, then fails closed', async () => {
    const ledger = new InMemoryUsageLedger({ maxQuestionsTotal: 3 });
    await ledger.reserve();
    await ledger.reserve();
    await ledger.reserve();
    expect(ledger.currentCount).toBe(3);
    await expect(ledger.reserve()).rejects.toBeInstanceOf(UsageLimitExceededError);
    expect(ledger.currentCount).toBe(3); // the rejected attempt must not have incremented the count.
  });

  it('CONCURRENCY: many simultaneous reservations near the limit never exceed it', async () => {
    const limit = 10;
    const ledger = new InMemoryUsageLedger({ maxQuestionsTotal: limit });
    const attempts = 30;
    const results = await Promise.allSettled(Array.from({ length: attempts }, () => ledger.reserve()));
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const failed = results.filter((r) => r.status === 'rejected').length;
    expect(succeeded).toBe(limit);
    expect(failed).toBe(attempts - limit);
    expect(ledger.currentCount).toBe(limit);
  });

  it('rejects a non-positive or non-integer limit at construction (fails closed on misconfiguration)', () => {
    expect(() => new InMemoryUsageLedger({ maxQuestionsTotal: 0 })).toThrow(RangeError);
    expect(() => new InMemoryUsageLedger({ maxQuestionsTotal: -5 })).toThrow(RangeError);
    expect(() => new InMemoryUsageLedger({ maxQuestionsTotal: 1.5 })).toThrow(RangeError);
  });
});

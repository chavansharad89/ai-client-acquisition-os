import { describe, expect, it } from 'vitest';

import { fakeContentItemProgressRepository } from './testing/fakeContentItemProgressRepository';

// Unit tests against the in-memory fake, mirroring
// contentItemRepository.test.ts's own convention for this package
// (that file's tests run exclusively against fakeContentItemRepository,
// never a real Postgres connection -- real-DB behavior for this domain
// is instead proven in
// tests/integration/cms-content-item-progress.integration.test.ts,
// which is where the real-concurrency case for this repository also
// lives, per that file's existing ownership of this table's real-DB
// coverage).

describe('ContentItemProgressRepository (content_item_progress upserts)', () => {
  it('recordView creates an IN_PROGRESS row on first call', async () => {
    const repo = fakeContentItemProgressRepository();

    const progress = await repo.recordView('user_1', 'asset_1');

    expect(progress.userId).toBe('user_1');
    expect(progress.contentItemId).toBe('asset_1');
    expect(progress.status).toBe('IN_PROGRESS');
    expect(progress.completedAt).toBeNull();
    expect(progress.firstViewedAt).toEqual(progress.lastViewedAt);
  });

  it("recordView updates last_viewed_at without touching an existing COMPLETED status or completed_at", async () => {
    const repo = fakeContentItemProgressRepository();

    const completed = await repo.markComplete('user_2', 'asset_2');
    expect(completed.status).toBe('COMPLETED');
    expect(completed.completedAt).not.toBeNull();

    // Ensure recordView's timestamp can actually move relative to the
    // markComplete call above.
    await new Promise((resolve) => setTimeout(resolve, 2));

    const viewed = await repo.recordView('user_2', 'asset_2');

    expect(viewed.status).toBe('COMPLETED');
    expect(viewed.completedAt).toEqual(completed.completedAt);
    expect(viewed.lastViewedAt.getTime()).toBeGreaterThanOrEqual(completed.lastViewedAt.getTime());
  });

  it('markComplete sets status COMPLETED and completed_at on first call', async () => {
    const repo = fakeContentItemProgressRepository();

    const progress = await repo.markComplete('user_3', 'asset_3');

    expect(progress.status).toBe('COMPLETED');
    expect(progress.completedAt).not.toBeNull();
  });

  it('markComplete is idempotent: a second call never changes completed_at', async () => {
    const repo = fakeContentItemProgressRepository();

    const first = await repo.markComplete('user_4', 'asset_4');

    await new Promise((resolve) => setTimeout(resolve, 2));

    const second = await repo.markComplete('user_4', 'asset_4');

    expect(second.status).toBe('COMPLETED');
    expect(second.completedAt).toEqual(first.completedAt);
    expect(repo.rows.size).toBe(1);
  });
});

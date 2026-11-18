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

  // listForUser (read side, Learning Progress plan's "future read API,
  // when authorized" — now authorized for the course detail page's
  // real Continue Learning / Your Progress UI). A plain filtered read,
  // never a stored/computed percentage: callers aggregate it themselves.
  describe('listForUser', () => {
    it('returns only this user\'s rows, limited to the given contentItemIds', async () => {
      const repo = fakeContentItemProgressRepository();
      await repo.markComplete('user_5', 'asset_5');
      await repo.recordView('user_5', 'asset_6');
      await repo.markComplete('user_5', 'asset_not_requested');
      await repo.markComplete('other_user', 'asset_5'); // different user, same asset -- must not leak in

      const rows = await repo.listForUser('user_5', ['asset_5', 'asset_6']);

      expect(rows).toHaveLength(2);
      expect(rows.map((r) => r.contentItemId).sort()).toEqual(['asset_5', 'asset_6']);
      expect(rows.every((r) => r.userId === 'user_5')).toBe(true);
    });

    it('returns an empty array when the user has no progress on any of the given ids', async () => {
      const repo = fakeContentItemProgressRepository();
      await repo.recordView('user_6', 'asset_unrelated');

      const rows = await repo.listForUser('user_6', ['asset_7', 'asset_8']);

      expect(rows).toEqual([]);
    });

    it('returns an empty array for an empty contentItemIds list, without matching every row', async () => {
      const repo = fakeContentItemProgressRepository();
      await repo.markComplete('user_7', 'asset_9');

      const rows = await repo.listForUser('user_7', []);

      expect(rows).toEqual([]);
    });
  });
});

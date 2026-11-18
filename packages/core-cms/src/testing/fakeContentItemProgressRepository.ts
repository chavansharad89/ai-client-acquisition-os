import type { ContentItemProgressRepository } from '../contentItemProgressRepository';
import type { ContentItemProgress } from '../types';

// In-memory ContentItemProgressRepository fake, mirroring
// fakeContentItemRepository.ts's shape: a mutable in-memory store behind
// the same interface the real Postgres-backed repository implements,
// replicating the real upserts' regression-proof invariants (recordView
// never touches status/completedAt; markComplete pins completedAt once
// set) so tests exercise the same behavior production does, without a
// real DB. Rows are keyed by the (userId, contentItemId) pair, mirroring
// migration 0069's unique index -- there is at most one row per pair,
// same as the real table.
//
// Exposes `rows` directly (unlike fakeContentItemRepository, which
// hides its Map) so a test can inspect the full progress table state
// without going through the narrow recordView/markComplete surface.

let counter = 0;
function nextId(): string {
  counter += 1;
  return `fake-content-item-progress-${counter}`;
}

function key(userId: string, contentItemId: string): string {
  return `${userId}::${contentItemId}`;
}

export function fakeContentItemProgressRepository(): ContentItemProgressRepository & {
  rows: Map<string, ContentItemProgress>;
} {
  const rows = new Map<string, ContentItemProgress>();

  return {
    rows,

    async recordView(userId, contentItemId) {
      const k = key(userId, contentItemId);
      const existing = rows.get(k);
      const now = new Date();

      if (!existing) {
        const row: ContentItemProgress = {
          id: nextId(),
          userId,
          contentItemId,
          status: 'IN_PROGRESS',
          firstViewedAt: now,
          lastViewedAt: now,
          completedAt: null,
          createdAt: now,
          updatedAt: now,
        };
        rows.set(k, row);
        return row;
      }

      // Mirrors the real upsert's SET list: never touches status,
      // completedAt, or firstViewedAt -- only lastViewedAt/updatedAt
      // advance, regardless of existing status.
      const updated: ContentItemProgress = {
        ...existing,
        lastViewedAt: now,
        updatedAt: now,
      };
      rows.set(k, updated);
      return updated;
    },

    async markComplete(userId, contentItemId) {
      const k = key(userId, contentItemId);
      const existing = rows.get(k);
      const now = new Date();

      if (!existing) {
        const row: ContentItemProgress = {
          id: nextId(),
          userId,
          contentItemId,
          status: 'COMPLETED',
          firstViewedAt: now,
          lastViewedAt: now,
          completedAt: now,
          createdAt: now,
          updatedAt: now,
        };
        rows.set(k, row);
        return row;
      }

      // Mirrors the real upsert's COALESCE: completedAt is set once and
      // never moves again on a later call.
      const updated: ContentItemProgress = {
        ...existing,
        status: 'COMPLETED',
        lastViewedAt: now,
        completedAt: existing.completedAt ?? now,
        updatedAt: now,
      };
      rows.set(k, updated);
      return updated;
    },

    async listForUser(userId, contentItemIds) {
      if (contentItemIds.length === 0) return [];
      const idSet = new Set(contentItemIds);
      return [...rows.values()].filter((row) => row.userId === userId && idSet.has(row.contentItemId));
    },
  };
}

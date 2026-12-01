import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

import { isGenuineCompletionResponse, MarkLessonComplete } from './MarkLessonComplete';

describe('MarkLessonComplete', () => {
  it('renders an enabled "Mark as complete" button by default, never a pre-completed state', async () => {
    const html = renderToStaticMarkup(
      createElement(MarkLessonComplete, { productId: 'ai_income_99', contentItemId: 'asset-1' }),
    );

    expect(html).toContain('Mark as complete');
    expect(html).not.toMatch(/<button[^>]*\sdisabled(=|\s|>)/);
    expect(html).not.toContain('Marked complete');
  });

  // Follow-up fix (2026-11-18): a learner who already completed this
  // lesson in a previous visit must see that immediately, not a button
  // asking them to complete it again.
  it('renders the already-completed state immediately when initiallyCompleted is true, no click required', () => {
    const html = renderToStaticMarkup(
      createElement(MarkLessonComplete, { productId: 'ai_income_99', contentItemId: 'asset-1', initiallyCompleted: true }),
    );

    expect(html).toContain('Marked complete');
    expect(html).not.toContain('Mark as complete');
  });

  // Independent security review (2026-11-18, L-1): clicking "Mark as
  // complete" with an expired session must never be read as success — a
  // redirect-to-login response (what the route returns for an
  // UnauthenticatedError, followed `manual`ly by the real fetch call)
  // must fail this check, not pass it.
  describe('isGenuineCompletionResponse', () => {
    it('rejects an opaque/not-ok response (an expired-session redirect, manually followed)', () => {
      expect(isGenuineCompletionResponse({ ok: false }, null)).toBe(false);
    });

    it('rejects an ok response whose body never confirms COMPLETED', () => {
      expect(isGenuineCompletionResponse({ ok: true }, { status: 'IN_PROGRESS' })).toBe(false);
      expect(isGenuineCompletionResponse({ ok: true }, null)).toBe(false);
      expect(isGenuineCompletionResponse({ ok: true }, {})).toBe(false);
    });

    it('accepts only an ok response whose body actually confirms status COMPLETED', () => {
      expect(
        isGenuineCompletionResponse(
          { ok: true },
          { status: 'COMPLETED', lastViewedAt: '2026-01-01T00:00:00.000Z', completedAt: '2026-01-01T00:00:00.000Z' },
        ),
      ).toBe(true);
    });
  });
});

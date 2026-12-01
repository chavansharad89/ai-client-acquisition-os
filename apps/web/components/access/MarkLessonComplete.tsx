'use client';

import { CheckCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';

type Status = 'idle' | 'submitting' | 'done' | 'error';

// Independent security review (2026-11-18, L-1): a redirect-to-login
// response (what the route returns for an expired session, via
// UnauthenticatedError) must never be read as success. Extracted as a
// pure, directly unit-testable function — no DOM/fetch mocking needed —
// since this project's test environment is plain `node`, not jsdom.
export function isGenuineCompletionResponse(response: Pick<Response, 'ok'>, body: unknown): boolean {
  if (!response.ok) return false;
  return typeof body === 'object' && body !== null && (body as { status?: unknown }).status === 'COMPLETED';
}

// Explicit "Mark as complete" action for the dedicated topic page — the
// only way a lesson's content_item_progress row becomes COMPLETED
// (Learning Progress Task 4's POST .../progress/complete). Never fires
// automatically: completion is the learner's own claim, unlike the
// passive "view" recorded on TopicDetailView mount.
//
// 2026-11-18 (follow-up fix): this used to always start from 'idle'
// regardless of real prior status, deliberately avoiding a server read
// this page's data flow (CMS-PO-013) didn't otherwise need. That premise
// no longer holds -- TopicDetailView now already reads real
// `content_item_progress` data for its "Course Progress" panel, so the
// caller passes that same real status in as `initiallyCompleted` instead
// of this component re-deriving or re-fetching it. Without this, a
// learner who marks a lesson complete, navigates away, and comes back
// saw "Mark as complete" again for an already-completed lesson --
// confusing even though clicking again is harmless (markComplete is
// idempotent). `initiallyCompleted` only seeds the initial render; a
// click still always goes through the same real POST.
export function MarkLessonComplete({
  productId,
  contentItemId,
  initiallyCompleted = false,
}: {
  productId: string;
  contentItemId: string;
  initiallyCompleted?: boolean;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Status>(initiallyCompleted ? 'done' : 'idle');

  if (status === 'done') {
    return (
      <p className="flex items-center gap-2 text-sm font-medium text-success" role="status">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        Marked complete
      </p>
    );
  }

  async function handleClick() {
    setStatus('submitting');
    try {
      // `redirect: 'manual'`: an expired session's redirect-to-login
      // response never gets silently followed and re-POSTed as a 200
      // login-page fetch — it surfaces as `response.type ===
      // 'opaqueredirect'` (`ok: false`) instead, caught by
      // isGenuineCompletionResponse below.
      const response = await fetch(`/access/${productId}/progress/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentItemId }),
        redirect: 'manual',
      });
      const body: unknown = response.ok ? await response.json() : null;
      if (!isGenuineCompletionResponse(response, body)) {
        throw new Error('response did not confirm completion');
      }
      setStatus('done');
      router.refresh();
    } catch {
      setStatus('error');
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <Button type="button" variant="outline" size="sm" onClick={handleClick} disabled={status === 'submitting'}>
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        {status === 'submitting' ? 'Marking complete…' : 'Mark as complete'}
      </Button>
      {status === 'error' && (
        <p className="text-sm text-destructive" role="alert">
          Couldn&apos;t mark this complete. Please try again.
        </p>
      )}
    </div>
  );
}

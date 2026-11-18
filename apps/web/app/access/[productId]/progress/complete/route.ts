import { NextResponse, type NextRequest } from 'next/server';

import { loadEnv } from '@acos/config';
import { UnauthenticatedError, requireUser } from '@acos/core-identity';
import { PROGRESS_COMPLETE_USER_POLICY } from '@acos/rate-limit';

import { getAccessibleCmsContentItem } from '../../../../../src/server/cmsContentService';
import { commerceRepositories } from '../../../../../src/server/commerceRepositories';
import { checkLimits } from '../../../../../src/server/rateLimit';
import { readSessionToken } from '../../../../../src/server/session';

// POST /access/[productId]/progress/complete — marks a topic
// (content_items ASSET leaf) COMPLETED for the signed-in customer,
// backing the roadmap UI's "done" state (Learning Progress, Task 4).
// -----------------------------------------------------------------------
// Identical wiring to the sibling .../progress/view/route.ts — same
// access decision (getAccessibleCmsContentItem), same ASSET +
// same-product check, same undifferentiated 404 for every rejection
// reason, same unauthenticated redirect — the only difference is the
// repository call at the end (markComplete instead of recordView). See
// that file's comment for the full rationale; not repeated here.
//
// RATE LIMITING (Task 5): same shape as the sibling view route, but
// keyed off PROGRESS_COMPLETE_USER_POLICY. See that file's comment for
// the full rationale (userId, not IP; checked after requireUser() and
// before the entitlement check; 429 + Retry-After, not the uniform-404
// shape).
//
// SECURITY HARDENING (Task 8, post-review fix wave, F4+F5): identical to
// the sibling .../progress/view/route.ts — see that file's comment for
// the full rationale (Content-Type/Origin checks folded into the
// uniform 404, contentItemId validated against content_items.id's UUID
// shape before getAccessibleCmsContentItem is ever called).
// -----------------------------------------------------------------------

const CONTENT_ITEM_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: { productId: string } }) {
  const { identity, subscriptionPeriods, contentItems, contentItemProgress } = commerceRepositories();
  try {
    const userId = await requireUser(identity, readSessionToken(request));

    // Independent security review (2026-11-18, L-2): see the sibling
    // .../progress/view/route.ts's identical comment — Content-Type/
    // Origin checked before spending the rate-limit budget.
    const contentType = request.headers.get('content-type');
    if (!contentType || (contentType.split(';')[0] ?? '').trim().toLowerCase() !== 'application/json') {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }
    const origin = request.headers.get('origin');
    if (origin !== null && origin !== new URL(loadEnv().APP_BASE_URL).origin) {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }

    const rateLimit = await checkLimits([{ identifier: userId, policy: PROGRESS_COMPLETE_USER_POLICY }]);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please wait a moment and try again.', code: 'RATE_LIMITED' },
        { status: 429, headers: { 'Retry-After': String(rateLimit.retryAfterSeconds) } },
      );
    }

    let body: unknown = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    const contentItemId =
      typeof body === 'object' &&
      body !== null &&
      typeof (body as Record<string, unknown>).contentItemId === 'string' &&
      CONTENT_ITEM_ID_PATTERN.test((body as Record<string, unknown>).contentItemId as string)
        ? ((body as Record<string, unknown>).contentItemId as string)
        : null;

    const item = contentItemId
      ? await getAccessibleCmsContentItem({ subscriptionPeriods, contentItems }, userId, contentItemId)
      : null;

    if (!item || item.nodeType !== 'ASSET' || item.owningProductId !== params.productId) {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }

    const progress = await contentItemProgress.markComplete(userId, contentItemId as string);
    return NextResponse.json(
      {
        status: progress.status,
        lastViewedAt: progress.lastViewedAt.toISOString(),
        completedAt: progress.completedAt ? progress.completedAt.toISOString() : null,
      },
      { status: 200 },
    );
  } catch (err) {
    if (err instanceof UnauthenticatedError) {
      return NextResponse.redirect(new URL('/access/login', loadEnv().APP_BASE_URL));
    }
    console.error('Unhandled error in POST /access/[productId]/progress/complete:', err);
    return NextResponse.json({ error: 'Internal error', code: 'UNKNOWN_ERROR' }, { status: 500 });
  }
}

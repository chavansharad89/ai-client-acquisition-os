import { NextResponse, type NextRequest } from 'next/server';

import { loadEnv } from '@acos/config';
import { UnauthenticatedError, requireUser } from '@acos/core-identity';
import { PROGRESS_VIEW_USER_POLICY } from '@acos/rate-limit';

import { getAccessibleCmsContentItem } from '../../../../../src/server/cmsContentService';
import { commerceRepositories } from '../../../../../src/server/commerceRepositories';
import { checkLimits } from '../../../../../src/server/rateLimit';
import { readSessionToken } from '../../../../../src/server/session';

// POST /access/[productId]/progress/view — records that the signed-in
// customer viewed a topic (content_items ASSET leaf), backing the
// roadmap UI's "in progress" state (Learning Progress, Task 4).
// -----------------------------------------------------------------------
// Wiring only — no new authorization logic. The access decision is
// entirely getAccessibleCmsContentItem()'s (cmsContentService.ts,
// unchanged since CMS Phase 3D): PUBLISHED + plan-permitted. This route
// adds exactly one more rejection reason on top of that — the content
// item must also be an ASSET (not a CONTAINER) owned by the product in
// the URL — and collapses every rejection reason (nonexistent id, wrong
// plan, wrong product, CONTAINER, archived/DRAFT) into the same
// undifferentiated 404, so a cross-user or cross-product probe can
// never distinguish "doesn't exist" from "exists but not yours/not a
// topic." Unauthenticated requests get the house redirect-to-login
// behavior (never a bare JSON 401) — see
// apps/web/app/api/cms/content/[id]/route.ts for the sibling JSON-API
// version of this same requireUser/commerceRepositories wiring.
//
// RATE LIMITING (Task 5): PROGRESS_VIEW_USER_POLICY, keyed by the
// session-resolved userId (never IP or a client-supplied value), is
// checked right after requireUser() succeeds and before the entitlement
// check — an unauthenticated caller still gets the redirect above, not
// a 429. A rejection returns 429 with Retry-After directly rather than
// the uniform-404 shape above: a 429 is expected, standard behavior
// here, not a denial-reason-leak concern the way the entitlement
// check's 404 is.
//
// SECURITY HARDENING (Task 8, post-review fix wave, F4+F5): after the
// rate-limit check and before the entitlement check, this route now
// also requires Content-Type: application/json and rejects a PRESENT
// but mismatched Origin header, both folded into the same uniform 404
// used for every other rejection reason — an absent Origin is not
// itself a rejection reason (plain navigations and non-browser same-site
// callers may not send one), this is additive defense-in-depth on top
// of the existing SameSite=lax cookie protection, not a replacement for
// it. contentItemId is also validated against content_items.id's actual
// shape (gen_random_uuid()::text, migration 0062) before it is ever
// handed to getAccessibleCmsContentItem, so a malformed id (e.g. a
// NUL byte) folds into the same uniform 404 instead of a 500.
// -----------------------------------------------------------------------

const CONTENT_ITEM_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: { productId: string } }) {
  const { identity, subscriptionPeriods, contentItems, contentItemProgress } = commerceRepositories();
  try {
    const userId = await requireUser(identity, readSessionToken(request));

    // Independent security review (2026-11-18, L-2): Content-Type/Origin
    // are checked BEFORE the rate limit, not after — neither check
    // depends on the content item or costs a query, so a same-site
    // request with a wrong Content-Type (which every legitimate caller
    // already sends correctly) is rejected for free, instead of also
    // spending the caller's rate-limit budget on a request that was
    // always going to be rejected.
    const contentType = request.headers.get('content-type');
    if (!contentType || (contentType.split(';')[0] ?? '').trim().toLowerCase() !== 'application/json') {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }
    const origin = request.headers.get('origin');
    if (origin !== null && origin !== new URL(loadEnv().APP_BASE_URL).origin) {
      return NextResponse.json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
    }

    const rateLimit = await checkLimits([{ identifier: userId, policy: PROGRESS_VIEW_USER_POLICY }]);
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

    const progress = await contentItemProgress.recordView(userId, contentItemId as string);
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
    console.error('Unhandled error in POST /access/[productId]/progress/view:', err);
    return NextResponse.json({ error: 'Internal error', code: 'UNKNOWN_ERROR' }, { status: 500 });
  }
}

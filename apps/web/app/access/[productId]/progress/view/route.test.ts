import { afterEach, describe, expect, it, vi } from 'vitest';

process.env.DATABASE_URL ??= 'postgresql://user:pass@localhost:5432/placeholder';
process.env.RAZORPAY_KEY_ID ??= 'rzp_test_placeholder';
process.env.RAZORPAY_KEY_SECRET ??= 'rzp_secret_placeholder';
process.env.RAZORPAY_WEBHOOK_SECRET ??= 'whsec_placeholder';
process.env.META_PIXEL_ID ??= '1234567890';
process.env.META_CAPI_ACCESS_TOKEN ??= 'meta_token_placeholder';
process.env.ANTHROPIC_API_KEY ??= 'sk-ant-placeholder-not-real';
process.env.DOWNLOAD_GRANT_SECRET ??= 'e'.repeat(48);
process.env.GOOGLE_PLACES_API_KEY ??= 'places-key-placeholder-not-real';

import { loadEnv } from '@acos/config';
import {
  createAsset,
  createContainer,
  fakeContentItemProgressRepository,
  fakeContentItemRepository,
} from '@acos/core-cms';
import { hashAccessToken } from '@acos/core-entitlements';
import { createMemoryRateLimiter, PROGRESS_VIEW_USER_POLICY } from '@acos/rate-limit';
import { fakeSubscriptionPeriodRepository, type SubscriptionPeriod } from '@acos/core-subscriptions';

import { __setRateLimiterForTests } from '../../../../../src/server/rateLimit';

// POST /access/[productId]/progress/view — Learning Progress Task 4.
// Mirrors apps/web/app/api/cms/content/[id]/route.test.ts's
// vi.mock/fakeIdentityByToken pattern (the house pattern for this
// commerceRepositories/readSessionToken wiring; the originally-cited
// download/[assetId]/route.test.ts is uncommitted in a sibling worktree
// and not available here). Focuses on what's new here on top of the
// already-proven getAccessibleCmsContentItem boundary: the ASSET +
// same-product check, the unauthenticated-redirect behavior (not a
// bare 401, since this is an /access page-adjacent route, not a JSON
// API route), and recordView's upsert/idempotency semantics.

const DAY_MS = 24 * 60 * 60 * 1000;

function fakeIdentityByToken(tokenToUserId: Record<string, string>) {
  const byHash = new Map(Object.entries(tokenToUserId).map(([token, userId]) => [hashAccessToken(token), userId]));
  return {
    async findSessionToken(tokenHash: string) {
      const userId = byHash.get(tokenHash);
      if (!userId) return null;
      return { userId, expiresAt: new Date(Date.now() + DAY_MS), revokedAt: null };
    },
  };
}

function subscriptionPeriod(overrides: Partial<SubscriptionPeriod> & { userId: string; productSlug: string }): SubscriptionPeriod {
  return {
    id: `sp_${Math.random().toString(36).slice(2)}`,
    razorpaySubscriptionId: 'sub_test',
    razorpayPaymentId: `pay_${Math.random().toString(36).slice(2)}`,
    activationAt: new Date(Date.now() - DAY_MS),
    durationDays: 30,
    refundedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

let identity: ReturnType<typeof fakeIdentityByToken>;
let subscriptionPeriods: ReturnType<typeof fakeSubscriptionPeriodRepository>;
let contentItems: ReturnType<typeof fakeContentItemRepository>;
let contentItemProgress: ReturnType<typeof fakeContentItemProgressRepository>;
let sessionToken: string | undefined;

vi.mock('../../../../../src/server/commerceRepositories', () => ({
  commerceRepositories: () => ({ identity, subscriptionPeriods, contentItems, contentItemProgress }),
}));
vi.mock('../../../../../src/server/session', () => ({
  readSessionToken: () => sessionToken,
}));

const { POST } = await import('./route');

function postRequest(productId: string, cookie: string | undefined, body: unknown) {
  sessionToken = cookie;
  const init: RequestInit = { method: 'POST' };
  if (body !== undefined) init.body = JSON.stringify(body);
  return POST(
    new Request(`http://localhost/access/${productId}/progress/view`, init) as never,
    { params: { productId } },
  );
}

function freshDeps() {
  identity = fakeIdentityByToken({ 'tok-plus': 'user-plus', 'tok-other': 'user-other' });
  subscriptionPeriods = fakeSubscriptionPeriodRepository([
    subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' }),
    subscriptionPeriod({ userId: 'user-other', productSlug: 'ai_income_99' }),
  ]);
  contentItems = fakeContentItemRepository();
  contentItemProgress = fakeContentItemProgressRepository();
}

async function publishedAsset(owningProductId: 'ai_income_99' | 'ai_freelancing_499' = 'ai_income_99') {
  const asset = await createAsset(
    { contentItems },
    {
      owningProductId,
      parentId: null,
      title: 'Topic 1',
      assetKind: 'video',
      storageKey: `videos/${owningProductId}/topic-1.mp4`,
      bytes: '1024',
    },
  );
  await contentItems.setStatus(asset.id, 'PUBLISHED');
  return asset;
}

describe('POST /access/[productId]/progress/view', () => {
  afterEach(() => {
    // Reset the module-singleton limiter so an exhausted-for-this-test
    // override never leaks into a later test in this file.
    __setRateLimiterForTests(null);
  });

  it('redirects an unauthenticated request to /access/login built from APP_BASE_URL', async () => {
    freshDeps();
    const asset = await publishedAsset();

    const response = await postRequest('ai_income_99', undefined, { contentItemId: asset.id });

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(new URL('/access/login', loadEnv().APP_BASE_URL).toString());
  });

  it('rejects a contentItemId that does not exist', async () => {
    freshDeps();

    const response = await postRequest('ai_income_99', 'tok-plus', { contentItemId: 'does-not-exist' });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('rejects a contentItemId belonging to a different product than the URL', async () => {
    freshDeps();
    subscriptionPeriods = fakeSubscriptionPeriodRepository([
      subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' }),
      subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_freelancing_499' }),
    ]);
    const asset = await publishedAsset('ai_freelancing_499');

    const response = await postRequest('ai_income_99', 'tok-plus', { contentItemId: asset.id });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('rejects a contentItemId whose nodeType is CONTAINER', async () => {
    freshDeps();
    const container = await createContainer(
      { contentItems },
      { owningProductId: 'ai_income_99', parentId: null, title: 'Module 1' },
    );
    await contentItems.setStatus(container.id, 'PUBLISHED');

    const response = await postRequest('ai_income_99', 'tok-plus', { contentItemId: container.id });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('rejects a contentItemId the caller is not entitled to (archived / wrong plan)', async () => {
    freshDeps();
    subscriptionPeriods = fakeSubscriptionPeriodRepository(); // no active plans at all
    const asset = await publishedAsset('ai_income_99');

    const response = await postRequest('ai_income_99', 'tok-plus', { contentItemId: asset.id });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('rejects a missing/malformed body with the same uniform 404 shape', async () => {
    freshDeps();
    const asset = await publishedAsset();
    void asset;

    const response = await postRequest('ai_income_99', 'tok-plus', undefined);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Not found', code: 'NOT_FOUND' });
  });

  it('accepts a valid, entitled, same-product ASSET id and calls recordView with the session userId, never a client-supplied one', async () => {
    freshDeps();
    const asset = await publishedAsset();

    const response = await postRequest('ai_income_99', 'tok-plus', {
      contentItemId: asset.id,
      userId: 'attacker-supplied-id',
    });

    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.status).toBe('IN_PROGRESS');
    expect(payload.completedAt).toBeNull();
    expect(typeof payload.lastViewedAt).toBe('string');

    const row = contentItemProgress.rows.get(`user-plus::${asset.id}`);
    expect(row).toBeDefined();
    expect(row?.userId).toBe('user-plus');
  });

  it('isolates progress between two different users touching the same contentItemId', async () => {
    freshDeps();
    const asset = await publishedAsset();

    await postRequest('ai_income_99', 'tok-plus', { contentItemId: asset.id });
    await postRequest('ai_income_99', 'tok-other', { contentItemId: asset.id });

    expect(contentItemProgress.rows.size).toBe(2);
    expect(contentItemProgress.rows.get(`user-plus::${asset.id}`)?.userId).toBe('user-plus');
    expect(contentItemProgress.rows.get(`user-other::${asset.id}`)?.userId).toBe('user-other');
  });

  it('is idempotent under a concurrent double-submit for the same user and contentItemId', async () => {
    freshDeps();
    const asset = await publishedAsset();

    await Promise.all([
      postRequest('ai_income_99', 'tok-plus', { contentItemId: asset.id }),
      postRequest('ai_income_99', 'tok-plus', { contentItemId: asset.id }),
    ]);

    expect(contentItemProgress.rows.size).toBe(1);
    expect(contentItemProgress.rows.get(`user-plus::${asset.id}`)?.status).toBe('IN_PROGRESS');
  });

  it('returns 429 after exceeding the view rate limit for one user', async () => {
    freshDeps();
    const asset = await publishedAsset();

    const limiter = createMemoryRateLimiter();
    for (let i = 0; i < PROGRESS_VIEW_USER_POLICY.limit; i += 1) {
      await limiter.consume('user-plus', PROGRESS_VIEW_USER_POLICY);
    }
    __setRateLimiterForTests(limiter);

    const response = await postRequest('ai_income_99', 'tok-plus', { contentItemId: asset.id });

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBeTruthy();
    expect(await response.json()).toEqual({
      error: 'Too many requests. Please wait a moment and try again.',
      code: 'RATE_LIMITED',
    });
    expect(contentItemProgress.rows.size).toBe(0);
  });

  it('does not rate-limit two different users independently hitting the same endpoint', async () => {
    freshDeps();
    const asset = await publishedAsset();

    const limiter = createMemoryRateLimiter();
    for (let i = 0; i < PROGRESS_VIEW_USER_POLICY.limit; i += 1) {
      await limiter.consume('user-plus', PROGRESS_VIEW_USER_POLICY);
    }
    __setRateLimiterForTests(limiter);

    const exhausted = await postRequest('ai_income_99', 'tok-plus', { contentItemId: asset.id });
    expect(exhausted.status).toBe(429);

    const other = await postRequest('ai_income_99', 'tok-other', { contentItemId: asset.id });
    expect(other.status).toBe(200);
  });
});

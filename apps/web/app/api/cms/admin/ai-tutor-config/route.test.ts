import { describe, expect, it, vi } from 'vitest';

process.env.DATABASE_URL ??= 'postgresql://user:pass@localhost:5432/placeholder';
process.env.RAZORPAY_KEY_ID ??= 'rzp_test_placeholder';
process.env.RAZORPAY_KEY_SECRET ??= 'rzp_secret_placeholder';
process.env.RAZORPAY_WEBHOOK_SECRET ??= 'whsec_placeholder';
process.env.META_PIXEL_ID ??= '1234567890';
process.env.META_CAPI_ACCESS_TOKEN ??= 'meta_token_placeholder';
process.env.ANTHROPIC_API_KEY ??= 'sk-ant-placeholder-not-real';
process.env.DOWNLOAD_GRANT_SECRET ??= 'e'.repeat(48);
process.env.GOOGLE_PLACES_API_KEY ??= 'places-key-placeholder-not-real';

import { fakeCmsAdminRepository } from '@acos/core-cms';
import { hashAccessToken } from '@acos/core-entitlements';
import type { AiTutorConfigVersion, AiTutorConfigVersionRepository, CreateAiTutorConfigVersionInput } from '@acos/core-tutoring';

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

function fakeAiTutorConfigVersionRepository(): AiTutorConfigVersionRepository & { readonly records: AiTutorConfigVersion[] } {
  const records: AiTutorConfigVersion[] = [];
  let counter = 0;
  return {
    records,
    async create(input: CreateAiTutorConfigVersionInput) {
      const record: AiTutorConfigVersion = {
        id: `config-version-${counter++}`,
        dailyAcceptedRequestLimit: input.dailyAcceptedRequestLimit,
        monthlyBudgetPaise: input.monthlyBudgetPaise,
        maxOutputTokens: input.maxOutputTokens,
        geminiModel: input.geminiModel,
        fxRate: input.fxRate,
        fxRateUpdatedAt: input.fxRateUpdatedAt,
        perRequestReservationPaise: input.perRequestReservationPaise,
        createdBy: input.createdBy,
        createdAt: new Date(),
      };
      records.push(record);
      return record;
    },
    async list() {
      return [...records].reverse();
    },
    async findById(id: string) {
      return records.find((r) => r.id === id) ?? null;
    },
  };
}

const VALID_BODY = {
  dailyAcceptedRequestLimit: 50,
  monthlyBudgetPaise: 50_000,
  maxOutputTokens: 300,
  geminiModel: null,
  fxRate: null,
  fxRateUpdatedAt: null,
  perRequestReservationPaise: null,
};

let identity: ReturnType<typeof fakeIdentityByToken>;
let cmsAdmins: ReturnType<typeof fakeCmsAdminRepository>;
let aiTutorConfigVersions: ReturnType<typeof fakeAiTutorConfigVersionRepository>;
let sessionToken: string | undefined;

vi.mock('../../../../../src/server/commerceRepositories', () => ({
  commerceRepositories: () => ({ identity, cmsAdmins, aiTutorConfigVersions }),
}));
vi.mock('../../../../../src/server/session', () => ({
  readSessionToken: () => sessionToken,
}));

const { GET, POST } = await import('./route');

function getRequest(cookie?: string, query = '') {
  sessionToken = cookie;
  return GET(new Request(`http://localhost/api/cms/admin/ai-tutor-config${query}`) as never);
}

function postRequest(body: unknown, cookie?: string) {
  sessionToken = cookie;
  return POST(
    new Request('http://localhost/api/cms/admin/ai-tutor-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }) as never,
  );
}

describe('GET /api/cms/admin/ai-tutor-config', () => {
  it('401s with no session cookie', async () => {
    identity = fakeIdentityByToken({});
    cmsAdmins = fakeCmsAdminRepository();
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    expect((await getRequest()).status).toBe(401);
  });

  it('403s for a non-admin', async () => {
    identity = fakeIdentityByToken({ 'tok-customer': 'user-customer' });
    cmsAdmins = fakeCmsAdminRepository();
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    expect((await getRequest('tok-customer')).status).toBe(403);
  });

  it('admin can list records — empty when none exist', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    const response = await getRequest('tok-admin');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.records).toEqual([]);
  });

  it('admin can list created records, with no record labeled current or active', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();
    await aiTutorConfigVersions.create({ ...VALID_BODY, createdBy: 'user-admin' } as CreateAiTutorConfigVersionInput);

    const response = await getRequest('tok-admin');
    const body = await response.json();
    expect(body.records).toHaveLength(1);
    expect(body.records[0]).not.toHaveProperty('isCurrent');
    expect(body.records[0]).not.toHaveProperty('isActive');
  });
});

describe('POST /api/cms/admin/ai-tutor-config', () => {
  it('401s with no session cookie', async () => {
    identity = fakeIdentityByToken({});
    cmsAdmins = fakeCmsAdminRepository();
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    expect((await postRequest(VALID_BODY)).status).toBe(401);
  });

  it('403s for a non-admin', async () => {
    identity = fakeIdentityByToken({ 'tok-customer': 'user-customer' });
    cmsAdmins = fakeCmsAdminRepository();
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    expect((await postRequest(VALID_BODY, 'tok-customer')).status).toBe(403);
  });

  it('admin can create a record; createdBy is the server-resolved userId', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    const response = await postRequest(VALID_BODY, 'tok-admin');
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.record.createdBy).toBe('user-admin');
    expect(body.record.dailyAcceptedRequestLimit).toBe(50);
  });

  it('rejects a body that attempts to supply createdBy itself — it is never client-suppliable', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    const response = await postRequest({ ...VALID_BODY, createdBy: 'attacker-user' }, 'tok-admin');
    expect(response.status).toBe(400);
    expect(aiTutorConfigVersions.records).toHaveLength(0);
  });

  it('rejects an unapproved daily limit', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    const response = await postRequest({ ...VALID_BODY, dailyAcceptedRequestLimit: 20 }, 'tok-admin');
    expect(response.status).toBe(400);
    const body = await response.json();
    expect(body.code).toBe('VALIDATION_ERROR');
    expect(aiTutorConfigVersions.records).toHaveLength(0);
  });

  it('rejects a non-null Gemini model and persists nothing', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    const response = await postRequest({ ...VALID_BODY, geminiModel: 'gemini-test' }, 'tok-admin');
    expect(response.status).toBe(400);
    expect(aiTutorConfigVersions.records).toHaveLength(0);
  });

  it('rejects malformed JSON', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();
    sessionToken = 'tok-admin';

    const response = await POST(
      new Request('http://localhost/api/cms/admin/ai-tutor-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not valid json',
      }) as never,
    );
    expect(response.status).toBe(400);
  });
});

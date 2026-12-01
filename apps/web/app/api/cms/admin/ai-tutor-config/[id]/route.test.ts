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

function fakeAiTutorConfigVersionRepository(seed: AiTutorConfigVersion[] = []): AiTutorConfigVersionRepository {
  const records = [...seed];
  return {
    async create(input: CreateAiTutorConfigVersionInput) {
      const record: AiTutorConfigVersion = {
        id: `config-version-${records.length}`,
        ...input,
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

let identity: ReturnType<typeof fakeIdentityByToken>;
let cmsAdmins: ReturnType<typeof fakeCmsAdminRepository>;
let aiTutorConfigVersions: AiTutorConfigVersionRepository;
let sessionToken: string | undefined;

vi.mock('../../../../../../src/server/commerceRepositories', () => ({
  commerceRepositories: () => ({ identity, cmsAdmins, aiTutorConfigVersions }),
}));
vi.mock('../../../../../../src/server/session', () => ({
  readSessionToken: () => sessionToken,
}));

const { GET } = await import('./route');

function getRequest(id: string, cookie?: string) {
  sessionToken = cookie;
  return GET(new Request(`http://localhost/api/cms/admin/ai-tutor-config/${id}`) as never, { params: { id } });
}

describe('GET /api/cms/admin/ai-tutor-config/[id]', () => {
  it('401s with no session cookie', async () => {
    identity = fakeIdentityByToken({});
    cmsAdmins = fakeCmsAdminRepository();
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    expect((await getRequest('config-version-0')).status).toBe(401);
  });

  it('403s for a non-admin', async () => {
    identity = fakeIdentityByToken({ 'tok-customer': 'user-customer' });
    cmsAdmins = fakeCmsAdminRepository();
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    expect((await getRequest('config-version-0', 'tok-customer')).status).toBe(403);
  });

  it('admin can read a record by id', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    const repo = fakeAiTutorConfigVersionRepository();
    aiTutorConfigVersions = repo;
    const created = await repo.create({
      dailyAcceptedRequestLimit: 50,
      monthlyBudgetPaise: 50_000,
      maxOutputTokens: 300,
      geminiModel: null,
      fxRate: null,
      fxRateUpdatedAt: null,
      perRequestReservationPaise: null,
      createdBy: 'user-admin',
    });

    const response = await getRequest(created.id, 'tok-admin');
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.record.id).toBe(created.id);
  });

  it('404s for an unknown id', async () => {
    identity = fakeIdentityByToken({ 'tok-admin': 'user-admin' });
    cmsAdmins = fakeCmsAdminRepository([{ userId: 'user-admin', createdAt: new Date(), createdBy: 'operator-1' }]);
    aiTutorConfigVersions = fakeAiTutorConfigVersionRepository();

    const response = await getRequest('nonexistent-id', 'tok-admin');
    expect(response.status).toBe(404);
  });
});

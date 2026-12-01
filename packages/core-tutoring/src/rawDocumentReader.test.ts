import { createAsset, createContainer, fakeContentItemRepository, type ContentItem, type ContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository, type SubscriptionPeriod } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import { resolveTopicDocumentScope, type TutoringContentDeps } from './scope';
import { readTextDocument, type RawDocumentReaderDeps, type RawDocumentReaderStorage } from './rawDocumentReader';

// CMS-PO-018-STAGE3-RAW-READ-001 -- the 7 required test categories
// (cross-user, cross-topic, stale/replaced, lifecycle changes, oversized
// objects, invalid UTF-8, storage failures) plus the basic happy path
// and unsupported-asset-kind rejection. Deterministic, no real R2/DB.
// -----------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 5 * 1024 * 1024;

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

async function buildDeps(periods: SubscriptionPeriod[]): Promise<TutoringContentDeps> {
  return {
    subscriptionPeriods: fakeSubscriptionPeriodRepository(periods),
    contentItems: fakeContentItemRepository(),
  };
}

/** Deterministic in-memory fake of the two `RawDocumentReaderStorage` methods -- a thin, local double, not `@acos/core-cms`'s `fakeAssetStorage` (which has no `readObjectBytes`, since that method deliberately lives outside `AssetStorage` entirely). */
function fakeStorage(seed: Readonly<Record<string, { bytes: Buffer; contentType: string }>> = {}): RawDocumentReaderStorage & {
  readObjectBytesCalls: string[];
} {
  const objects = new Map(Object.entries(seed));
  const readObjectBytesCalls: string[] = [];
  return {
    readObjectBytesCalls,
    async headObject(key) {
      const obj = objects.get(key);
      return obj ? { bytes: obj.bytes.length, contentType: obj.contentType } : null;
    },
    async readObjectBytes(key, maxBytes) {
      readObjectBytesCalls.push(key);
      const obj = objects.get(key);
      if (!obj) return null;
      if (obj.bytes.length > maxBytes) throw new Error(`object at '${key}' exceeds the ${maxBytes}-byte read cap`);
      return obj.bytes;
    },
  };
}

/** Wraps a real `ContentItemRepository` so `findWithAncestorChain(documentId)` returns a chain whose leaf's `storageKey` has been substituted -- simulates "the document was replaced after scope resolution" without needing the full publish-replacement SQL transaction, which is independently tested elsewhere (contentReplacementTransaction.test.ts). */
function withSubstitutedStorageKey(
  base: ContentItemRepository,
  documentId: string,
  newStorageKey: string,
): ContentItemRepository {
  return {
    ...base,
    async findWithAncestorChain(id) {
      const chain = await base.findWithAncestorChain(id);
      if (!chain || id !== documentId) return chain;
      const [leaf, ...ancestors] = chain;
      const substituted: ContentItem = { ...leaf!, storageKey: newStorageKey };
      return [substituted, ...ancestors];
    },
  };
}

describe('readTextDocument', () => {
  it('1. reads a published .md document already present in the caller\'s resolved scope', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topic.id,
      title: 'Lesson',
      assetKind: 'md',
      storageKey: 'cms/ai_income_99/assets/seg-1.md',
      bytes: '42',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');

    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    const storage = fakeStorage({ 'cms/ai_income_99/assets/seg-1.md': { bytes: Buffer.from('# Lesson\n'), contentType: 'text/markdown' } });
    const readerDeps: RawDocumentReaderDeps = { ...deps, storage };

    const result = await readTextDocument(readerDeps, scope, doc.id, MAX_BYTES);
    expect(result.kind).toBe('READ');
    if (result.kind === 'READ') {
      expect(result.bytes.toString('utf-8')).toBe('# Lesson\n');
      expect(result.contentItem.id).toBe(doc.id);
    }
  });

  it('2. cross-user: a document never resolved into THIS scope is rejected, even if it exists and is published for another user', async () => {
    const userADeps = await buildDeps([subscriptionPeriod({ userId: 'user-a', productSlug: 'ai_income_99' })]);
    const topicA = await createContainer(userADeps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic A' });
    await userADeps.contentItems.setStatus(topicA.id, 'PUBLISHED');
    const docA = await createAsset(userADeps, {
      owningProductId: 'ai_income_99', parentId: topicA.id, title: 'A', assetKind: 'txt', storageKey: 'key-a', bytes: '1',
    });
    await userADeps.contentItems.setStatus(docA.id, 'PUBLISHED');
    const scopeA = await resolveTopicDocumentScope(userADeps, 'user-a', 'ai_income_99', topicA.id);

    // A document belonging to a different user's (hypothetical) scope --
    // not present in scopeA.documents at all, regardless of its own real
    // publication state.
    const foreignDocumentId = 'doc-belonging-to-user-b';
    const storage = fakeStorage();
    const result = await readTextDocument({ ...userADeps, storage }, scopeA, foreignDocumentId, MAX_BYTES);
    expect(result.kind).toBe('NOT_IN_SCOPE');
    expect(storage.readObjectBytesCalls).toEqual([]);
  });

  it('3. cross-topic: a document from a different topic is rejected even under the same product/user', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic1 = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic 1' });
    await deps.contentItems.setStatus(topic1.id, 'PUBLISHED');
    const docInTopic1 = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic1.id, title: 'Topic 1 doc', assetKind: 'txt', storageKey: 'key-1', bytes: '1',
    });
    await deps.contentItems.setStatus(docInTopic1.id, 'PUBLISHED');
    const topic2 = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic 2' });
    await deps.contentItems.setStatus(topic2.id, 'PUBLISHED');
    const docInTopic2 = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic2.id, title: 'Other topic doc', assetKind: 'txt', storageKey: 'key-2', bytes: '1',
    });
    await deps.contentItems.setStatus(docInTopic2.id, 'PUBLISHED');

    const scopeForTopic1 = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic1.id);
    const storage = fakeStorage();
    const result = await readTextDocument({ ...deps, storage }, scopeForTopic1, docInTopic2.id, MAX_BYTES);
    expect(result.kind).toBe('NOT_IN_SCOPE');
  });

  it('4. stale/replaced: a document whose storage key changed since scope resolution is rejected, not silently served under either version', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'Lesson', assetKind: 'txt', storageKey: 'key-v1', bytes: '1',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    expect(scope.documents.get(doc.id)?.storageKey).toBe('key-v1');

    // Simulate a replacement having landed between scope resolution and
    // the read -- the CURRENT row now reports key-v2.
    const replacedContentItems = withSubstitutedStorageKey(deps.contentItems, doc.id, 'key-v2');
    const storage = fakeStorage({
      'key-v1': { bytes: Buffer.from('old'), contentType: 'text/plain' },
      'key-v2': { bytes: Buffer.from('new'), contentType: 'text/plain' },
    });
    const result = await readTextDocument(
      { ...deps, contentItems: replacedContentItems, storage },
      scope,
      doc.id,
      MAX_BYTES,
    );
    expect(result.kind).toBe('REPLACED');
    expect(storage.readObjectBytesCalls).toEqual([]);
  });

  it('5. lifecycle change: a document archived after scope resolution fails closed, not served from the stale scope snapshot', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'Lesson', assetKind: 'txt', storageKey: 'key-1', bytes: '1',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);

    await deps.contentItems.setStatus(doc.id, 'ARCHIVED');

    const storage = fakeStorage({ 'key-1': { bytes: Buffer.from('x'), contentType: 'text/plain' } });
    const result = await readTextDocument({ ...deps, storage }, scope, doc.id, MAX_BYTES);
    expect(result.kind).toBe('NO_LONGER_PUBLISHED');
    expect(storage.readObjectBytesCalls).toEqual([]);
  });

  it('6. rejects an otherwise-valid, published, in-scope document whose asset kind is not a supported text type', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'A PDF', assetKind: 'pdf', storageKey: 'key-pdf', bytes: '1',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);

    const storage = fakeStorage({ 'key-pdf': { bytes: Buffer.from('%PDF'), contentType: 'application/pdf' } });
    const result = await readTextDocument({ ...deps, storage }, scope, doc.id, MAX_BYTES);
    expect(result.kind).toBe('UNSUPPORTED_ASSET_KIND');
    expect(storage.readObjectBytesCalls).toEqual([]);
  });

  it('7. oversized object: rejected via headObject\'s declared size, before any byte is read', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'Huge', assetKind: 'txt', storageKey: 'key-huge', bytes: String(MAX_BYTES + 1),
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);

    const storage = fakeStorage({ 'key-huge': { bytes: Buffer.alloc(MAX_BYTES + 1), contentType: 'text/plain' } });
    const result = await readTextDocument({ ...deps, storage }, scope, doc.id, MAX_BYTES);
    expect(result.kind).toBe('OBJECT_TOO_LARGE');
    expect(storage.readObjectBytesCalls).toEqual([]);
  });

  it('8. invalid UTF-8: a byte sequence that cannot round-trip through UTF-8 decoding is rejected, not silently mangled or passed through', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'Bad encoding', assetKind: 'txt', storageKey: 'key-bad', bytes: '2',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);

    // 0xFF 0xFE is not valid UTF-8 (a lone trailing byte with no valid
    // leading byte) -- Buffer#toString('utf-8') would replace it with
    // U+FFFD rather than throw, which is exactly why the round-trip
    // comparison (not a try/catch on decode) is the correct check.
    const invalidUtf8 = Buffer.from([0xff, 0xfe]);
    const storage = fakeStorage({ 'key-bad': { bytes: invalidUtf8, contentType: 'text/plain' } });
    const result = await readTextDocument({ ...deps, storage }, scope, doc.id, MAX_BYTES);
    expect(result.kind).toBe('INVALID_UTF8');
  });

  it('9. storage failure: an unexpected error from the underlying read propagates as a thrown error, never silently swallowed into a successful result', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'Lesson', assetKind: 'txt', storageKey: 'key-1', bytes: '1',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);

    const storage: RawDocumentReaderStorage = {
      async headObject() {
        return { bytes: 1, contentType: 'text/plain' };
      },
      async readObjectBytes() {
        throw new Error('simulated storage-layer failure: provider outage');
      },
    };
    await expect(readTextDocument({ ...deps, storage }, scope, doc.id, MAX_BYTES)).rejects.toThrow(
      /simulated storage-layer failure/,
    );
  });

  it("10. a document missing from storage despite being a valid, published, in-scope reference returns OBJECT_MISSING, not a silent empty read", async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99', parentId: topic.id, title: 'Lesson', assetKind: 'txt', storageKey: 'key-never-uploaded', bytes: '1',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);

    const storage = fakeStorage(); // nothing seeded at 'key-never-uploaded'
    const result = await readTextDocument({ ...deps, storage }, scope, doc.id, MAX_BYTES);
    expect(result.kind).toBe('OBJECT_MISSING');
  });
});

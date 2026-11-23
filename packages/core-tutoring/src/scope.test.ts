import { createAsset, createContainer, fakeContentItemRepository } from '@acos/core-cms';
import { fakeSubscriptionPeriodRepository, type SubscriptionPeriod } from '@acos/core-subscriptions';
import { describe, expect, it } from 'vitest';

import { isResolvedScope, resolveTopicDocumentScope, ScopeResolutionError, type TutoringContentDeps } from './scope';

const DAY_MS = 24 * 60 * 60 * 1000;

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

describe('resolveTopicDocumentScope', () => {
  it('resolves a published topic with a published asset child into an allow-list containing exactly that document', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topic.id,
      title: 'Reference PDF',
      assetKind: 'FILE',
      storageKey: 'key-1',
      bytes: '100',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');

    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    expect(isResolvedScope(scope)).toBe(true);
    expect(scope.allowedDocumentIds).toEqual(new Set([doc.id]));
  });

  it('rejects an unauthenticated-equivalent caller with no matching entitlement', async () => {
    const deps = await buildDeps([]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');

    await expect(resolveTopicDocumentScope(deps, 'user-no-plan', 'ai_income_99', topic.id)).rejects.toBeInstanceOf(
      ScopeResolutionError,
    );
  });

  it('rejects a DRAFT topic even though the caller holds the owning plan', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Draft topic' });

    await expect(resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id)).rejects.toBeInstanceOf(
      ScopeResolutionError,
    );
  });

  it('rejects an ARCHIVED topic', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    await deps.contentItems.setStatus(topic.id, 'ARCHIVED');

    await expect(resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id)).rejects.toBeInstanceOf(
      ScopeResolutionError,
    );
  });

  // Task 6E Phase 6E-4 (CMS-PO-018-STAGE3-TASK6E-AUTH-001) security-property
  // verification: a multi-document topic where only ONE document is
  // archived must drop just that document from the allow-list, not the
  // whole scope (the sole-document case -- archiving empties the
  // allow-list entirely and throws ScopeResolutionError -- is already
  // covered by Task 6E Phase 6E-3's integration test 9b; this is the
  // genuinely different partial-archive case that test never exercised).
  it('a topic with two published documents, one of which is archived, resolves with exactly the still-published document in the allow-list -- not an empty allow-list, not both documents', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const keptDoc = await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topic.id,
      title: 'Still published',
      assetKind: 'FILE',
      storageKey: 'key-kept',
      bytes: '10',
    });
    await deps.contentItems.setStatus(keptDoc.id, 'PUBLISHED');
    const archivedDoc = await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topic.id,
      title: 'Archived mid-topic',
      assetKind: 'FILE',
      storageKey: 'key-archived',
      bytes: '10',
    });
    await deps.contentItems.setStatus(archivedDoc.id, 'PUBLISHED');
    await deps.contentItems.setStatus(archivedDoc.id, 'ARCHIVED');

    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    expect(isResolvedScope(scope)).toBe(true);
    expect(scope.allowedDocumentIds).toEqual(new Set([keptDoc.id]));
    expect(scope.allowedDocumentIds.has(archivedDoc.id)).toBe(false);
  });

  it('CMS-PO-015: rejects a published topic whose grandparent (not just its immediate parent) is DRAFT', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const root = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Root' });
    // root is left DRAFT deliberately.
    const section = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: root.id, title: 'Section' });
    await deps.contentItems.setStatus(section.id, 'PUBLISHED');
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: section.id, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');

    await expect(resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id)).rejects.toBeInstanceOf(
      ScopeResolutionError,
    );
  });

  it('rejects a topic with zero authorized documents (empty allow-list fails closed)', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    // No asset children at all.

    await expect(resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id)).rejects.toBeInstanceOf(
      ScopeResolutionError,
    );
  });

  it('excludes a DRAFT asset child from the allow-list, even though its sibling is published and its parent topic is accessible', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const published = await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topic.id,
      title: 'Published doc',
      assetKind: 'FILE',
      storageKey: 'key-pub',
      bytes: '10',
    });
    await deps.contentItems.setStatus(published.id, 'PUBLISHED');
    await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topic.id,
      title: 'Still-draft doc',
      assetKind: 'FILE',
      storageKey: 'key-draft',
      bytes: '10',
    });
    // second asset left DRAFT.

    const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    expect(scope.allowedDocumentIds).toEqual(new Set([published.id]));
  });

  it('rejects a caller-supplied wrong productId even when the topic itself would otherwise be accessible', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');

    await expect(resolveTopicDocumentScope(deps, 'user-plus', 'ai_freelancing_499', topic.id)).rejects.toBeInstanceOf(
      ScopeResolutionError,
    );
  });

  it('CROSS-TOPIC: two distinct topics under the same product resolve to disjoint allow-lists', async () => {
    const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
    const topicA = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic A' });
    await deps.contentItems.setStatus(topicA.id, 'PUBLISHED');
    const docA = await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topicA.id,
      title: 'Doc A',
      assetKind: 'FILE',
      storageKey: 'a',
      bytes: '1',
    });
    await deps.contentItems.setStatus(docA.id, 'PUBLISHED');

    const topicB = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic B' });
    await deps.contentItems.setStatus(topicB.id, 'PUBLISHED');
    const docB = await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topicB.id,
      title: 'Doc B',
      assetKind: 'FILE',
      storageKey: 'b',
      bytes: '1',
    });
    await deps.contentItems.setStatus(docB.id, 'PUBLISHED');

    const scopeA = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topicA.id);
    const scopeB = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topicB.id);
    expect(scopeA.allowedDocumentIds.has(docB.id)).toBe(false);
    expect(scopeB.allowedDocumentIds.has(docA.id)).toBe(false);
  });

  it('CROSS-USER: two users with different entitlements resolve different scopes for the same product', async () => {
    const deps: TutoringContentDeps = {
      subscriptionPeriods: fakeSubscriptionPeriodRepository([
        subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' }),
        subscriptionPeriod({ userId: 'user-pro', productSlug: 'ai_freelancing_499' }),
      ]),
      contentItems: fakeContentItemRepository(),
    };
    const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Plus topic' });
    await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
    const doc = await createAsset(deps, {
      owningProductId: 'ai_income_99',
      parentId: topic.id,
      title: 'Doc',
      assetKind: 'FILE',
      storageKey: 'k',
      bytes: '1',
    });
    await deps.contentItems.setStatus(doc.id, 'PUBLISHED');

    const plusScope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
    expect(plusScope.allowedDocumentIds.has(doc.id)).toBe(true);

    // The Pro-only user has no access to this Plus topic at all.
    await expect(resolveTopicDocumentScope(deps, 'user-pro', 'ai_income_99', topic.id)).rejects.toBeInstanceOf(
      ScopeResolutionError,
    );
  });

  it('EXPLOIT ATTEMPT: a forged object with the exact ResolvedScope shape is rejected by isResolvedScope() (the brand cannot be reproduced through the public interface)', () => {
    const forged = {
      userId: 'attacker',
      productId: 'ai_income_99',
      topicId: 'any-topic',
      allowedDocumentIds: new Set(['doc-a', 'doc-b', 'doc-c']),
      documents: new Map(),
    };
    expect(isResolvedScope(forged)).toBe(false);
  });

  describe('WeakSet identity backstop (CMS-PO-018 Stage 2 Phase 1 security fix)', () => {
    it('accepts a legitimately resolved scope', async () => {
      const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
      const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
      await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
      const doc = await createAsset(deps, {
        owningProductId: 'ai_income_99',
        parentId: topic.id,
        title: 'Doc',
        assetKind: 'FILE',
        storageKey: 'k',
        bytes: '1',
      });
      await deps.contentItems.setStatus(doc.id, 'PUBLISHED');

      const scope = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);
      expect(isResolvedScope(scope)).toBe(true);
    });

    it('REFLECTION ATTACK (reproduces the independent review finding): extracting the brand Symbol from a legitimate scope and attaching it to a forged object with attacker-controlled fields is rejected', async () => {
      const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
      const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
      await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
      const doc = await createAsset(deps, {
        owningProductId: 'ai_income_99',
        parentId: topic.id,
        title: 'Doc',
        assetKind: 'FILE',
        storageKey: 'k',
        bytes: '1',
      });
      await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
      const legit = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);

      const symbols = Object.getOwnPropertySymbols(legit);
      expect(symbols).toHaveLength(1);
      const brandSymbol = symbols[0];
      if (brandSymbol === undefined) throw new Error('expected a brand symbol');

      const forged: Record<PropertyKey, unknown> = {
        userId: 'attacker',
        productId: 'ai_income_99',
        topicId: 'any-topic',
        allowedDocumentIds: new Set(['doc-x', 'doc-y', 'doc-z']),
        documents: new Map(),
      };
      forged[brandSymbol] = true;

      expect(isResolvedScope(forged)).toBe(false);
    });

    it('CLONE ATTACK: copying every property value from a legitimate scope (plus the correct Symbol key) onto a new object is still rejected — proves the check is object-identity-based, not shape/value-based', async () => {
      const deps = await buildDeps([subscriptionPeriod({ userId: 'user-plus', productSlug: 'ai_income_99' })]);
      const topic = await createContainer(deps, { owningProductId: 'ai_income_99', parentId: null, title: 'Topic' });
      await deps.contentItems.setStatus(topic.id, 'PUBLISHED');
      const doc = await createAsset(deps, {
        owningProductId: 'ai_income_99',
        parentId: topic.id,
        title: 'Doc',
        assetKind: 'FILE',
        storageKey: 'k',
        bytes: '1',
      });
      await deps.contentItems.setStatus(doc.id, 'PUBLISHED');
      const legit = await resolveTopicDocumentScope(deps, 'user-plus', 'ai_income_99', topic.id);

      const clone: Record<PropertyKey, unknown> = { ...(legit as unknown as Record<PropertyKey, unknown>) };
      // `{ ...legit }` already copies the Symbol-keyed property's value, so
      // this clone has every own property (including the brand) with the
      // exact same values as `legit` — but it is a distinct object reference
      // never returned by `mintResolvedScope`, so it was never added to the
      // module-private WeakSet.
      expect(clone).not.toBe(legit);

      expect(isResolvedScope(clone)).toBe(false);
    });

    it('rejects a completely arbitrary object with no brand and no WeakSet membership', () => {
      expect(isResolvedScope({ nothing: 'to see here' })).toBe(false);
      expect(isResolvedScope(null)).toBe(false);
      expect(isResolvedScope(42)).toBe(false);
    });
  });
});

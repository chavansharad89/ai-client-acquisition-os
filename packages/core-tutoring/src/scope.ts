import {
  getPublishedContentItemForPlans,
  type ContentItem,
  type ContentItemRepository,
  type CustomerContentServiceDeps,
} from '@acos/core-cms';
import { permittedContentPlans, type CmsAccessDeps } from '@acos/core-subscriptions';

// CMS-PO-018 §12a condition 4: strict server-side document allow-list.
// -----------------------------------------------------------------------
// This is Stage 2's real-ACOS implementation of the invariant the Stage
// 1/1.1 isolated prototype already proved: a request's authorized
// document set is computed entirely server-side, from the caller's
// resolved userId and the real CMS hierarchy, and a caller can never
// construct or widen it.
//
// The prototype enforced this with a Python `weakref` capability
// registry (explicitly disclosed there as not a production mechanism).
// This module's equivalent is a true language-level guarantee rather
// than a port of that registry: `ResolvedScope` can only be produced by
// `resolveTopicDocumentScope()` below, because the only way to satisfy
// its brand field is to hold a reference to the module-private `SCOPE_BRAND`
// symbol, which this file never exports. A caller with ordinary access to
// this package's public exports cannot construct a conforming object —
// only a caller that deliberately reaches into the module's internals
// (e.g. via a type assertion bypassing the type checker, or reflection)
// could defeat it, the same category of residual limitation the Stage
// 1.1 independent review disclosed for the Python registry. What is
// actually closed is the exploit as demonstrated there: constructing a
// same-shaped object through the supported public interface.
// -----------------------------------------------------------------------

const SCOPE_BRAND = Symbol('TutoringResolvedScope');

// Identity backstop for the brand above. A bare Symbol-keyed property is
// reflectable: `Object.getOwnPropertySymbols(legitimateScope)` hands an
// attacker the exact key needed to satisfy `obj[SCOPE_BRAND] === true` on a
// forged object with attacker-controlled fields (a real, reproduced bypass
// found in independent review — see CMS-PO-018 Stage 2 Phase 1 fix). A
// `WeakSet` keyed on object *identity* closes this: only the literal object
// reference constructed by `mintResolvedScope` below is ever added to it, and
// nothing outside this module can insert an object into a `WeakSet` it never
// sees. `isResolvedScope` now requires both checks — neither alone suffices.
const RESOLVED_SCOPES = new WeakSet<object>();

export interface ResolvedScope {
  readonly [SCOPE_BRAND]: true;
  readonly userId: string;
  readonly productId: string;
  readonly topicId: string;
  /** Document ids this request may draw evidence from — always derived server-side, never from caller input. */
  readonly allowedDocumentIds: ReadonlySet<string>;
  readonly documents: ReadonlyMap<string, ContentItem>;
}

function mintResolvedScope(fields: Omit<ResolvedScope, typeof SCOPE_BRAND>): ResolvedScope {
  const scope: ResolvedScope = { ...fields, [SCOPE_BRAND]: true };
  RESOLVED_SCOPES.add(scope);
  return scope;
}

/** True only for the exact object instance minted by {@link resolveTopicDocumentScope} in this module — a brand check alone is reflectable, so this also requires identity membership in a module-private WeakSet that only `mintResolvedScope` ever populates. */
export function isResolvedScope(value: unknown): value is ResolvedScope {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as Record<PropertyKey, unknown>)[SCOPE_BRAND] === true &&
    RESOLVED_SCOPES.has(value)
  );
}

export class UnresolvedScopeError extends Error {
  constructor() {
    super('object presented as a ResolvedScope was not produced by resolveTopicDocumentScope()');
    this.name = 'UnresolvedScopeError';
  }
}

export function assertResolvedScope(value: unknown): asserts value is ResolvedScope {
  if (!isResolvedScope(value)) throw new UnresolvedScopeError();
}

export type ScopeRejectionReason =
  | 'topic-not-accessible'
  | 'topic-not-container'
  | 'wrong-product'
  | 'empty-allow-list';

/** Thrown by {@link resolveTopicDocumentScope} on any authorization failure. The caller (the route handler) must treat every instance as a uniform rejection — never branch product behavior on `reason` in a way that leaks which specific check failed. */
export class ScopeResolutionError extends Error {
  readonly reason: ScopeRejectionReason;
  constructor(reason: ScopeRejectionReason) {
    super(`scope-resolution-failed: ${reason}`);
    this.name = 'ScopeResolutionError';
    this.reason = reason;
  }
}

export interface TutoringContentDeps extends CmsAccessDeps, CustomerContentServiceDeps {
  contentItems: ContentItemRepository;
}

/**
 * Resolves (userId, productId, topicId) into a {@link ResolvedScope}
 * carrying the server-computed set of document ids this request may
 * draw evidence from. Never trusts a caller-supplied document id or
 * entitlement claim — every check is a fresh server-side read.
 *
 * Reuses the exact canonical access decision every other CMS-PO-015/
 * CMS-PO-017 customer-facing read path already converges on
 * (`permittedContentPlans` + `getPublishedContentItemForPlans`,
 * identical composition to `apps/web/src/server/cmsContentService.ts`'s
 * `getAccessibleCmsContentItem`) — this module does not reimplement
 * entitlement resolution or ancestor-chain lifecycle inheritance, it
 * only adds the topic -> document allow-list step on top.
 *
 * Fails closed (throws {@link ScopeResolutionError}) on: the topic not
 * existing, not being effectively PUBLISHED (its own status or ANY
 * ancestor's), belonging to a product the caller isn't entitled to, not
 * being a CONTAINER, or resolving to zero authorized documents. Each
 * authorized document is independently re-verified through the same
 * canonical check — a listed child is never trusted merely because
 * `findChildren` returned it.
 */
export async function resolveTopicDocumentScope(
  deps: TutoringContentDeps,
  userId: string,
  productId: string,
  topicId: string,
  now: Date = new Date(),
): Promise<ResolvedScope> {
  const permitted = await permittedContentPlans(deps, userId, now);

  const topic = await getPublishedContentItemForPlans(deps, topicId, permitted);
  if (!topic) throw new ScopeResolutionError('topic-not-accessible');
  if (topic.nodeType !== 'CONTAINER') throw new ScopeResolutionError('topic-not-container');
  if (topic.owningProductId !== productId) throw new ScopeResolutionError('wrong-product');

  const children = await deps.contentItems.findChildren(topic.id);
  const documents = new Map<string, ContentItem>();
  for (const child of children) {
    if (child.nodeType !== 'ASSET') continue;
    // Independent re-verification, not a trust-the-list shortcut: the
    // same ancestor-aware canonical check used for the topic itself.
    const verified = await getPublishedContentItemForPlans(deps, child.id, permitted);
    if (verified && verified.owningProductId === productId) {
      documents.set(verified.id, verified);
    }
  }

  if (documents.size === 0) throw new ScopeResolutionError('empty-allow-list');

  return mintResolvedScope({
    userId,
    productId,
    topicId: topic.id,
    allowedDocumentIds: new Set(documents.keys()),
    documents,
  });
}

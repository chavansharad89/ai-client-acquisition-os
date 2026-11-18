'use client';

import Link from 'next/link';
import { useEffect } from 'react';

import type { ContentTreeNode } from '../../src/cms-admin/contentTree';

import { MarkLessonComplete } from './MarkLessonComplete';
import { TopicDetails } from './TopicDetails';
import { ancestorPath, getAdjacentTopicIds } from './topicNavigation';

// CMS-PO-013: the dedicated topic-detail page, server-rendered at
// /access/[productId]?topic=<assetId>. Reuses TopicDetails verbatim for
// the title/description/Download body — this component only adds the
// page-level chrome (breadcrumb, back link, Previous/Next) that only
// makes sense on a standalone page, not inside the roadmap overview's
// side-by-side layout. `topic` is always an ASSET (resolveTopicParam
// guarantees this), so TopicDetails' CONTAINER branch — the only branch
// that calls onSelectChild — is unreachable here; onSelectChild is a
// stable no-op.
//
// 2026-11-18: records a real "view" of this topic (content_item_progress,
// Learning Progress Task 4's POST .../progress/view, cherry-picked from
// `feature/learning-progress`) on mount — fire-and-forget, never blocks
// or affects rendering; a failure (e.g. offline) is swallowed, matching
// this being passive tracking, not a user-facing action. This is the
// only write this page performs automatically; marking a lesson
// COMPLETE is always an explicit click (MarkLessonComplete below).
export function TopicDetailView({
  tree,
  productId,
  displayName,
  topic,
}: {
  tree: ContentTreeNode[];
  productId: string;
  displayName: string;
  topic: ContentTreeNode;
}) {
  const ancestors = ancestorPath(tree, topic.id);
  const { prevId, nextId } = getAdjacentTopicIds(tree, topic.id);

  useEffect(() => {
    fetch(`/access/${productId}/progress/view`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentItemId: topic.id }),
    }).catch(() => undefined);
  }, [productId, topic.id]);

  return (
    <main id="main" className="shell-wide">
      <div className="stack">
        <nav aria-label="Breadcrumb">
          <Link href={`/access/${productId}`}>{displayName}</Link>
          {ancestors.map((ancestor) => (
            <span key={ancestor.id}> / {ancestor.title}</span>
          ))}
          <span> / {topic.title}</span>
        </nav>
        <p style={{ margin: 0 }}>
          <Link href={`/access/${productId}`}>← Back to course overview</Link>
        </p>
        <TopicDetails node={topic} productId={productId} onSelectChild={() => {}} />
        <MarkLessonComplete productId={productId} contentItemId={topic.id} />
        <div className="topic-nav">
          {prevId ? (
            <Link className="btn btn-secondary" href={`/access/${productId}?topic=${prevId}`}>
              Previous
            </Link>
          ) : (
            <span className="btn btn-secondary" aria-disabled="true">
              Previous
            </span>
          )}
          {nextId ? (
            <Link className="btn btn-secondary" href={`/access/${productId}?topic=${nextId}`}>
              Next
            </Link>
          ) : (
            <span className="btn btn-secondary" aria-disabled="true">
              Next
            </span>
          )}
        </div>
      </div>
    </main>
  );
}

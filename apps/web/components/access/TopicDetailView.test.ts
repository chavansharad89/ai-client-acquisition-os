import type { PublicContentItem } from '@acos/core-cms';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: () => {} }),
}));

import { buildContentTree, type ContentTreeNode } from '../../src/cms-admin/contentTree';

import { TopicDetailView } from './TopicDetailView';

function item(overrides: Partial<PublicContentItem> & Pick<PublicContentItem, 'id'>): PublicContentItem {
  return {
    owningProductId: 'ai_income_99',
    parentId: null,
    nodeType: 'CONTAINER',
    assetKind: null,
    title: `Item ${overrides.id}`,
    description: null,
    bytes: null,
    orderIndex: 0,
    status: 'PUBLISHED',
    archivedAt: null,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
    replacesContentItemId: null,
    previousStorageRetentionUntil: null,
    ...overrides,
  };
}

// A single resolved course (one CONTAINER root), two sections — the
// shape `tree` has for Plus/Pro's `?path=`-scoped TopicDetailView, and
// the shape that enables path-aware navigation links + Course Progress.
function courseTree(): ContentTreeNode[] {
  const rows: PublicContentItem[] = [
    item({ id: 'course', nodeType: 'CONTAINER', parentId: null, title: 'AI Engineering', orderIndex: 0 }),
    item({ id: 'sec-1', nodeType: 'CONTAINER', parentId: 'course', title: 'AI Fundamentals', orderIndex: 0 }),
    item({
      id: 'lesson-1',
      nodeType: 'ASSET',
      parentId: 'sec-1',
      title: 'LLMs explained simply',
      description: 'A gentle introduction to large language models.',
      assetKind: 'pdf',
      bytes: '1048576',
      orderIndex: 0,
    }),
    item({ id: 'lesson-2', nodeType: 'ASSET', parentId: 'sec-1', title: 'What is AI?', assetKind: 'video', orderIndex: 1 }),
    item({ id: 'sec-2', nodeType: 'CONTAINER', parentId: 'course', title: 'Build AI Applications', orderIndex: 1 }),
    item({ id: 'lesson-3', nodeType: 'ASSET', parentId: 'sec-2', title: 'Your first agent', assetKind: 'pdf', orderIndex: 0 }),
  ];
  return buildContentTree(rows);
}

// The whole-tree fallback shape (no single resolved course) — multiple
// top-level roots, no `?path=` to thread through links.
function wholeTree(): ContentTreeNode[] {
  const rows: PublicContentItem[] = [
    item({ id: 'repo-a', nodeType: 'CONTAINER', parentId: null, title: 'Repo A', orderIndex: 0 }),
    item({ id: 'topic-a1', nodeType: 'ASSET', parentId: 'repo-a', title: 'Topic A1', assetKind: 'pdf', orderIndex: 0 }),
    item({ id: 'repo-b', nodeType: 'CONTAINER', parentId: null, title: 'Repo B', orderIndex: 1 }),
    item({ id: 'topic-b1', nodeType: 'ASSET', parentId: 'repo-b', title: 'Topic B1', assetKind: 'pdf', orderIndex: 0 }),
  ];
  return buildContentTree(rows);
}

function render(
  tree: ContentTreeNode[],
  topic: ContentTreeNode,
  productId = 'ai_income_99',
  displayName = 'AI Income Starter Kit',
  completedLessonIds?: ReadonlySet<string>,
): string {
  return renderToStaticMarkup(
    createElement(TopicDetailView, { tree, productId, displayName, topic, completedLessonIds }),
  );
}

function findTopic(tree: ContentTreeNode[], id: string): ContentTreeNode {
  const topic = flatten(tree).find((node) => node.id === id);
  if (!topic) throw new Error(`fixture bug: ${id} not found`);
  return topic;
}

function flatten(nodes: ContentTreeNode[]): ContentTreeNode[] {
  return nodes.flatMap((node) => [node, ...flatten(node.children)]);
}

describe('TopicDetailView', () => {
  it('renders a breadcrumb from My Library through the product and ancestor sections to the topic', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'));

    expect(html).toContain('href="/access"');
    expect(html).toContain('AI Income Starter Kit');
    expect(html).toContain('href="/access/ai_income_99"');
    expect(html).toContain('AI Engineering');
    expect(html).toContain('AI Fundamentals');
    expect(html).toContain('LLMs explained simply');
  });

  it('renders the topic description when present', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'));

    expect(html).toContain('A gentle introduction to large language models.');
  });

  it('omits the description block entirely when the topic has none, instead of inventing copy', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-2'));

    expect(html).not.toContain('null');
    expect(html).not.toContain('undefined');
  });

  it('shows the section-scoped lesson position ("Section • Lesson X of Y"), derived from the real tree', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-2'));

    expect(html).toContain('AI Fundamentals');
    expect(html).toMatch(/Lesson 2 of 2/);
  });

  it('renders a Topic Reference card with a download action using the existing signed-redirect route, no raw storage path', () => {
    const tree = courseTree();
    const topic = findTopic(tree, 'lesson-1');
    const html = render(tree, topic);

    expect(html).toContain('Topic Reference');
    expect(html).toContain(`href="/access/ai_income_99/download/${topic.id}"`);
    expect(html).toContain('Download PDF');
    expect(html).not.toContain('storageKey');
  });

  it('shows real asset metadata (kind and size) only when the CMS data actually has it', () => {
    const tree = courseTree();

    const withBytes = render(tree, findTopic(tree, 'lesson-1'));
    expect(withBytes).toContain('>pdf<');
    expect(withBytes).toContain('1.0 MB');

    const withoutBytes = render(tree, findTopic(tree, 'lesson-2'));
    expect(withoutBytes).not.toContain('null');
    expect(withoutBytes).not.toContain('undefined');
  });

  it('threads the resolved course as ?path= on Previous/Next and sidebar links, not just ?topic=', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-2'));

    expect(html).toContain('href="/access/ai_income_99?path=course&amp;topic=lesson-1"');
    expect(html).toContain('href="/access/ai_income_99?path=course&amp;topic=lesson-3"');
  });

  it('falls back to a bare ?topic= link when there is no single resolved course (whole-tree case)', () => {
    const tree = wholeTree();
    const html = render(tree, findTopic(tree, 'topic-a1'), 'ai_freelancing_499', 'AI Freelancing Pro Kit');

    expect(html).toContain('href="/access/ai_freelancing_499?topic=topic-b1"');
    expect(html).not.toContain('path=');
  });

  it('disables Previous at the first topic and Next at the last topic', () => {
    const tree = courseTree();

    const firstHtml = render(tree, findTopic(tree, 'lesson-1'));
    expect(firstHtml).toMatch(/aria-disabled="true"[^]{0,400}Previous/);

    const lastHtml = render(tree, findTopic(tree, 'lesson-3'));
    expect(lastHtml).toMatch(/aria-disabled="true"[^]{0,400}Next/);
  });

  it('renders a Course Content sidebar with every real section and lesson, numbered and grouped', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'));

    expect(html).toContain('AI Fundamentals');
    expect(html).toContain('Build AI Applications');
    expect(html).toContain('Your first agent');
    expect(html).toContain('2 lessons');
    expect(html).toContain('1 lesson');
  });

  it('expands the current topic\'s section by default and keeps others present but collapsed', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'));

    expect(html).toMatch(/aria-expanded="true"[^]*AI Fundamentals/);
    // Still in the markup even though its section starts collapsed.
    expect(html).toContain('Your first agent');
  });

  it('highlights the current topic in the sidebar', () => {
    const tree = courseTree();
    const topic = findTopic(tree, 'lesson-2');
    const html = render(tree, topic);

    expect(html).toContain('aria-current="true"');
  });

  it('shows a true 0% / 0 of N Course Progress when no completion data is given — an honest default, never fabricated', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'));

    expect(html).toContain('Course Progress');
    expect(html).toContain('>0%<');
    expect(html).toContain('0 of 3 lessons completed');
  });

  it('reflects real completed-lesson data in Course Progress and the sidebar, never a stale/fabricated count', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-2'), undefined, undefined, new Set(['lesson-1']));

    expect(html).toContain('1 of 3 lessons completed');
    expect(html).toContain('aria-label="Completed"');
  });

  it('never renders a bare "Roadmap" label — this page is not the roadmap/topic-view toggle', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'));

    expect(html).not.toContain('>Roadmap<');
  });

  it('still renders the explicit Mark-as-complete action', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'));

    expect(html).toContain('Mark as complete');
  });

  // Follow-up fix (2026-11-18): returning to an already-completed topic
  // must show it as already complete immediately, not ask again.
  it('shows the Mark-as-complete action as already completed for a topic in completedLessonIds', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'), undefined, undefined, new Set(['lesson-1']));

    expect(html).toContain('Marked complete');
  });

  it('still shows the actionable Mark-as-complete button for a topic not in completedLessonIds', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-2'), undefined, undefined, new Set(['lesson-1']));

    expect(html).toContain('Mark as complete');
  });

  it('renders "Ask about this topic" as an explicit, non-functional placeholder — never a link, button, or fake chat', () => {
    const tree = courseTree();
    const topic = findTopic(tree, 'lesson-1');
    const html = render(tree, topic);

    expect(html).toContain('Ask about this topic');
    expect(html).toContain('Soon');
    expect(html).toContain(`data-topic-id="${topic.id}"`);

    const askIndex = html.indexOf('Ask about this topic');
    const nearby = html.slice(Math.max(0, askIndex - 400), askIndex + 400);
    expect(nearby).not.toMatch(/<a\s/);
    expect(nearby).not.toMatch(/<button\s/);
  });

  it('never fakes an AI response or opens a chat interface', () => {
    const tree = courseTree();
    const html = render(tree, findTopic(tree, 'lesson-1'));

    expect(html).not.toMatch(/chat|assistant said|here's the answer/i);
  });
});

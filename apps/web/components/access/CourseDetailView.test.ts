import type { PublicContentItem } from '@acos/core-cms';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { buildContentTree, type ContentTreeNode } from '../../src/cms-admin/contentTree';

import { CourseDetailView } from './CourseDetailView';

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

// Builds a realistic selected learning path: two sections, each with
// lessons, matching the shape every other CMS fixture in this codebase
// already uses (CONTAINER sections wrapping ASSET lessons).
function pathWithSections(): ContentTreeNode {
  const rows: PublicContentItem[] = [
    item({ id: 'course', nodeType: 'CONTAINER', parentId: null, title: 'AI Engineering', description: 'Explore AI engineering concepts.', orderIndex: 0 }),
    item({ id: 'sec-1', nodeType: 'CONTAINER', parentId: 'course', title: 'AI Fundamentals', orderIndex: 0 }),
    item({ id: 'lesson-1', nodeType: 'ASSET', parentId: 'sec-1', title: 'LLMs explained simply', assetKind: 'pdf', orderIndex: 0 }),
    item({ id: 'lesson-2', nodeType: 'ASSET', parentId: 'sec-1', title: 'What is AI?', assetKind: 'video', orderIndex: 1 }),
    item({ id: 'sec-2', nodeType: 'CONTAINER', parentId: 'course', title: 'Build AI Applications', orderIndex: 1 }),
    item({ id: 'lesson-3', nodeType: 'ASSET', parentId: 'sec-2', title: 'Your first agent', assetKind: 'pdf', orderIndex: 0 }),
  ];
  return buildContentTree(rows)[0]!;
}

function render(
  path: ContentTreeNode,
  productId = 'ai_income_99',
  displayName = 'AI Income Starter Kit',
  completedLessonIds?: ReadonlySet<string>,
): string {
  return renderToStaticMarkup(createElement(CourseDetailView, { path, productId, displayName, completedLessonIds }));
}

describe('CourseDetailView', () => {
  it('renders a functional three-level breadcrumb: My Library, the product, then the course', () => {
    const html = render(pathWithSections());

    expect(html).toContain('href="/access"');
    expect(html).toContain('AI Income Starter Kit');
    expect(html).toContain('href="/access/ai_income_99"');
    expect(html).toContain('AI Engineering');
  });

  it('renders the course title and description from real CMS fields', () => {
    const html = render(pathWithSections());

    expect(html).toContain('AI Engineering');
    expect(html).toContain('Explore AI engineering concepts.');
  });

  it('omits the description entirely when the course has none, instead of inventing copy', () => {
    const path = pathWithSections();
    path.description = null;
    const html = render(path);

    expect(html).not.toContain('undefined');
    expect(html).not.toContain('null');
  });

  it('shows a true 0% / 0 of N when no lessons are completed — an honest default, not a placeholder', () => {
    const html = render(pathWithSections());

    expect(html).toContain('0% complete (0 of 3 lessons)');
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('0 of 3 lessons completed');
  });

  it('reflects real completed-lesson data when provided, never a fabricated or stale count', () => {
    const html = render(pathWithSections(), 'ai_income_99', 'AI Income Starter Kit', new Set(['lesson-1']));

    expect(html).toContain('33% complete (1 of 3 lessons)');
    expect(html).toContain('1 of 3 lessons completed');
    expect(html).toContain('aria-valuenow="33"');
  });

  it('"Continue Learning" skips completed lessons and links to the first incomplete one', () => {
    const html = render(pathWithSections(), 'ai_income_99', 'AI Income Starter Kit', new Set(['lesson-1']));

    expect(html).toContain('/access/ai_income_99?path=course&amp;topic=lesson-2');
  });

  it('marks a completed lesson row with a completion indicator distinct from an incomplete one', () => {
    const html = render(pathWithSections(), 'ai_income_99', 'AI Income Starter Kit', new Set(['lesson-1']));

    const lesson1Index = html.indexOf('LLMs explained simply');
    const lesson2Index = html.indexOf('What is AI?');
    const before1 = html.slice(Math.max(0, lesson1Index - 900), lesson1Index);
    const before2 = html.slice(Math.max(0, lesson2Index - 900), lesson2Index);

    expect(before1).toContain('aria-label="Completed"');
    expect(before2).toContain('aria-label="Not completed"');
  });

  it('never invents duration, difficulty, course type, or lifetime-access claims', () => {
    const html = render(pathWithSections());

    expect(html).not.toMatch(/beginner|intermediate|advanced/i);
    expect(html).not.toMatch(/self-paced/i);
    expect(html).not.toMatch(/lifetime access/i);
    expect(html).not.toMatch(/\d+\s*(hours?|minutes?)/i);
  });

  it('shows only real, derived structural counts (sections/lessons) in the course details panel', () => {
    const html = render(pathWithSections());

    expect(html).toContain('2 sections');
    expect(html).toContain('3 lessons');
  });

  it('"Continue Learning" links to the first lesson in document order, scoped to this path', () => {
    const html = render(pathWithSections());

    expect(html).toContain('Continue Learning');
    expect(html).toContain('/access/ai_income_99?path=course&amp;topic=lesson-1');
  });

  it('renders Course Content, Resources, and Notes tabs, with Course Content active by default', () => {
    const html = render(pathWithSections());

    expect(html).toContain('Course Content');
    expect(html).toContain('Resources');
    expect(html).toContain('Notes');
  });

  it('does not fake Resources or Notes functionality — they are identified as not yet available', () => {
    const html = render(pathWithSections());

    expect(html).toContain('not available yet');
  });

  it('renders every section with a derived number, title, and real lesson count', () => {
    const html = render(pathWithSections());

    expect(html).toContain('AI Fundamentals');
    expect(html).toContain('Build AI Applications');
    expect(html).toContain('2 lessons');
    expect(html).toContain('1 lesson');
  });

  it('expands the first section by default and keeps the rest collapsed, without dropping their content from the page', () => {
    const html = render(pathWithSections());

    expect(html).toMatch(/aria-expanded="true"[^]*AI Fundamentals/);
    // Every lesson row is present in markup (for accessibility/SEO) even
    // when its section starts collapsed — only a CSS class hides it.
    expect(html).toContain('Your first agent');
  });

  it('every lesson row links to the dedicated topic page, scoped to this path', () => {
    const html = render(pathWithSections());

    expect(html).toContain('/access/ai_income_99?path=course&amp;topic=lesson-1');
    expect(html).toContain('/access/ai_income_99?path=course&amp;topic=lesson-2');
    expect(html).toContain('/access/ai_income_99?path=course&amp;topic=lesson-3');
  });

  it('shows a supported lesson-type hint derived from the real assetKind, never a fabricated label', () => {
    const html = render(pathWithSections());

    expect(html).toMatch(/pdf/i);
    expect(html).toMatch(/video/i);
  });

  it('renders the existing deterministic cover artwork for this path, not an invented or external image', () => {
    const html = render(pathWithSections());

    expect(html).toContain('<svg');
    expect(html).not.toMatch(/<img[^>]+src="https?:\/\//);
  });

  it('groups loose top-level lessons (no section wrapper) under a neutral trailing section instead of dropping them', () => {
    const rows: PublicContentItem[] = [
      item({ id: 'course2', nodeType: 'CONTAINER', parentId: null, title: 'Quick Course', orderIndex: 0 }),
      item({ id: 'loose-1', nodeType: 'ASSET', parentId: 'course2', title: 'Orientation', assetKind: 'pdf', orderIndex: 0 }),
    ];
    const path = buildContentTree(rows)[0]!;
    const html = render(path, 'ai_income_99', 'AI Income Starter Kit');

    expect(html).toContain('Orientation');
    expect(html).toContain('Lessons');
  });
});

'use client';

import Link from 'next/link';
import { ArrowLeft, Bot, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Circle, PlayCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { buttonVariants } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { cn } from '@/lib/utils';

import { Breadcrumbs } from '../app-shell/Breadcrumbs';

import { MarkLessonComplete } from './MarkLessonComplete';
import { ancestorPath, flattenTopics, getAdjacentTopicIds } from './topicNavigation';
import type { ContentTreeNode } from '../../src/cms-admin/contentTree';
import { assetIcon } from '../../src/cms-admin/assetIcon';
import { formatBytes } from '../../src/cms-admin/formatBytes';

interface SidebarSection {
  id: string;
  title: string;
  lessons: ContentTreeNode[];
}

/**
 * `tree` is a single resolved course/path (Plus's `[selectedPath]`, or
 * Pro's own `?path=`-scoped array) when it has exactly one CONTAINER
 * root -- in that case its own `id` is reused as `?path=` on every link
 * below, exactly like CourseDetailView's `lessonHref`, so Previous/Next/
 * sidebar navigation keeps that course selected instead of losing it.
 * Any other shape (the whole-tree fallback for a product with no
 * CMS-PO-014 path gate) falls back to a plain `?topic=` link, unchanged
 * from before this redesign.
 */
function scopedPathId(tree: ContentTreeNode[]): string | null {
  return tree.length === 1 && tree[0]!.nodeType === 'CONTAINER' ? tree[0]!.id : null;
}

function topicHref(productId: string, pathId: string | null, topicId: string): string {
  return pathId ? `/access/${productId}?path=${pathId}&topic=${topicId}` : `/access/${productId}?topic=${topicId}`;
}

/** Same grouping CourseDetailView's own `buildSections` uses over a
 * single path's children, generalized to also accept a bare multi-root
 * tree (no single course to group under) by grouping its own top-level
 * entries instead -- the sidebar still shows every real section/lesson
 * either way, just without a derived "course" for the Course Progress
 * panel's lesson-numbering header in that fallback case. */
function buildSidebarSections(tree: ContentTreeNode[], pathId: string | null): SidebarSection[] {
  const children = pathId ? tree[0]!.children : tree;
  const sections: SidebarSection[] = [];
  const loose: ContentTreeNode[] = [];

  for (const child of children) {
    if (child.nodeType === 'CONTAINER') {
      sections.push({ id: child.id, title: child.title, lessons: flattenTopics(child.children) });
    } else if (child.nodeType === 'ASSET') {
      loose.push(child);
    }
  }

  if (loose.length > 0) {
    sections.push({ id: `${pathId ?? 'tree'}-lessons`, title: 'Lessons', lessons: loose });
  }

  return sections;
}

// CMS-PO-013: the dedicated topic-detail page, server-rendered at
// /access/[productId]?topic=<assetId>. `topic` is always an ASSET
// (resolveTopicParam guarantees this). Matches the approved visual
// reference: a reading-first two-column layout (content + a Course
// Progress / Course Content sidebar), no permanent AI chat, no roadmap
// toggle. Same data (`tree`, the already entitlement/status-filtered CMS
// tree) and the same existing topicNavigation.ts helpers TopicView/
// CourseDetailView already use -- no new navigation decision, no new
// entitlement check, no new API route: the resource action below is the
// exact same `/access/[productId]/download/[assetId]` signed-redirect
// href TopicDetails.tsx has always used.
//
// 2026-11-18: records a real "view" of this topic (content_item_progress,
// Learning Progress Task 4's POST .../progress/view, cherry-picked from
// `feature/learning-progress`) on mount -- fire-and-forget, never blocks
// or affects rendering; a failure (e.g. offline) is swallowed, matching
// this being passive tracking, not a user-facing action. This is the
// only write this page performs automatically; marking a lesson
// COMPLETE is always an explicit click (MarkLessonComplete below).
//
// 2026-11-18 (redesign follow-up): `completedLessonIds` is the same real
// `content_item_progress` data CourseDetailView already receives
// (page.tsx's `loadCompletedLessonIds`, scoped to this same `tree`) --
// never fabricated, defaults to empty ("0% / 0 of N", an honest default)
// for any caller that hasn't wired it.
//
// "Ask about this topic" (DeepTutor architecture note, 2026-11-18): no AI
// backend, RAG pipeline, or vector store exists in this repository today
// (confirmed by investigation) -- this renders as a plain, explicitly
// non-interactive placeholder, the same pattern the app shell's own
// Sidebar already uses for a "Soon" nav entry (a `<div>`, never a
// link/button, with a muted "Soon" badge), so it can never be mistaken
// for a working feature. It carries `data-topic-id` so a future
// DeepTutor-backed implementation has the topic/document mapping it
// needs without this task inventing a new schema for it.
export function TopicDetailView({
  tree,
  productId,
  displayName,
  topic,
  completedLessonIds = new Set(),
}: {
  tree: ContentTreeNode[];
  productId: string;
  displayName: string;
  topic: ContentTreeNode;
  /** Real per-user lesson completion, scoped to `tree` -- see header comment. */
  completedLessonIds?: ReadonlySet<string> | undefined;
}) {
  const ancestors = ancestorPath(tree, topic.id);
  const nearestSection = ancestors[ancestors.length - 1] ?? null;
  const { prevId, nextId } = getAdjacentTopicIds(tree, topic.id);
  const pathId = scopedPathId(tree);
  const sections = buildSidebarSections(tree, pathId);
  const Icon = assetIcon(topic.assetKind);

  const lessons = flattenTopics(tree);
  const totalLessons = lessons.length;
  const completedCount = lessons.filter((lesson) => completedLessonIds.has(lesson.id)).length;
  const progressPercent = totalLessons === 0 ? 0 : Math.round((completedCount / totalLessons) * 100);

  const sectionLessons = nearestSection ? flattenTopics(nearestSection.children) : null;
  const positionInSection = sectionLessons ? sectionLessons.findIndex((lesson) => lesson.id === topic.id) : -1;

  const [expanded, setExpanded] = useState<Set<string>>(
    () => new Set(nearestSection ? [nearestSection.id] : sections[0] ? [sections[0].id] : []),
  );

  function toggleSection(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  useEffect(() => {
    fetch(`/access/${productId}/progress/view`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contentItemId: topic.id }),
    }).catch(() => undefined);
  }, [productId, topic.id]);

  return (
    <main id="main" className="flex flex-col gap-6">
      <div className="flex items-start gap-2">
        <Link
          href={`/access/${productId}`}
          aria-label="Back to course overview"
          className="shrink-0 pt-0.5 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Breadcrumbs
          items={[
            { label: 'My Library', href: '/access' },
            { label: displayName, href: `/access/${productId}` },
            ...ancestors.map((ancestor) => ({ label: ancestor.title })),
            { label: topic.title },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {nearestSection && positionInSection !== -1 && sectionLessons ? (
                <p className="m-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {nearestSection.title} • Lesson {positionInSection + 1} of {sectionLessons.length}
                </p>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                {prevId ? (
                  <Link
                    href={topicHref(productId, pathId, prevId)}
                    className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1')}
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </Link>
                ) : (
                  <span
                    className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'gap-1 opacity-50')}
                    aria-disabled="true"
                  >
                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                    Previous
                  </span>
                )}
                {nextId ? (
                  <Link
                    href={topicHref(productId, pathId, nextId)}
                    className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'gap-1')}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <span
                    className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'gap-1 opacity-50')}
                    aria-disabled="true"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" aria-hidden="true" />
                  </span>
                )}
              </div>
            </div>

            <h1 className="m-0 text-[22px] font-[number:var(--acos-weight-bold)] leading-[28px] text-foreground md:text-[length:var(--acos-type-3xl)] md:leading-[34px]">
              {topic.title}
            </h1>
            {(topic.assetKind || topic.bytes !== null) && (
              <div className="flex items-center gap-2">
                {topic.assetKind && (
                  <Badge variant="muted" className="uppercase">
                    {topic.assetKind}
                  </Badge>
                )}
                {topic.bytes !== null && (
                  <span className="text-sm text-muted-foreground">{formatBytes(Number(topic.bytes))}</span>
                )}
              </div>
            )}
            {topic.description && (
              <p className="m-0 max-w-[65ch] text-[length:var(--acos-type-base)] leading-[21px] text-muted-foreground">
                {topic.description}
              </p>
            )}
          </div>

          {/* Resource card: the same signed-redirect download route
              TopicDetails.tsx has always linked to, just restyled --
              every topic this page ever renders is an ASSET (the only
              nodeType resolveTopicParam resolves), so there is no
              "no resource" state to hide here. */}
          <Card className="rounded-2xl">
            <CardHeader>
              <CardTitle className="text-base">Topic Reference</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-0">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-foreground">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-foreground">{topic.title}</span>
                  <span className="text-xs text-muted-foreground">
                    {topic.assetKind ?? 'Resource'}
                    {topic.bytes !== null ? ` · ${formatBytes(Number(topic.bytes))}` : ''}
                  </span>
                </div>
              </div>
              <a
                href={`/access/${productId}/download/${topic.id}`}
                className={cn(buttonVariants({ variant: 'primary', size: 'sm' }))}
              >
                Download{topic.assetKind ? ` ${topic.assetKind.toUpperCase()}` : ''}
              </a>
            </CardContent>
          </Card>

          {/* `key`: without it, React reuses this client component's
              instance (same position in the tree) across a Previous/
              Next/sidebar navigation to a different topic, since only
              `topic` changes -- so its `useState('idle')` status from
              the PREVIOUS topic (e.g. 'done' after marking it complete)
              leaks onto the new one, showing "Marked complete" for a
              lesson that was never actually completed. Keying by
              `topic.id` forces a real remount on every topic change. */}
          <MarkLessonComplete
            key={topic.id}
            productId={productId}
            contentItemId={topic.id}
            initiallyCompleted={completedLessonIds.has(topic.id)}
          />

          {/* Explicit, clearly non-functional placeholder -- see header
              comment. Never a link/button, never a fake response. */}
          <Card className="rounded-2xl border-dashed" data-topic-id={topic.id}>
            <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent text-muted-foreground">
                  <Bot className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="flex flex-col">
                  <span className="text-sm font-medium text-foreground">Ask about this topic</span>
                  <span className="text-xs text-muted-foreground">
                    AI assistance grounded in this topic&apos;s reference material.
                  </span>
                </div>
              </div>
              <Badge variant="muted">Soon</Badge>
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-col gap-4 lg:order-last">
          <Card className="rounded-2xl">
            <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Course Progress</CardTitle>
              <span className="text-sm font-semibold text-foreground">{progressPercent}%</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              <ProgressBar value={progressPercent} size="sm" />
              <p className="m-0 text-sm text-muted-foreground">
                {completedCount} of {totalLessons} lesson{totalLessons === 1 ? '' : 's'} completed
              </p>
            </CardContent>
          </Card>

          <Card className="rounded-2xl">
            <CardHeader>
              <CardTitle className="text-base">Course Content</CardTitle>
            </CardHeader>
            <CardContent className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto p-2">
              {sections.map((section, index) => {
                const isOpen = expanded.has(section.id);
                return (
                  <div key={section.id} className="overflow-hidden rounded-xl border border-border">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={`topic-nav-${section.id}-panel`}
                      onClick={() => toggleSection(section.id)}
                      className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Badge variant="outline" className="shrink-0">
                          {String(index + 1).padStart(2, '0')}
                        </Badge>
                        <span className="truncate text-sm font-semibold text-foreground">{section.title}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <span className="text-xs text-muted-foreground">
                          {section.lessons.length} lesson{section.lessons.length === 1 ? '' : 's'}
                        </span>
                        <ChevronDown
                          className={cn('h-4 w-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')}
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                    <div id={`topic-nav-${section.id}-panel`} className={cn(isOpen ? 'block' : 'hidden')}>
                      <ul
                        className="flex flex-col divide-y divide-border border-t border-border"
                        style={{ listStyle: 'none', margin: 0, padding: 0 }}
                      >
                        {section.lessons.map((lesson) => {
                          const isCurrent = lesson.id === topic.id;
                          const isComplete = completedLessonIds.has(lesson.id);
                          return (
                            <li key={lesson.id}>
                              <Link
                                href={topicHref(productId, pathId, lesson.id)}
                                aria-current={isCurrent ? 'true' : undefined}
                                className={cn(
                                  'flex items-center gap-2 px-3 py-2 text-sm',
                                  isCurrent
                                    ? 'bg-accent font-medium text-foreground'
                                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                                )}
                              >
                                {isComplete ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="Completed" />
                                ) : isCurrent ? (
                                  <PlayCircle className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                                ) : (
                                  <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Not completed" />
                                )}
                                <span className="truncate">{lesson.title}</span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}

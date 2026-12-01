'use client';

import Link from 'next/link';
import { ArrowLeft, CheckCircle2, ChevronDown, Circle, PlayCircle } from 'lucide-react';
import { useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { buttonVariants } from '@/components/ui/Button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { cn } from '@/lib/utils';

import { Breadcrumbs } from '../app-shell/Breadcrumbs';

import { LearningPathCover } from './covers/LearningPathCover';
import { flattenTopics } from './topicNavigation';
import type { ContentTreeNode } from '../../src/cms-admin/contentTree';
import { assetIcon } from '../../src/cms-admin/assetIcon';

type CurriculumTab = 'content' | 'resources' | 'notes';

interface CourseSection {
  id: string;
  title: string;
  lessons: ContentTreeNode[];
}

// CMS-PO-016 (supersedes CMS-PO-011(A)/(B) for this one entry point — see
// that governance record's addendum): the single curriculum view for a
// resolved learning path (`/access/[productId]?path=<id>`), replacing the
// Roadmap/Topic-View toggle with the approved reference's tabbed,
// accordion-based course page. Nothing about entitlement, the CMS data
// flow, or topicNavigation.ts's own resolution logic changes here — this
// is presentation only, over the exact same effective-status-filtered
// tree ProductRoadmap already received.
//
// 2026-11-18: `completedLessonIds` is real per-user completion data
// (content_item_progress, Learning Progress Task 3's `listForUser`,
// cherry-picked from the previously-unmerged `feature/learning-progress`
// branch) — never a fabricated or always-zero placeholder. The caller
// (page.tsx) computes it; this component only aggregates/displays it.
//
// Groups `path`'s own CONTAINER children as curriculum sections (lessons =
// flattenTopics of that section, so an arbitrarily nested sub-section
// still flattens to its real leaf lessons); any loose top-level ASSET
// child (no section wrapper) is collected into a single trailing
// "Lessons" group rather than dropped or re-labeled as something invented.
function buildSections(path: ContentTreeNode): CourseSection[] {
  const sections: CourseSection[] = [];
  const loose: ContentTreeNode[] = [];

  for (const child of path.children) {
    if (child.nodeType === 'CONTAINER') {
      sections.push({ id: child.id, title: child.title, lessons: flattenTopics(child.children) });
    } else {
      loose.push(child);
    }
  }

  if (loose.length > 0) {
    sections.push({ id: `${path.id}-lessons`, title: 'Lessons', lessons: loose });
  }

  return sections;
}

function lessonHref(productId: string, pathId: string, lessonId: string): string {
  return `/access/${productId}?path=${pathId}&topic=${lessonId}`;
}

export function CourseDetailView({
  path,
  productId,
  displayName,
  completedLessonIds = new Set(),
}: {
  path: ContentTreeNode;
  productId: string;
  displayName: string;
  /**
   * Real `content_item_progress` rows (Learning Progress Task 3,
   * `listForUser`) for this path's lessons — never fabricated. Defaults
   * to empty for callers that haven't wired progress yet (tests, the
   * visual-verification harness); an empty set renders a true 0%, not a
   * placeholder.
   */
  completedLessonIds?: ReadonlySet<string> | undefined;
}) {
  const sections = buildSections(path);
  const lessons = flattenTopics(path.children);
  const totalLessons = lessons.length;
  const completedCount = lessons.filter((lesson) => completedLessonIds.has(lesson.id)).length;
  const progressPercent = totalLessons === 0 ? 0 : Math.round((completedCount / totalLessons) * 100);
  // "Continue" means the next thing to do: the first lesson not yet
  // completed, falling back to the very first lesson once every lesson
  // is done (or if there are none) — never undefined while any lesson
  // exists.
  const continueLesson = lessons.find((lesson) => !completedLessonIds.has(lesson.id)) ?? lessons[0] ?? null;

  const [tab, setTab] = useState<CurriculumTab>('content');
  const [expanded, setExpanded] = useState<Set<string>>(() => (sections[0] ? new Set([sections[0].id]) : new Set()));

  function toggleSection(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <main id="main" className="flex flex-col gap-6">
      <div className="flex items-center gap-2">
        <Link href="/access" aria-label="Back to My Library" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Breadcrumbs
          items={[
            { label: 'My Library', href: '/access' },
            { label: displayName, href: `/access/${productId}` },
            { label: path.title },
          ]}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-6">
          {/* Course header — title/description from real CMS fields, and a
              real completed/total lesson count and progress bar backed by
              content_item_progress (Learning Progress Task 3). An empty
              completedLessonIds renders a true 0%, never a placeholder. */}
          <div className="flex flex-col gap-3">
            <h1 className="m-0 text-[22px] font-[number:var(--acos-weight-bold)] leading-[28px] text-foreground md:text-[length:var(--acos-type-3xl)] md:leading-[34px]">
              {path.title}
            </h1>
            {path.description && (
              <p className="m-0 max-w-[65ch] text-[length:var(--acos-type-base)] leading-[21px] text-muted-foreground">
                {path.description}
              </p>
            )}
            <p className="m-0 text-sm text-muted-foreground">
              {progressPercent}% complete ({completedCount} of {totalLessons} lesson{totalLessons === 1 ? '' : 's'})
            </p>
            {totalLessons > 0 && <ProgressBar value={progressPercent} size="sm" className="max-w-sm" />}
            {continueLesson && (
              <Link
                href={lessonHref(productId, path.id, continueLesson.id)}
                className={cn(buttonVariants({ variant: 'primary', size: 'sm' }), 'w-fit gap-2')}
              >
                <PlayCircle className="h-4 w-4" aria-hidden="true" />
                Continue Learning
              </Link>
            )}
          </div>

          {/* Tabs — Course Content is the only one with real functionality
              today; Resources and Notes are explicitly deferred rather
              than faked, per the task's own instruction. */}
          <div role="tablist" aria-label="Course sections" className="flex gap-1 border-b border-border">
            {(
              [
                ['content', 'Course Content'],
                ['resources', 'Resources'],
                ['notes', 'Notes'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={cn(
                  'border-b-2 px-4 py-2 text-sm font-medium transition-colors',
                  tab === value
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={cn('flex flex-col gap-3', tab !== 'content' && 'hidden')}>
              {sections.length === 0 ? (
                <EmptyState title="No lessons yet" description="Check back soon — content is added regularly." />
              ) : (
                sections.map((section, index) => {
                  const isOpen = expanded.has(section.id);
                  return (
                    <Card key={section.id} className="overflow-hidden rounded-2xl">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`section-${section.id}-panel`}
                        onClick={() => toggleSection(section.id)}
                        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
                      >
                        <span className="flex items-center gap-3">
                          <Badge variant="outline" className="shrink-0">
                            {String(index + 1).padStart(2, '0')}
                          </Badge>
                          <span className="text-[length:var(--acos-type-md)] font-[number:var(--acos-weight-bold)] text-foreground">
                            {section.title}
                          </span>
                        </span>
                        <span className="flex items-center gap-3">
                          <span className="text-sm text-muted-foreground">
                            {section.lessons.length} lesson{section.lessons.length === 1 ? '' : 's'}
                          </span>
                          <ChevronDown
                            className={cn('h-4 w-4 text-muted-foreground transition-transform', isOpen && 'rotate-180')}
                            aria-hidden="true"
                          />
                        </span>
                      </button>
                      <div id={`section-${section.id}-panel`} className={cn(isOpen ? 'block' : 'hidden')}>
                        <ul className="flex flex-col divide-y divide-border border-t border-border" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                          {section.lessons.map((lesson) => {
                            const Icon = assetIcon(lesson.assetKind);
                            const isComplete = completedLessonIds.has(lesson.id);
                            return (
                              <li key={lesson.id}>
                                <Link
                                  href={lessonHref(productId, path.id, lesson.id)}
                                  className="flex items-center gap-3 px-4 py-3 hover:bg-accent"
                                >
                                  {isComplete ? (
                                    <CheckCircle2
                                      className="h-4 w-4 shrink-0 text-success"
                                      aria-label="Completed"
                                    />
                                  ) : (
                                    <Circle className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Not completed" />
                                  )}
                                  <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                  <span className="flex-1 text-sm text-foreground">{lesson.title}</span>
                                  {lesson.assetKind && (
                                    <Badge variant="muted" className="uppercase">
                                      {lesson.assetKind}
                                    </Badge>
                                  )}
                                </Link>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    </Card>
                  );
                })
              )}
          </div>

          <div className={cn(tab !== 'resources' && 'hidden')}>
            <EmptyState
              title="Resources are not available yet"
              description="This course has no supplementary resources in the system yet."
            />
          </div>

          <div className={cn(tab !== 'notes' && 'hidden')}>
            <EmptyState title="Notes are not available yet" description="Note-taking on lessons is not yet built." />
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="overflow-hidden rounded-2xl p-0">
            <LearningPathCover id={path.id} className="h-36 w-full object-cover" />
          </Card>

          <Card className="rounded-2xl">
            <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
              <CardTitle className="text-base">Your Progress</CardTitle>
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
              <CardTitle className="text-base">Course Details</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
              <p className="m-0">
                {sections.length} section{sections.length === 1 ? '' : 's'}
              </p>
              <p className="m-0">
                {totalLessons} lesson{totalLessons === 1 ? '' : 's'}
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </main>
  );
}

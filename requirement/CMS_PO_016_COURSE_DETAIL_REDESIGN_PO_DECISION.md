# Governance Record: Course Detail Page Redesign (CMS-PO-016)

**Scope:** Records the Product Owner's authorization to supersede CMS-PO-011(A) and CMS-PO-011(B) for one specific case — a resolved, single selected learning path at `/access/[productId]?path=<id>` — replacing the Roadmap View / Topic View in-page toggle with a tabbed, accordion-based course detail page matching an attached visual reference. No other part of CMS-PO-011 (Topic View's section labels, CMS-PO-011(C)'s no-persistence rule, or CMS-PO-011(E)'s node-interactivity requirement) is touched, and no entitlement, CMS data flow, or `topicNavigation.ts` resolution logic changes.

## 1. Background — why this decision was needed

A UI redesign task (2026-11-18, pasted implementation brief plus a reference screenshot) asked for a "premium, modern study-platform" course detail page: a course header with a `Continue Learning` action, `Course Content` / `Resources` / `Notes` tabs, an accordion curriculum (sections → lesson rows), and a right-hand info panel (artwork, course details).

Inspecting the existing implementation (`ProductRoadmap.tsx`, `RoadmapView.tsx`, `TopicView.tsx`) found that the page this brief targets is exactly the one CMS-PO-011 governs: a roadmap.sh-style flowchart ("Roadmap View") and a flat sequential list ("Topic View") behind an in-page toggle, with Roadmap View as the default. The reference design has neither a flowchart nor a toggle — it is a different interaction model, not a visual reskin of the approved one. Proceeding would have silently changed approved product behavior, which `CLAUDE.md` §4 forbids without explicit authorization.

## 2. The decision, as proposed and approved

> **CMS-PO-016 — Course detail page, resolved single path only.** When `/access/[productId]?path=<id>` resolves to a genuine top-level learning-path CONTAINER (Plus's CMS-PO-014 flow, and Pro's equivalent repository-detail flow), render the new tabbed/accordion course detail view instead of `ProductRoadmap`'s Roadmap View / Topic View toggle. CMS-PO-011(A) ("one page, two views behind an in-page toggle") and CMS-PO-011(B) (Roadmap View default) are superseded **for this one case only**.

Presented alternatives (2026-11-18, in-session):
- **(a) Supersede CMS-PO-011 for the single-path case — selected.**
- (b) Keep the Roadmap/Topic-View toggle exactly as-is and only restyle its chrome (header/right panel) around it — rejected: would not match the reference's accordion curriculum at all, since that content model doesn't exist in Roadmap/Topic View.
- (c) Add the new accordion view as a third option alongside the existing toggle — rejected: three competing views for the same content is more complexity than the brief asked for, and the Product Owner's own choice was to replace, not add.

## 3. What is NOT changed

- **ProductRoadmap, RoadmapView, TopicView, RoadmapFlowchart, TopicDetails** are untouched and still render exactly as before for every case CMS-PO-016 doesn't cover: Pro's bare `?topic=` deep link with no `?path=` (whole-tree fallback), and any other CMS-eligible product with no resolved single path. CMS-PO-011 remains in force for those.
- **TopicDetailView** (CMS-PO-013's dedicated per-lesson page) is unchanged; the new course detail view links to it exactly as `TopicView` already did (`?path=<id>&topic=<id>`).
- **Entitlement gate, CMS data flow, `topicNavigation.ts`'s resolution functions** (`resolvePathParam`, `resolveTopicParam`, `flattenTopics`, etc.) are unchanged — the new view is presentation only, over the same effective-status-filtered tree.
- **No completion/progress tracking exists in this codebase** (confirmed: no `learnerProgress`/completion columns or service). The new page does not fabricate a completion percentage, a progress bar, or an "X of Y lessons completed" claim; it shows only real, derived counts (lesson/section counts from the actual CMS tree). A separate `feature/learning-progress` branch/worktree exists in this repository with what looks like unmerged progress-tracking work — out of scope here, not merged, not relied upon.
- **Resources and Notes tabs** are real UI (not literally absent) but are explicitly non-functional placeholders (`"...are not available yet"`), since no resources/notes data model exists — per the brief's own instruction not to fake functionality that isn't built.

## 4. Relationship to existing governance

Narrowly supersedes CMS-PO-011(A) and CMS-PO-011(B) for the single-resolved-path case only (see §3). Does not alter CMS-PO-011(C), (D), or (E); CMS-PO-013; or CMS-PO-014/CMS-PO-015 (Learning Path Selection, Repository Selection, lifecycle-status inheritance), all of which continue to gate entry into this page exactly as before.

## 5. Approval

Approved via in-session chat instruction, 2026-11-18 ("Supersede CMS-PO-011 (Recommended)"), in response to this record's own options (a)/(b)/(c) above, presented before any implementation began.

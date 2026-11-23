---
name: learning-progress-review
description: 2026-11-18 security review of Learning Progress (content_item_progress) cherry-pick + listForUser + UI wiring; verdict safe to ship, Low findings only
metadata:
  type: project
---

2026-11-18: reviewed Learning Progress on branch feature/client-intent-discovery-complete (cherry-picked from feature/learning-progress, plus new listForUser + TopicDetailView/MarkLessonComplete/CourseDetailView wiring). Verdict: safe to ship, no critical/high/medium.

Open Low items at time of review: MarkLessonComplete treats a followed 307-to-login as success (fetch default redirect: 'follow'); rate limit consumed before Content-Type/Origin checks; page.tsx listForUser failure fails the whole course page.

**Why:** PO required an independent review before calling the feature done.
**How to apply:** On re-review, check whether those Low items were fixed; don't re-derive F1-F5 lock/race analysis unless repository SQL changed. Related: [[cms-po-015-review]].

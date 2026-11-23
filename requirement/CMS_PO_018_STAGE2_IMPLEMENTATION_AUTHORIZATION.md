# CMS-PO-018 — Stage 2 ACOS Internal Integration: Implementation Authorization

**Decision ID:** CMS-PO-018-STAGE2-AUTH (new record; CMS-PO-018 itself is not renumbered or rewritten)
**Status: AUTHORIZED BY PRODUCT OWNER — BOUNDED IMPLEMENTATION, PENDING INDEPENDENT REVIEW BEFORE COMPLETION.** Recorded 2026-11-20. This record grants **Authorization Gate 1** (Stage 2 implementation) exactly as scoped in `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md` — it does not redefine, expand, or loosen that scope. It does **not** grant Authorization Gate 2 (external inference/spend), Gate 3 (Stage 3 validation), or Gate 4 (Stage 4 learner pilot) — see §4.

**Label discipline (carried forward, unchanged from every record in this chain):** this document distinguishes **Privacy Option B** (Third-Party AI Data Privacy — how much learner data may leave ACOS, unaffected by this authorization), **Architecture Option B** (CMS-PO-018 §12/§12a — the selected LLM-grounded architecture this Stage 2 work implements), **integration-strategy Option D** (CMS-PO-017 §3 — selective reuse, unaffected), and **Retrieval Technology Option C** (`CMS_PO_017_RETRIEVAL_TECHNOLOGY_PO_DECISION.md` §6 — the Product Owner's just-recorded selection: defer final selection, lexical-default, replaceable interface, which this Stage 2 work's retrieval component must implement as a swappable interface, per §1 below).

---

## 1. Authorized Scope — Exact, Not Redefined

This authorization adopts, **verbatim and without expansion**, the scope defined in `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md` §§2-3:

- **File-change scope:** zero existing ACOS files require modification (re-verified in that proposal, not merely assumed). One new internal-only API route under `apps/web/app/api/<new-path>/route.ts` (no central router file to register it in — Next.js App Router auto-discovers it). One new package (e.g. `packages/core-tutoring`, following `packages/core-research`'s existing adapter/factory pattern).
- **The 11 components** exactly as that proposal's §3 lists them: (1) ACOS authentication — reuse `requireUser` unmodified; (2) Plus entitlement enforcement — reuse `cmsAccessGate` unmodified; (3) CMS topic/ancestor-status validation — reuse `contentItemRepository` unmodified; (4) server-side topic-to-document allow-list — new code, modeled on the Stage 1/1.1 prototype's `allowlist.py` design, re-implemented against real `contentItemRepository` data; (5) document-scoped retrieval — new code, **implemented behind a swappable interface, defaulting to lightweight lexical retrieval per Retrieval Technology Option C** (now selected; this component must not hard-code Retrieval Option B's embedding approach, since that was not selected); (6) chunk-level document authorization — new code, modeled on `generation_boundary.py`'s defense-in-depth pattern; (7) evidence sufficiency classification — new code implementing Prompt A against real ACOS-sourced synthetic/approved content; (8) grounded answer generation — new code implementing Prompt B; (9) independent answer verification — new code implementing Prompt C (same-model, per CMS-PO-018 §12a condition 7's current status; a cross-model decision remains separately open, not resolved here); (10) PDF page-level citations — reuse the existing page-aware chunking pattern; (11) usage/rate/cost controls — new code modeled on the Stage 1/1.1 prototype's `ledger.py` persistent, concurrency-safe, fail-closed reservation pattern, re-implemented against ACOS's own persistence layer, with a **placeholder** question-cap/budget figure pending CMS-PO-017 §13 items 3/4 (not resolved here — the placeholder must be conservative and clearly marked as provisional).
- **Dependencies permitted:** none beyond what Stage 1/2B.3A's isolated prototype already used, unless Retrieval Technology Option C's eventual production implementation is later changed to Retrieval Option B — not authorized by this record.
- **Database changes:** none — `content_items`'s existing schema already supports the required mapping.
- **Components explicitly excluded:** any existing ACOS learner-facing UI (including `TopicDetailView.tsx`); any existing auth/entitlement/CMS/payment file; any database migration; any Pro (Build) or Max (Earn) product code; any real provider SDK call outside the explicit bounded-experiment pattern (which itself requires a separate Gate 2 authorization, not granted here).

**The approved file/component scope above may not be expanded without further Product Owner authorization.**

---

## 2. Mandatory Restrictions (binding on all Stage 2 work)

1. **Synthetic and explicitly approved non-personal content only** — no real learner questions, no real learner-specific conversation history, no unapproved Plus PDF excerpts, at any point in Stage 2 implementation or testing.
2. **Existing ACOS authentication, Plus entitlement, and CMS enforcement remain authoritative** — components 1-3 above are reused unmodified; Stage 2 must never introduce a parallel or bypassable auth/entitlement/CMS-authority path.
3. **Server-side topic/document allow-list** (component 4) is mandatory, not optional, per CMS-PO-018 §12a condition 4.
4. **Chunk-level authorization before any generation call** (component 6) is mandatory, per CMS-PO-018 §12a condition 5 — unauthorized chunks must never reach generation.
5. **Evidence sufficiency, grounded generation, and independent verification** (components 7-9) must all be implemented as designed in the already-researched Prompt A/B/C specifications — no shortcut that skips the sufficiency-classification step before generation.
6. **PDF page citations and explicit no-answer behavior** (component 10, and the no-answer design from Architecture Option B) must be preserved exactly as researched.
7. **Fail-closed security behavior** — authorization, retrieval, or verification failure must stop execution before any generation call; no global/unscoped retrieval fallback under any failure mode.
8. **Deterministic fake generation by default** — all structural, security, and logic testing must use a fake/stub generation client (mirroring the Stage 1 prototype's `FakeGenerationClient`), per Privacy Option B and per Gate 2 not being granted here. Real inference is out of scope for this authorization entirely.
9. **Independent security review required before Stage 2 is considered complete** — a reviewer genuinely independent of whoever implements Stage 2 must reproduce the key security tests (the forged-scope-equivalent exploit attempt, cross-topic isolation, the newly-possible cross-user isolation test, the defense-in-depth chunk-boundary check) and sign off, mirroring the Stage 1 → Stage 1.1 pattern. **Stage 2 must not be self-certified by its own implementer.** Stage 2 is not complete until this review reports zero Critical and zero Important findings, or until any findings are resolved and independently re-reviewed.

---

## 3. What This Authorization Does Not Permit

- **No real learner questions, learner-specific history, or unapproved Plus PDF excerpts may be processed externally** — restated from §2.1, binding throughout.
- **No deployment** of any kind.
- **No learner access** of any kind, pilot or otherwise.
- **No Stage 3 or Stage 4 work** — these require their own separate, explicit Product Owner authorization (see §4).
- **No external LLM/provider inference call** — this requires Authorization Gate 2, not granted by this record (see §4). This includes the C07 verifier experiment, which is authorized only in principle, separately, in `CMS_PO_018_C07_VERIFIER_EXPERIMENT_AUTHORIZATION.md` — that record's own execution prerequisite must still be satisfied before any call under it is made, and that authorization does not expand this one.
- **No expansion of the approved file/component scope in §1** without further Product Owner authorization.

---

## 4. Authorization Gates — Restated, Four Distinct

Per `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md` §6, unchanged by this record:

1. **Stage 2 implementation authorization — GRANTED by this record**, exactly as scoped in §1-2 above.
2. **External inference authorization** — a separate, bounded grant (its own call-count/budget ceiling) permitting any real model call within or alongside Stage 2. **Not granted by this record.** The C07 verifier experiment's in-principle authorization is a separate document and still requires its own execution prerequisite to be satisfied before any call is made.
3. **Stage 3 — integrated security and functional validation** — **not granted by this record**; requires Stage 2 to be substantially complete and independently reviewed first.
4. **Stage 4 — controlled learner pilot** — **not granted by this record**; requires Stage 3 completion, resolution of remaining CMS-PO-017 §13 items, and a separate reconsideration of Privacy Option B itself (since a learner pilot requires real learner questions, which Option B currently prohibits).

**Explicit statement:** this authorization (Gate 1) does not automatically authorize Gate 2 (API spending / real inference) or any real learner-data processing.

---

## 5. Relationship to Governance

- **CMS-PO-017's approved scope and historical decisions remain unchanged** — including §13, §16, §17.
- **CMS-PO-018 Architecture Option B (§12/§12a) remains unchanged** — this authorization implements it, does not amend it.
- **Privacy Option B remains unchanged** — this authorization operates entirely within its restriction (§2.1, §2.8 above).
- **Retrieval Technology Option C (just selected) is the retrieval approach this authorization's component 5 must implement** — cited, not altered, by this record.
- **No CMS-PO-017 §13 item is closed by this record** beyond what has already been explicitly recorded elsewhere (item 7, via the companion retrieval decision).
- **Stage 3 and Stage 4 are not authorized by this record, under any circumstances.**

---

## 6. Decision Revision History

| Version | Date | Change |
|---|---|---|
| v1.0 | 2026-11-20 | Initial record created, recording the Product Owner's authorization of Stage 2 implementation (Gate 1) exactly as scoped in `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md`, with 9 mandatory restrictions and an independent-review requirement before completion. Gates 2/3/4 explicitly not granted. |

---

## Preservation Verification

- **Frozen dataset checksum:** recomputed `e7578407dbb86005c79db5da542848c9bdf6fbd4585e12a72c82e54ec067abeb` — matches `held_out_dataset_v1.FROZEN.sha256` exactly.
- **Ledger state:** read directly — `{"call_count": 42, "cumulative_cost_inr": 3.3805259999999997}` — unchanged. This record makes no ledger reservation.
- **CMS-PO-017 (including §13/§16/§17), CMS-PO-018 (including §12a), the Third-Party AI Data Privacy decision record, the Remaining Decisions Closure Plan, the Traceability Matrix, the Stage 2 Readiness Assessment, and `CMS_PO_018_STAGE2_FINAL_AUTHORIZATION_PROPOSAL.md` itself** were read only; none was modified.
- **`git status --short`:** unchanged from before this task except for this new file and its two companions (the retrieval-technology decision edit, and `CMS_PO_018_C07_VERIFIER_EXPERIMENT_AUTHORIZATION.md`).
- **Zero API/network calls** were made or needed.
- **No code changes, dependency installs, database migrations, or deployment** occurred — this is a governance record only.
- **No commits or pushes** were made.

This document authorizes Stage 2 implementation (Gate 1) exactly as scoped above. It does not authorize Gate 2, Stage 3, or Stage 4. No implementation work was performed by this record itself.

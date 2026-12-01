# AI Tutor Configuration — Stage 1 (Administrative Records Only)

Implements `requirement/CMS_PO_021_GLOBAL_AI_TUTOR_CMS_CONFIGURATION_PO_DECISION.md` v1.6 §6b, approved by the Product Owner 2026-12-01.

**This is administrative configuration persistence only. No part of this capability is read by, or has any effect on, the running AI Tutor application.** There is no "current configuration" concept, no activation, and no runtime resolution — see §6b.2.

## What this is for

A durable, auditable record of AI Tutor configuration proposals/decisions, stored append-only, for a CMS administrator to create and review. A future, separately authorized decision would connect this storage to actual runtime enforcement — nothing here does that.

## Record structure

Each `ai_tutor_config_versions` row (migration `0075_ai_tutor_config_versions`) has:

| Field | Type | Rule |
|---|---|---|
| `id` | `TEXT` (UUID) | Generated server-side |
| `daily_accepted_request_limit` | `INTEGER` | Must be exactly `50` (CMS-PO-021 §3.2) — enforced by a CHECK constraint |
| `monthly_budget_paise` | `INTEGER` | Must be exactly `50000` / ₹500 (§3.3) — CHECK constraint |
| `max_output_tokens` | `INTEGER` | Must be exactly `300` (§3.4) — CHECK constraint |
| `gemini_model` | `TEXT`, nullable | Must be `NULL` — no model is approved. CHECK constraint enforces this. |
| `fx_rate` | `DOUBLE PRECISION`, nullable | Must be `NULL` — no rate is Finance-approved. CHECK constraint enforces this. |
| `fx_rate_updated_at` | `TIMESTAMP`, nullable | Must be `NULL`, for the same reason. |
| `per_request_reservation_paise` | `INTEGER`, nullable | Must be `NULL` — no figure is approved. |
| `created_by` | `TEXT` | FK to `users(id)`, server-resolved from the authenticated session — never client-suppliable |
| `created_at` | `TIMESTAMP` | Server-generated (column default) |

A future, separately authorized decision would be required before any of the three permanently-null fields above could ever hold a real value — this schema's own CHECK constraints prevent it regardless of what application code attempts.

## The three approved APIs

Exported from `@acos/core-tutoring`, wired into `apps/web/src/server/commerceRepositories.ts` as `aiTutorConfigVersions`:

- `createAiTutorConfigVersion` (`AiTutorConfigVersionRepository.create`) — `POST /api/cms/admin/ai-tutor-config`
- `listAiTutorConfigVersions` (`.list`) — `GET /api/cms/admin/ai-tutor-config` (optional `?limit=` and `?beforeCreatedAt=&beforeId=` keyset-pagination query params)
- `getAiTutorConfigVersionById` (`.findById`) — `GET /api/cms/admin/ai-tutor-config/[id]`

**There is no `getCurrentAiTutorConfig` and none is authorized.** Every record returned by `list`/`findById` is a plain historical entry — never labeled current or active.

## Validation (`aiTutorConfigValidation.ts`)

`validateCreateAiTutorConfigVersionBody` is the single boundary between an arbitrary HTTP request body and the repository's literal-typed input. It rejects, explicitly: missing fields, unknown fields (including an attempt to supply `createdBy` in the body), wrong types, any value for the three mandatory fields other than the exact approved figure, and any non-`null` value for the three permanently-unresolved fields. A request failing any single check is rejected in full — nothing is partially persisted.

## Authorization

`requireUser` + `requireCmsAdmin` — the same mechanism already used by every other CMS admin route in this repository (e.g. `display-names`). No new authorization mechanism was introduced.

## Append-only behavior and its known limitation

Migration `0075` adds `BEFORE UPDATE`, `BEFORE DELETE` (row-level), and `BEFORE TRUNCATE` (statement-level) triggers that unconditionally raise an exception, modeled on the existing `0030_research_signal_authorization_evidence` precedent. There is no `update`/`delete` method on the repository interface at all.

**Known, disclosed limitation:** this repository has a single `DATABASE_URL`, used both for migrations and by the application's runtime client — there is no migration-owner/runtime-role separation. The table's owning role can `ALTER TABLE ... DISABLE TRIGGER` before an otherwise-blocked operation. These protections guard the application's own code path and accidental misuse; they do **not** guard against a privileged actor with direct database access and ALTER rights. Closing that gap requires a separate database-role-separation change, outside this Stage 1 scope.

## Audit metadata

`created_by` and `created_at` are populated only by server-side code (`createAiTutorConfigVersion`'s caller passes the authenticated `userId`; `created_at` is a column default) — never from a request body. Two concurrent creates using the identical payload are expected to produce two independent records, which may legitimately share the same `created_by` and very similar `created_at` values — this is not a defect (CMS-PO-021 §6b.5).

## Explicit Stage 1 exclusions

No runtime configuration selection/resolution; no changes to `acceptTutoringRequest`/`reconcileTutoringRequest`; no accounting integration; no Gemini adapter changes; no Option D integration; no model selection/approval; no external inference; no learner-data transmission; no feature-flag activation; no learner-facing exposure; no deployment/release.

## Running the tests

```bash
# Unit tests (fake pool, no real database):
pnpm --filter @acos/core-tutoring test -- --run aiTutorConfig
pnpm --filter @acos/web test -- --run ai-tutor-config

# Real-PostgreSQL integration tests:
docker compose -f docker-compose.test.yml up -d
cd tests && npx vitest run --config integration/vitest.config.ts ai-tutor-config
docker compose -f docker-compose.test.yml down -v   # when finished
```

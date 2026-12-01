-- 0075_ai_tutor_config_versions
-- =======================================================================
-- CMS-PO-021 v1.6 §6b (requirement/CMS_PO_021_GLOBAL_AI_TUTOR_CMS_
-- CONFIGURATION_PO_DECISION.md) -- Stage 1: AI Tutor configuration
-- persistence, ADMINISTRATIVE RECORDS ONLY.
--
-- Per §6b.2: no `effective_at` column, no activation, no scheduling, no
-- current/active-configuration semantics, no runtime configuration
-- resolution. Every row is an inert, equally-weighted administrative
-- record. No other table, migration, or application code path reads
-- this table -- it exists purely as a storage and audit surface.
--
-- Per §6b.3: `daily_accepted_request_limit`, `monthly_budget_paise`, and
-- `max_output_tokens` are CHECK-constrained to the exact currently
-- approved reference values (50, 50,000, 300) -- not merely validated
-- in application code. This is intentional, additional, database-level
-- enforcement: it makes it impossible for any INSERT, however it is
-- issued, to persist an unapproved figure. A future, separately
-- approved change to any of these values requires its own migration to
-- alter these constraints -- that is deliberate, not an oversight.
-- `gemini_model`, `fx_rate`, `fx_rate_updated_at`, and
-- `per_request_reservation_paise` are nullable and CHECK-constrained to
-- remain NULL, for the same reason: no model, rate, or reservation
-- figure is approved anywhere in this repository's governance records
-- (§6b.3), so the schema itself refuses any non-NULL value until a
-- future migration relaxes it under its own separate authorization.
--
-- Per §6b.1 item 4/6: `created_by` is a foreign key onto `users(id)`,
-- ON DELETE RESTRICT (mirroring `content_items.replaces_content_item_id`'s
-- RESTRICT precedent, migration 0066) -- a user who has created a
-- configuration version cannot be deleted out from under that
-- permanent record. `created_by` and `created_at` are populated only
-- by server-side application code (never a request-body value); this
-- migration itself does not, and cannot, enforce that -- it is an
-- application-layer guarantee, documented here for traceability, not a
-- database-level one (there is no way to distinguish "the server
-- resolved this value" from "a client supplied it" once a value
-- reaches an INSERT statement).
--
-- Per §6b.4 -- append-only enforcement (UPDATE, DELETE, TRUNCATE):
-- row-level triggers modeled directly on
-- packages/db/prisma/migrations/0030_research_signal_authorization_evidence/
-- migration.sql (lines 46-70)'s existing `BEFORE UPDATE ... RAISE
-- EXCEPTION ... USING ERRCODE = '23514'` pattern, extended here with no
-- column list (every column frozen, not just specific ones) and a
-- matching `BEFORE DELETE` trigger, plus a statement-level `BEFORE
-- TRUNCATE` trigger (TRUNCATE is not caught by row-level UPDATE/DELETE
-- triggers in PostgreSQL; it requires its own trigger type).
--
-- DISCLOSED LIMITATION, PER §6b.4 -- NOT RESOLVED BY THIS MIGRATION:
-- this repository has a single `DATABASE_URL` used both to run
-- `prisma migrate deploy` and by the application's own runtime client
-- (confirmed: packages/db/package.json, packages/config/src/env.ts) --
-- there is no migration-owner/runtime-role separation anywhere in this
-- repository's actual configuration. The single role that would own
-- this table can `ALTER TABLE ... DISABLE TRIGGER` before performing an
-- otherwise-blocked operation. These triggers protect the application's
-- own ordinary code path and guard against accidental misuse; they do
-- NOT protect against a privileged actor with direct database access
-- and ALTER rights who deliberately disables them first. Genuine
-- protection against that stronger threat requires a distinct,
-- lower-privileged runtime database role -- a database-infrastructure
-- change this repository does not have today, and one explicitly
-- outside this Stage 1 migration's scope.
-- -----------------------------------------------------------------------

CREATE TABLE "ai_tutor_config_versions" (
    "id"                              TEXT            NOT NULL,
    "daily_accepted_request_limit"    INTEGER         NOT NULL,
    "monthly_budget_paise"            INTEGER         NOT NULL,
    "max_output_tokens"               INTEGER         NOT NULL,
    "gemini_model"                    TEXT,
    "fx_rate"                         DOUBLE PRECISION,
    "fx_rate_updated_at"              TIMESTAMP(3),
    "per_request_reservation_paise"   INTEGER,
    "created_by"                      TEXT            NOT NULL,
    "created_at"                      TIMESTAMP(3)    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_tutor_config_versions_pkey" PRIMARY KEY ("id")
);

-- §6b.3: exact-value enforcement, database level.
ALTER TABLE "ai_tutor_config_versions"
    ADD CONSTRAINT "ai_tutor_config_versions_daily_limit_check"
        CHECK ("daily_accepted_request_limit" = 50);

ALTER TABLE "ai_tutor_config_versions"
    ADD CONSTRAINT "ai_tutor_config_versions_monthly_budget_check"
        CHECK ("monthly_budget_paise" = 50000);

ALTER TABLE "ai_tutor_config_versions"
    ADD CONSTRAINT "ai_tutor_config_versions_max_output_tokens_check"
        CHECK ("max_output_tokens" = 300);

-- §6b.3: the three explicitly permitted-unresolved fields must remain
-- NULL at the database level, not merely by application convention.
ALTER TABLE "ai_tutor_config_versions"
    ADD CONSTRAINT "ai_tutor_config_versions_gemini_model_null_check"
        CHECK ("gemini_model" IS NULL);

ALTER TABLE "ai_tutor_config_versions"
    ADD CONSTRAINT "ai_tutor_config_versions_fx_rate_null_check"
        CHECK ("fx_rate" IS NULL);

ALTER TABLE "ai_tutor_config_versions"
    ADD CONSTRAINT "ai_tutor_config_versions_fx_rate_updated_at_null_check"
        CHECK ("fx_rate_updated_at" IS NULL);

ALTER TABLE "ai_tutor_config_versions"
    ADD CONSTRAINT "ai_tutor_config_versions_per_request_reservation_null_check"
        CHECK ("per_request_reservation_paise" IS NULL);

-- created_by -> users(id), RESTRICT: a user who created a configuration
-- version record cannot be deleted while that permanent record exists.
ALTER TABLE "ai_tutor_config_versions"
    ADD CONSTRAINT "ai_tutor_config_versions_created_by_fkey"
        FOREIGN KEY ("created_by") REFERENCES "users"("id")
        ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "ai_tutor_config_versions_created_at_id_idx"
    ON "ai_tutor_config_versions"("created_at" DESC, "id" DESC);

-- §6b.4: append-only enforcement. One shared function; the function
-- body never references NEW/OLD, so it is valid for both the row-level
-- (UPDATE/DELETE) and statement-level (TRUNCATE) trigger forms below.
CREATE OR REPLACE FUNCTION enforce_ai_tutor_config_versions_append_only()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION
    'ai_tutor_config_versions_append_only: configuration version records are immutable and cannot be updated, deleted, or truncated.'
    USING ERRCODE = '23514';
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS ai_tutor_config_versions_no_update ON ai_tutor_config_versions;
CREATE TRIGGER ai_tutor_config_versions_no_update
  BEFORE UPDATE ON ai_tutor_config_versions
  FOR EACH ROW EXECUTE FUNCTION enforce_ai_tutor_config_versions_append_only();

DROP TRIGGER IF EXISTS ai_tutor_config_versions_no_delete ON ai_tutor_config_versions;
CREATE TRIGGER ai_tutor_config_versions_no_delete
  BEFORE DELETE ON ai_tutor_config_versions
  FOR EACH ROW EXECUTE FUNCTION enforce_ai_tutor_config_versions_append_only();

DROP TRIGGER IF EXISTS ai_tutor_config_versions_no_truncate ON ai_tutor_config_versions;
CREATE TRIGGER ai_tutor_config_versions_no_truncate
  BEFORE TRUNCATE ON ai_tutor_config_versions
  FOR EACH STATEMENT EXECUTE FUNCTION enforce_ai_tutor_config_versions_append_only();

-- 0072_tutoring_accounting
-- =======================================================================
-- Stage 3, Task 4, Phase 1 (CMS-PO-018-STAGE3-AUTH-001). Persistent
-- usage accounting, idempotency protection, and monthly budget
-- reservation for the AI Tutoring workstream, per the approved schema in
-- `requirement/CMS_PO_018_STAGE3_GATE_A_STORAGE_DECISION.md` (Decisions
-- A/B/C/D, approved 2026-11-22).
--
-- Three tables, each a separate accounting concern (never merged):
--
--   tutoring_requests     — permanent audit + idempotency + financial
--                           record, one row per ACCEPTED request. Answer
--                           content (answer_text/citations) is the ONLY
--                           part of this row ever narrowed (30-day
--                           retention, CMS_PO_018_STAGE3_IDEMPOTENCY_
--                           REPLAY_AND_RETENTION_PO_DECISION.md) — every
--                           other column is permanent, by that same
--                           approved decision.
--   daily_question_counts — the 20/user/day enforcement counter
--                           (CMS-PO-017-DEC-003), one row per (user,
--                           Asia/Kolkata calendar day).
--   monthly_budget_ledger — the ₹500 aggregate hard ceiling
--                           (CMS-PO-017-DEC-004), one row per calendar
--                           month, acceptance-month accounting (Stage 3
--                           Architecture Decision 2).
--
-- idempotency_key_digest, NOT the raw client-supplied key, per Gate A
-- Decision B: HMAC-SHA256(secret, rawKey), computed in
-- @acos/core-tutoring's idempotencyDigest.ts. The raw key is never
-- written to this or any table. key_version records which keyed secret
-- produced the digest, so a secret rotation does not silently break
-- existing rows' recognizability (see idempotencyDigest.ts for the
-- lookup-side rotation-overlap handling).
--
-- user_id uses ON DELETE RESTRICT, not this repository's otherwise-
-- universal ON DELETE CASCADE for user-owned rows (Gate A Decision C) —
-- this table is a PERMANENT financial/audit record
-- (CMS_PO_018_STAGE3_ARCHITECTURE_DECISIONS_PO_DECISION.md Decision 3
-- requirement 5), so a user-row deletion must fail loudly rather than
-- silently destroy it, exactly as 0014_searches already does for
-- service_profile_id.
--
-- Additive only, numbered after 0071. Nothing existing is altered.
-- =======================================================================

CREATE TABLE "tutoring_requests" (
    "id"                      TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "idempotency_key_digest"  TEXT NOT NULL,
    "key_version"             SMALLINT NOT NULL,
    "user_id"                 TEXT NOT NULL,
    "product_id"              TEXT NOT NULL,
    "topic_id"                TEXT NOT NULL,
    "accepted_at"             TIMESTAMP(3) NOT NULL,
    "accepted_date_ist"       DATE NOT NULL,
    "accepted_month_ist"      TEXT NOT NULL,
    "status"                  TEXT NOT NULL DEFAULT 'ACCEPTED',
    "payload_fingerprint"     TEXT NOT NULL,
    "disposition"             TEXT,
    "answer_text"             TEXT,
    "citations"                JSONB,
    "refusal_reason"          TEXT,
    "estimated_cost_paise"    INTEGER NOT NULL,
    "actual_cost_paise"       INTEGER,
    "reconciled_at"           TIMESTAMP(3),
    "content_redacted_at"     TIMESTAMP(3),
    "created_at"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutoring_requests_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "tutoring_requests_status_valid"
        CHECK ("status" IN ('ACCEPTED', 'PROCESSING', 'COMPLETED', 'REFUSED', 'FAILED')),
    CONSTRAINT "tutoring_requests_estimated_cost_nonneg"
        CHECK ("estimated_cost_paise" >= 0),
    CONSTRAINT "tutoring_requests_actual_cost_nonneg"
        CHECK ("actual_cost_paise" IS NULL OR "actual_cost_paise" >= 0),
    CONSTRAINT "tutoring_requests_key_version_positive"
        CHECK ("key_version" >= 1)
);

CREATE UNIQUE INDEX "tutoring_requests_user_key_digest_key"
    ON "tutoring_requests"("user_id", "idempotency_key_digest");

CREATE INDEX "tutoring_requests_user_date_idx"
    ON "tutoring_requests"("user_id", "accepted_date_ist");

ALTER TABLE "tutoring_requests" ADD CONSTRAINT "tutoring_requests_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE TABLE "daily_question_counts" (
    "user_id"        TEXT NOT NULL,
    "date_ist"       DATE NOT NULL,
    "accepted_count" INTEGER NOT NULL DEFAULT 0,
    "updated_at"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "daily_question_counts_pkey" PRIMARY KEY ("user_id", "date_ist"),
    CONSTRAINT "daily_question_counts_nonneg" CHECK ("accepted_count" >= 0)
);

ALTER TABLE "daily_question_counts" ADD CONSTRAINT "daily_question_counts_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE TABLE "monthly_budget_ledger" (
    "month_ist"        TEXT NOT NULL,
    "reserved_paise"   INTEGER NOT NULL DEFAULT 0,
    "reconciled_paise" INTEGER NOT NULL DEFAULT 0,
    "ceiling_paise"    INTEGER NOT NULL,
    "status"           TEXT NOT NULL DEFAULT 'OPEN',
    "updated_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "monthly_budget_ledger_pkey" PRIMARY KEY ("month_ist"),
    CONSTRAINT "monthly_budget_ledger_status_valid"
        CHECK ("status" IN ('OPEN', 'SUSPENDED', 'CLOSED')),
    CONSTRAINT "monthly_budget_ledger_nonneg"
        CHECK ("reserved_paise" >= 0 AND "reconciled_paise" >= 0),
    CONSTRAINT "monthly_budget_ledger_within_ceiling"
        CHECK ("reserved_paise" <= "ceiling_paise")
);

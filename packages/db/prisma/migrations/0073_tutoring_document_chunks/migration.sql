-- 0073_tutoring_document_chunks
-- =======================================================================
-- Stage 3, Task 6B. Versioned, derived text chunks for the AI Tutoring
-- text-ingestion workstream, per the approved design in the Task 6B
-- preflight proposal (background-task report, 2026-11-23) and the
-- governing Stage 3 Architecture Decision 1 (CMS/R2 remain authoritative
-- for original document identity/lifecycle; tutoring owns only derived,
-- versioned chunks — this table is exactly that derived data, never an
-- independent source of truth).
--
-- One table: document_chunks. A chunk is identified by
-- (content_item_id, source_version, chunk_index) — source_version is
-- the exact `content_items.updated_at` value this chunk was generated
-- from (the same version signal every other asset type already uses in
-- this codebase; see migration 0072's own header comment and
-- CMS_PO_018_STAGE3_TEXT_ASSET_OPTION_D_DECISION.md). No "is this
-- version current" flag exists here by design — a reader determines
-- the current chunk set for a document by querying the MAX
-- source_version per content_item_id (future retrieval work, not built
-- in this migration); an older version's rows simply become
-- unreachable once a newer version's rows exist, without needing an
-- explicit invalidation step.
--
-- content_item_id uses ON DELETE RESTRICT, not this repository's
-- otherwise-universal ON DELETE CASCADE for a child-of-content_items
-- row, mirroring 0072's own tutoring_requests/daily_question_counts
-- precedent: content_items rows are never hard-deleted anywhere in this
-- codebase (archival is the only removal mechanism), so this is a
-- defensive, not actively-exercised, integrity guarantee — consistent
-- with 0014_searches' service_profile_id FK precedent for "a referenced
-- row that must not silently vanish."
--
-- normalizer_version/chunker_version record which version of
-- textNormalization.ts/textChunking.ts produced this row, so a future
-- re-normalization or re-chunking logic change can be distinguished
-- from a genuine source-content change when deciding what needs
-- re-ingestion — not used by this migration itself, declared for that
-- future purpose.
--
-- Additive only, numbered after 0072. Nothing existing is altered.
-- =======================================================================

CREATE TABLE "document_chunks" (
    "id"                  TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "content_item_id"     TEXT NOT NULL,
    "source_version"      TIMESTAMP(3) NOT NULL,
    "chunk_index"         INTEGER NOT NULL,
    "text"                TEXT NOT NULL,
    "heading_path"        JSONB,
    "normalizer_version"  SMALLINT NOT NULL,
    "chunker_version"     SMALLINT NOT NULL,
    "created_at"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_chunks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "document_chunks_chunk_index_nonneg"
        CHECK ("chunk_index" >= 0),
    CONSTRAINT "document_chunks_normalizer_version_positive"
        CHECK ("normalizer_version" >= 1),
    CONSTRAINT "document_chunks_chunker_version_positive"
        CHECK ("chunker_version" >= 1)
);

CREATE UNIQUE INDEX "document_chunks_content_item_version_index_key"
    ON "document_chunks"("content_item_id", "source_version", "chunk_index");

CREATE INDEX "document_chunks_content_item_version_idx"
    ON "document_chunks"("content_item_id", "source_version");

ALTER TABLE "document_chunks" ADD CONSTRAINT "document_chunks_content_item_id_fkey"
    FOREIGN KEY ("content_item_id") REFERENCES "content_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

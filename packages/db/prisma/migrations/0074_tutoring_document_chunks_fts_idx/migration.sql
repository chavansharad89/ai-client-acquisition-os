-- 0074_tutoring_document_chunks_fts_idx
-- =======================================================================
-- Stage 3, Task 6C-B. PostgreSQL-native full-text search support for
-- `document_chunks` (migration 0073), per the Task 6C-A read-only
-- investigation's recommendation and the approved
-- CMS-PO-018-STAGE3-TASK6C-RETRIEVAL-001 decision (lexical retrieval via
-- `tsvector`/`tsquery`, not an extension, not embeddings/vector DB).
--
-- A functional GIN index on `to_tsvector('english', text)` lets
-- `to_tsvector('english', text) @@ websearch_to_tsquery('english', $n)`
-- use the index rather than a sequential scan recomputing the tsvector
-- per row. No new column is added -- the index is computed directly
-- from the existing `text` column. 'english' is the fixed language
-- configuration for this MVP (the ingested corpus is English-language
-- text); a multilingual requirement is a separate, future decision, not
-- introduced here.
--
-- Additive only, numbered after 0073. Nothing existing is altered.
-- =======================================================================

CREATE INDEX "document_chunks_text_fts_idx"
    ON "document_chunks" USING GIN (to_tsvector('english', "text"));

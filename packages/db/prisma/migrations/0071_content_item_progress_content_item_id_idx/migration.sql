-- 0071_content_item_progress_content_item_id_idx
-- =======================================================================
-- Learning Progress, Task 8 (PO-authorized post-review fix wave, F2).
--
-- Migration 0069's only index on content_item_progress is the unique
-- index on (user_id, content_item_id), which is keyed by user_id first
-- and so does not serve a lookup by content_item_id alone. Without this
-- index, every one of the following currently has to full-scan
-- content_item_progress:
--   - the RESTRICT foreign-key check that runs when a referenced
--     content_items row is deleted;
--   - migration 0070's content_items_node_type_stable_when_progress_exists
--     trigger's `EXISTS (SELECT 1 FROM content_item_progress WHERE
--     content_item_id = OLD."id")` check;
--   - the content_item_id foreign key's ON UPDATE CASCADE.
--
-- Additive only -- does not touch 0069 or 0070.
-- =======================================================================

CREATE INDEX "content_item_progress_content_item_id_idx"
    ON "content_item_progress"("content_item_id");

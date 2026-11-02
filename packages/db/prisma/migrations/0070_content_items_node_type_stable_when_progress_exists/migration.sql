-- 0070_content_items_node_type_stable_when_progress_exists
-- =======================================================================
-- Learning Progress, Task 2 of 7
-- (docs/superpowers/plans/2026-11-02-learning-progress.md).
--
-- This is deliberately narrower than unconditional node_type
-- immutability (Product Owner decision) -- it only fires when a
-- content_item_progress row already references the id; confirmed
-- compatible with publishReplacementTransaction
-- (packages/core-cms/src/contentReplacementTransaction.ts:150-159),
-- which never writes node_type, and with updateMetadata()
-- (contentItemRepository.ts), which is documented to never touch it
-- either.
--
-- This trigger needs no locking change of its own -- it runs inside
-- the same UPDATE statement that already holds the row lock Task 1's
-- FOR SHARE contends against; the serialization is provided entirely
-- by that one shared lock on content_items(id).
--
-- Additive only, numbered after 0069. Nothing existing is altered.
-- =======================================================================

CREATE OR REPLACE FUNCTION enforce_content_items_node_type_stable_when_progress_exists()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW."node_type" IS DISTINCT FROM OLD."node_type"
     AND EXISTS (SELECT 1 FROM content_item_progress WHERE content_item_id = OLD."id")
  THEN
    RAISE EXCEPTION
      'content_items: node_type cannot change for id % (% -> %) while content_item_progress rows reference it',
      OLD."id", OLD."node_type", NEW."node_type";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER content_items_node_type_stable_when_progress_exists
    BEFORE UPDATE OF "node_type" ON "content_items"
    FOR EACH ROW
    EXECUTE FUNCTION enforce_content_items_node_type_stable_when_progress_exists();

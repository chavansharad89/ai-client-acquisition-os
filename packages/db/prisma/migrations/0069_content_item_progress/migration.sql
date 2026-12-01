-- 0069_content_item_progress
-- =======================================================================
-- Learning Progress, Task 1 of 7
-- (docs/superpowers/plans/2026-11-02-learning-progress.md).
--
-- Adds `content_item_progress`: one row per (user, ASSET-leaf topic),
-- recording whether a signed-in customer has viewed or completed a CMS
-- roadmap topic, with no trust placed in anything the client sends
-- beyond which topic was touched (user_id is always resolved server-side
-- via requireUser(), never accepted from the caller).
--
-- Topic-level (ASSET-leaf) tracking only, by Product Owner decision --
-- there is no lesson/exercise-level model. The trigger below enforces
-- this at the database layer: content_item_id must reference a
-- content_items row with node_type = 'ASSET', never a CONTAINER
-- (chapter/topic-folder) node. See the locking-strategy comment
-- immediately above the trigger function for how the concurrent
-- ASSET<->CONTAINER race with Task 2's node_type-change trigger is
-- resolved by real row-level locking, not application code.
--
-- `status` is an explicit TEXT enum ('IN_PROGRESS' | 'COMPLETED'), not a
-- boolean `completed` flag, because the Product Owner decided there is
-- no un-completion path -- status only ever moves IN_PROGRESS ->
-- COMPLETED, never back -- and an explicit enum documents that one-way
-- transition (and leaves room for a future state) better than a boolean
-- that implies trivial reversibility. The
-- content_item_progress_completed_consistency CHECK ties status and
-- completed_at together so the two columns can never disagree about
-- whether a topic is complete.
--
-- No completion percentage is stored here. A roadmap-level completion
-- percentage is a derived aggregate over however many ASSET topics a
-- container currently has, computed by summing/counting rows in this
-- table at read time (Task 3's repository) -- storing a percentage
-- here would duplicate state that the hierarchy in `content_items`
-- (0062) already determines, and would require this table to be kept
-- in sync on every content_items hierarchy edit it has no reason to
-- know about.
--
-- Additive only, numbered after 0068. Nothing existing is altered.
-- =======================================================================

CREATE TABLE "content_item_progress" (
    "id"               TEXT NOT NULL DEFAULT gen_random_uuid()::text,
    "user_id"          TEXT NOT NULL,
    "content_item_id"  TEXT NOT NULL,
    "status"           TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "first_viewed_at"  TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_viewed_at"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at"     TIMESTAMP(3),
    "created_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_item_progress_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "content_item_progress_status_valid"
        CHECK ("status" IN ('IN_PROGRESS', 'COMPLETED')),
    CONSTRAINT "content_item_progress_completed_consistency" CHECK (
        ("status" = 'COMPLETED' AND "completed_at" IS NOT NULL)
        OR
        ("status" = 'IN_PROGRESS' AND "completed_at" IS NULL)
    ),
    CONSTRAINT "content_item_progress_last_viewed_after_first"
        CHECK ("last_viewed_at" >= "first_viewed_at")
);

CREATE UNIQUE INDEX "content_item_progress_user_content_item_key"
    ON "content_item_progress"("user_id", "content_item_id");

CREATE INDEX "content_item_progress_user_last_viewed_idx"
    ON "content_item_progress"("user_id", "last_viewed_at" DESC);

ALTER TABLE "content_item_progress" ADD CONSTRAINT "content_item_progress_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "content_item_progress" ADD CONSTRAINT "content_item_progress_content_item_id_fkey"
    FOREIGN KEY ("content_item_id") REFERENCES "content_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Locking strategy (resolves the concurrent ASSET<->CONTAINER race with
-- Task 2's trigger): FOR SHARE takes a row lock on the referenced
-- content_items row that conflicts with the row lock any UPDATE on that
-- same row already takes (Postgres's implicit NO KEY UPDATE lock),
-- including Task 2's `UPDATE ... SET node_type`. Multiple concurrent
-- FOR SHARE readers never block each other, so many users viewing the
-- same topic concurrently is unaffected. Whichever of this INSERT or a
-- concurrent node_type UPDATE reaches the row first forces the other to
-- wait; Postgres re-reads the row's current committed state once the
-- wait ends (standard READ COMMITTED re-check), so the waiter always
-- validates against reality, never a stale snapshot. There is no
-- deadlock risk: the two triggers contend over exactly one shared row
-- (content_items(id)), never a cycle of two rows each waiting on the
-- other.
CREATE OR REPLACE FUNCTION enforce_content_item_progress_targets_asset()
RETURNS TRIGGER AS $$
DECLARE
    target_node_type TEXT;
BEGIN
    SELECT "node_type" INTO target_node_type FROM "content_items" WHERE "id" = NEW."content_item_id" FOR SHARE;
    IF target_node_type IS NULL THEN
        RAISE EXCEPTION 'content_item_progress: content_item_id % does not exist', NEW."content_item_id";
    END IF;
    IF target_node_type != 'ASSET' THEN
        RAISE EXCEPTION 'content_item_progress: content_item_id % must reference an ASSET, not a %',
            NEW."content_item_id", target_node_type;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER content_item_progress_targets_asset
    BEFORE INSERT OR UPDATE OF "content_item_id" ON "content_item_progress"
    FOR EACH ROW
    EXECUTE FUNCTION enforce_content_item_progress_targets_asset();

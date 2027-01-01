-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2027-01-01, fix/0101-debug-d8-database, full debug round D8).
--
-- THE OWNER'S JOB LOOKUP READS AN INDEX, NOT EVERY EVENT (full debug round
-- D8, 2027-01-01; finding D8-05).
--
-- WHAT WAS WRONG. public.analytics_lookup(text) (20261227100000), the owner
-- dashboard's "find a person or a job", ends with
--   WHERE e.target_id = q ORDER BY e.at DESC LIMIT 200
-- over public.analytics_events. That table has indexes on at, (name, at),
-- user, visitor, session and search (20261227100000, 20261228100000), none on
-- target_id, so every lookup (an email or a uuid included, since the job arm
-- always runs) is a full scan plus a sort of every event ever recorded. The
-- owner's 2026-11-21 direction keeps that table growing, and the function has
-- no statement_timeout of its own.
--
-- WHAT THIS CHANGES. One partial btree on (target_id, at DESC) where
-- target_id is set, which answers the predicate and its order with an index
-- scan that stops at 200 rows. Plain CREATE INDEX (the runner wraps a file in
-- a transaction, so CONCURRENTLY raises 25001): it holds a SHARE lock on
-- analytics_events while it builds, which makes the ingest's inserts wait for
-- that time; the table is days old, so the build is short. No function
-- changes, nothing is held, and nothing depends on this file being applied.
-- Safe to re-run. Touches nothing window-90 W3 touches. Verify:
-- src/test/debug-d8-0101/the-owners-job-lookup-reads-an-index-not-every-event.test.ts

-- Review (D8 R5): a build that has to wait for a lock would make the ingest's
-- inserts queue behind it; this fails fast instead, and the file can be re-run.
SET LOCAL lock_timeout = '5s';

CREATE INDEX IF NOT EXISTS analytics_events_target_at
  ON public.analytics_events (target_id, at DESC)
  WHERE target_id IS NOT NULL;

-- The end state, read back from the catalogue: an index on analytics_events
-- whose first key column is target_id.
DO $$
BEGIN
  IF to_regclass('public.analytics_events') IS NULL THEN
    RAISE NOTICE 'D8-05: analytics_events is absent here; no index to check';
    RETURN;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_index i
      JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
     WHERE i.indrelid = 'public.analytics_events'::regclass AND a.attname = 'target_id'
  ) THEN
    RAISE EXCEPTION 'analytics_events has no index led by target_id';
  END IF;
END $$;

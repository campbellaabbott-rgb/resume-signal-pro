-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-12-25, account round 9, U10).
--
-- A TRACKER ROW KEEPS ITS OWNER'S NOTES (account round 9, U10; owner
-- 2026-12-24: "Do 10 rounds of account upgrades and bug fixes").
--
-- WHAT WAS MISSING. A member tracking an application had nowhere to write
-- who the recruiter was, what was said on the call or what the next step
-- is. The account page now shows a private notes box on every tracker row,
-- saved as the member types; it needs one column to keep it.
--
-- WHAT THIS CHANGES. public.user_applications gains notes: nullable text, at
-- most 2,000 characters (the CHECK; the box stops at the same length). Nothing
-- else is written: no default, no backfill, no trigger, no function.
--
-- WHO CAN READ AND WRITE IT. The row's owner only, by what is already on the
-- table: RLS is on, and the four owner policies (20260704160023: read,
-- insert, update, delete where auth.uid() = user_id) are row rules, so they
-- cover a new column with nothing added. authenticated holds its table-level
-- SELECT, INSERT, UPDATE, DELETE (20260704160023), which a new column takes
-- on; the table has no column-level grants to follow. anon and PUBLIC hold
-- nothing on the table (20261207141000); the revoke is repeated below so this
-- file says so on its own. No other grant is given.
--
-- THE PAGE BEFORE THIS IS APPLIED. The account reads tracker rows with
-- select("*"): a row without a notes key means the column is not there yet,
-- and the page shows no notes box and writes nothing. It also hides the box on
-- a write the server answers "no such column".
--
-- UNDO: ALTER TABLE public.user_applications DROP COLUMN IF EXISTS notes;
SET lock_timeout = '5s';

ALTER TABLE public.user_applications ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE public.user_applications DROP CONSTRAINT IF EXISTS user_applications_notes_len;
ALTER TABLE public.user_applications
  ADD CONSTRAINT user_applications_notes_len CHECK (notes IS NULL OR char_length(notes) <= 2000);

REVOKE ALL ON TABLE public.user_applications FROM PUBLIC, anon;

-- ── self-check ───────────────────────────────────────────────────────────────
DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'user_applications'
                    AND column_name = 'notes' AND data_type = 'text' AND is_nullable = 'YES') THEN
    RAISE EXCEPTION 'self-check: user_applications.notes is not a nullable text column';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conname = 'user_applications_notes_len'
                    AND conrelid = 'public.user_applications'::regclass AND contype = 'c') THEN
    RAISE EXCEPTION 'self-check: the 2,000-character bound on user_applications.notes is missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.user_applications'::regclass) THEN
    RAISE EXCEPTION 'self-check: row level security is off on user_applications';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policy
                  WHERE polrelid = 'public.user_applications'::regclass AND polcmd IN ('r', '*')) THEN
    RAISE EXCEPTION 'self-check: user_applications has no read policy, so its owner cannot read the notes';
  END IF;
  IF has_column_privilege('anon', 'public.user_applications', 'notes', 'SELECT')
     OR has_column_privilege('anon', 'public.user_applications', 'notes', 'UPDATE')
     OR has_column_privilege('anon', 'public.user_applications', 'notes', 'INSERT') THEN
    RAISE EXCEPTION 'self-check: anon holds a privilege on user_applications.notes';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.user_applications', 'notes', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.user_applications', 'notes', 'UPDATE') THEN
    RAISE EXCEPTION 'self-check: a signed-in member cannot read or write the notes on their own rows';
  END IF;
END
$check$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-12-30, feat/1230-accounts-r3, accounts and tools round 3).
--
-- A TRACKER ROW CAN CARRY A REMINDER (accounts-tools round 3, feature F1, in
-- the account first; owner 2026-12-29: "add new features").
--
-- WHAT WAS MISSING. The follow-up queue works out when an application has
-- gone quiet; nothing let a member say "remind me about this one on Friday"
-- (the recruiter decides next week, the posting closes on the 15th). The
-- account page now sets a day on a row in one tap and lists what is due on
-- Today; it needs one column to keep the day.
--
-- WHAT THIS CHANGES. public.user_applications gains remind_on: a nullable
-- date, the member's own calendar day (as applied_at is). Nothing else is
-- written: no default, no backfill, no trigger, no function, no cron. NO MAIL
-- reads it: a reminder email waits for the owner's wording (register, round 3
-- owner question 1).
--
-- WHO CAN READ AND WRITE IT. The row's owner only, by what is already on the
-- table: RLS is on and the owner policies (20260704160023: read, insert,
-- update, delete where auth.uid() = user_id) are row rules, so they cover a
-- new column with nothing added. authenticated holds its table-level SELECT,
-- INSERT, UPDATE, DELETE, which a new column takes on; the table has no
-- column-level grants to follow. anon and PUBLIC hold nothing on the table
-- (20261207141000); the revoke is repeated so this file says so on its own.
-- "Download all my data" reads the tracker with select("*"), so the day is
-- in the file; deleting the account deletes the row with it.
--
-- AN INDEX. Today reads the account's rows with a reminder, soonest first:
-- a partial index on (user_id, remind_on) where a reminder is set, so the
-- read touches only those rows.
--
-- THE PAGE BEFORE THIS IS APPLIED. The account reads tracker rows with
-- select("*"): a row without a remind_on key means the column is not there
-- yet, and the page shows no reminder control and writes nothing; the
-- reminders read answers "no such column", which the page takes as "not
-- available" and shows no card.
--
-- UNDO: DROP INDEX IF EXISTS public.user_applications_remind_on;
--       ALTER TABLE public.user_applications DROP COLUMN IF EXISTS remind_on;
SET lock_timeout = '5s';

ALTER TABLE public.user_applications ADD COLUMN IF NOT EXISTS remind_on date;

CREATE INDEX IF NOT EXISTS user_applications_remind_on
  ON public.user_applications (user_id, remind_on) WHERE remind_on IS NOT NULL;

REVOKE ALL ON TABLE public.user_applications FROM PUBLIC, anon;

-- ── self-check ───────────────────────────────────────────────────────────────
DO $check$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                  WHERE table_schema = 'public' AND table_name = 'user_applications'
                    AND column_name = 'remind_on' AND data_type = 'date' AND is_nullable = 'YES') THEN
    RAISE EXCEPTION 'self-check: user_applications.remind_on is not a nullable date column';
  END IF;
  IF to_regclass('public.user_applications_remind_on') IS NULL THEN
    RAISE EXCEPTION 'self-check: the reminder index is missing';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.user_applications'::regclass) THEN
    RAISE EXCEPTION 'self-check: row level security is off on user_applications';
  END IF;
  IF has_column_privilege('anon', 'public.user_applications', 'remind_on', 'SELECT')
     OR has_column_privilege('anon', 'public.user_applications', 'remind_on', 'UPDATE')
     OR has_column_privilege('anon', 'public.user_applications', 'remind_on', 'INSERT') THEN
    RAISE EXCEPTION 'self-check: anon holds a privilege on user_applications.remind_on';
  END IF;
  IF NOT has_column_privilege('authenticated', 'public.user_applications', 'remind_on', 'SELECT')
     OR NOT has_column_privilege('authenticated', 'public.user_applications', 'remind_on', 'UPDATE') THEN
    RAISE EXCEPTION 'self-check: a signed-in member cannot read or write the reminder on their own rows';
  END IF;
END
$check$;

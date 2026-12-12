-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing and adds one nullable column (reviewed 2026-12-08 in board .105).
--
-- A RE-POSTED ROLE KEEPS THE DATE IT WAS FIRST POSTED.
--
-- Board .105 (jobs audit 2026-12-08, finding 4). Paylocity and UKG re-post a
-- role under the same id with a new feed date (Paylocity PublishedDate, UKG
-- PostedDate), and the board stores that newer date as posted_at. The
-- employer's own posting page still states the first one (Paylocity's
-- JobPosting datePosted, UKG's OpportunityDetail PostedDate): 8 of 25 sampled
-- Paylocity rows and 3 of 20 UKG rows were first posted over 30 days before
-- their feed date, up to 662 days. job-board .105 reads that first date when
-- it fills the posting's description and stores it here, so the pane and the
-- posting page can say "first posted ..., re-posted ...".
--
-- ONE COLUMN on job_board_postings, catalog-only:
--   first_posted_at  timestamptz  the posting page's first date, written only
--                                 when it is more than a day before posted_at;
--                                 NULL everywhere else
-- posted_at and effective_posted are untouched, so the 30-day window serves
-- exactly the rows it serves today (the owner has not decided the fence for
-- re-posts). No default, no index and no CHECK: the ALTER neither rewrites nor
-- scans the table. The lock is waited on for at most five seconds.
--
-- ACCESS. anon and authenticated hold no SELECT on job_board_postings since
-- 20260827130000; every read goes through job-board or a SECURITY DEFINER
-- function. The column grants nothing new.
--
-- ORDER: before or after fn:job-board .105. A .105 that runs first writes the
-- date in its own update, whose error on a missing column is logged and
-- ignored, and reads it only where the row is selected whole. Re-runnable.

SET lock_timeout = '5s';

ALTER TABLE public.job_board_postings ADD COLUMN IF NOT EXISTS first_posted_at timestamptz;

RESET lock_timeout;

COMMENT ON COLUMN public.job_board_postings.first_posted_at IS
  'Paylocity/UKG re-posts: the date the employer''s posting page says the role was first posted, when over a day before posted_at; never used by the 30-day window (20261208120000).';

DO $$
DECLARE
  r text;
BEGIN
  IF (SELECT data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'job_board_postings' AND column_name = 'first_posted_at')
     IS DISTINCT FROM 'timestamp with time zone' THEN
    RAISE EXCEPTION '20261208120000: job_board_postings.first_posted_at is missing or not timestamptz';
  END IF;
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF has_column_privilege(r, 'public.job_board_postings', 'first_posted_at', 'SELECT') THEN
      RAISE EXCEPTION '20261208120000: % can read job_board_postings.first_posted_at', r;
    END IF;
  END LOOP;
END $$;

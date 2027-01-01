-- lovable-cron-fallback-reviewed: no cron; this file creates or changes no cron schedule (reviewed 2026-12-19).
--
-- OLDER ROLES STILL OPEN (job-board 2026-09-09.112; owner 2026-12-19: "Ok add
-- everything else except those [Workday/Oracle]", the older-roles lever of
-- OD-LONG-OPEN, approved 2026-11-18 and widened 2026-11-19).
--
-- A role the employer dated 31 to 90 days ago that its own board still lists
-- is kept HERE, in its own table, never in job_board_postings. Every count,
-- lifecycle, closure-log, fill-curve, S(30), ghost-index, sitemap and search
-- reader reads job_board_postings or a ledger written from it, so none of them
-- can see these rows; this file adds no function that reads them.
--
--   * written and read only by the job-board function (service role): RLS on,
--     every grant revoked from PUBLIC, anon and authenticated;
--   * only the five vendors whose terms the legal ledger reads CLEAR (the
--     CHECK; Workday, Oracle and every other vendor cannot be written);
--   * dated by the employer: posted_at NOT NULL;
--   * a row is deleted when the board's next whole read does not list it and
--     once its date passes 90 days (job-board/long-open.ts syncLongOpen).
--
-- About 114,700 rows at the last lap's count (Greenhouse 52,501, Workable
-- 24,769, Ashby 19,424, Teamtailor 12,176, Personio 5,795, before the
-- posting-kind gate), at most 1,500 characters of description each: about
-- 0.3-0.5 GB with its indexes.
--
-- OFF SWITCH: LONG_OPEN_SWITCH = false in job-board/long-open.ts (or the
-- function env LONG_OPEN=off), then:  TRUNCATE public.job_board_long_open;
-- Dropping the table is not needed to turn it off.
SET lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.job_board_long_open (
  id text PRIMARY KEY,
  source text NOT NULL CHECK (source IN ('greenhouse', 'workable', 'ashby', 'teamtailor', 'personio')),
  company_token text NOT NULL,
  company text,
  title text NOT NULL,
  location text,
  country text,
  remote boolean NOT NULL DEFAULT false,
  work_mode text,
  employment_type text,
  department text,
  posted_at timestamptz NOT NULL,
  apply_url text,
  salary text,
  agency boolean NOT NULL DEFAULT false,
  description text CHECK (description IS NULL OR length(description) <= 1500),
  first_listed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS job_board_long_open_board ON public.job_board_long_open (company_token, posted_at DESC);

ALTER TABLE public.job_board_long_open ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.job_board_long_open FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.job_board_long_open TO service_role;

COMMENT ON TABLE public.job_board_long_open IS
  'Older roles still open: dated 31-90 days ago by the employer, still listed on its own Greenhouse, Workable, Ashby, Teamtailor or Personio board. Never read by search, counts, the closure log or any ledger. Off: LONG_OPEN=off, then TRUNCATE.';

-- Self-check: the table, its CHECK and RLS exist, and neither client role can touch it.
DO $$
BEGIN
  IF to_regclass('public.job_board_long_open') IS NULL THEN
    RAISE EXCEPTION 'job_board_long_open was not created';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.job_board_long_open'::regclass) THEN
    RAISE EXCEPTION 'job_board_long_open has RLS off';
  END IF;
  IF has_table_privilege('anon', 'public.job_board_long_open', 'SELECT,INSERT,UPDATE,DELETE')
     OR has_table_privilege('authenticated', 'public.job_board_long_open', 'SELECT,INSERT,UPDATE,DELETE') THEN
    RAISE EXCEPTION 'job_board_long_open is open to anon or authenticated';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'public.job_board_long_open'::regclass AND contype = 'c'
                  AND pg_get_constraintdef(oid) LIKE '%greenhouse%') THEN
    RAISE EXCEPTION 'job_board_long_open lacks its vendor CHECK';
  END IF;
END
$$;

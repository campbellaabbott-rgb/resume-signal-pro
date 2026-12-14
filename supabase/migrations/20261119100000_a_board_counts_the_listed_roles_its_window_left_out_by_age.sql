-- lovable-cron-fallback-reviewed: no cron; adds nullable columns only (reviewed 2026-11-19).
--
-- A BOARD COUNTS THE LISTED ROLES ITS WINDOW LEFT OUT, BY AGE.
--
-- Board .104, AGED-INST. Every visit drops the roles a feed still lists but
-- dates before our 30-day window, and nothing recorded how many. job-board
-- .104 counts them on each visit's board-state row, in four age bands, so an
-- older-roles step is sized from the whole catalogue before anyone is asked
-- to approve it (a single number oversized every step: roles over 180 days
-- were 28% of the hidden older roles on the AI boards, 3,722 of 13,236).
--
-- FIVE COLUMNS on job_board_board_state, each int NULL, catalog-only:
--   aged_31_60, aged_61_90, aged_91_180, aged_over_180
--       listed roles dated that many days before the visit;
--   aged_undated
--       Workday, UKG and Paylocity only, whose list dates cannot size a role
--       ("30+ Days Ago" is unbounded; the other two re-stamp): the count past
--       the window, never used to size them. Their four bands stay NULL, and
--       every other vendor's undated column stays NULL.
-- NULL is "not counted on that visit" (a failed read, or a row a .103 build
-- wrote), never 0. No default, no index and no CHECK, so no ALTER rewrites or
-- scans a row.
--
-- The table stays the service role's alone (RLS on, no policy, 20260906215000).
-- Supabase's default privileges gave anon and authenticated every privilege on
-- it when it was created, so this file revokes them; no client reads the table
-- (grep of src/ and supabase/functions/: only job-board writes it, with the
-- service key, and only SECURITY DEFINER functions read it).
--
-- ORDER: before fn:job-board .104. A .104 that runs first still writes its
-- state rows: an upsert that names a missing band column is sent again
-- without them. Re-runnable: IF NOT EXISTS, and the checks only read the
-- catalog.

SET lock_timeout = '5s';

ALTER TABLE public.job_board_board_state ADD COLUMN IF NOT EXISTS aged_31_60 integer;
ALTER TABLE public.job_board_board_state ADD COLUMN IF NOT EXISTS aged_61_90 integer;
ALTER TABLE public.job_board_board_state ADD COLUMN IF NOT EXISTS aged_91_180 integer;
ALTER TABLE public.job_board_board_state ADD COLUMN IF NOT EXISTS aged_over_180 integer;
ALTER TABLE public.job_board_board_state ADD COLUMN IF NOT EXISTS aged_undated integer;

RESET lock_timeout;

REVOKE ALL ON public.job_board_board_state FROM anon, authenticated;
GRANT ALL ON public.job_board_board_state TO service_role;

COMMENT ON COLUMN public.job_board_board_state.aged_31_60 IS
  'Listed roles the feed dated 31-60 days before the visit (dropped by the 30-day window); NULL when the visit did not count (20261119100000).';
COMMENT ON COLUMN public.job_board_board_state.aged_61_90 IS
  'Listed roles dated 61-90 days before the visit; NULL when not counted (20261119100000).';
COMMENT ON COLUMN public.job_board_board_state.aged_91_180 IS
  'Listed roles dated 91-180 days before the visit; NULL when not counted (20261119100000).';
COMMENT ON COLUMN public.job_board_board_state.aged_over_180 IS
  'Listed roles dated more than 180 days before the visit; NULL when not counted (20261119100000).';
COMMENT ON COLUMN public.job_board_board_state.aged_undated IS
  'Workday, UKG and Paylocity only: listed roles past the window, whose list dates cannot size them; never used to size an older-roles step. NULL on every other vendor (20261119100000).';

-- Self-check: every column exists as integer, and neither anon nor authenticated
-- can read or write any of them.
DO $$
DECLARE
  c text;
  r text;
  p text;
BEGIN
  FOREACH c IN ARRAY ARRAY['aged_31_60', 'aged_61_90', 'aged_91_180', 'aged_over_180', 'aged_undated'] LOOP
    IF (SELECT data_type FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'job_board_board_state' AND column_name = c)
       IS DISTINCT FROM 'integer' THEN
      RAISE EXCEPTION '20261119100000: job_board_board_state.% is missing or not integer', c;
    END IF;
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      FOREACH p IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'REFERENCES'] LOOP
        IF has_column_privilege(r, 'public.job_board_board_state', c, p) THEN
          RAISE EXCEPTION '20261119100000: % holds % on job_board_board_state.%', r, p, c;
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;
END $$;

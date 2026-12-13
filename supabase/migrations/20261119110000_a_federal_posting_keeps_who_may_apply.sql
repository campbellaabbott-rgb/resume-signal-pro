-- lovable-cron-fallback-reviewed: no cron; adds nullable columns only (reviewed 2026-11-19).
--
-- A FEDERAL POSTING KEEPS WHO MAY APPLY.
--
-- Board .104. Not every USAJOBS announcement is open to the public: some take
-- only current federal staff ("Temp Promo"), some only Guard members, and an
-- announcement often comes as two consecutive-id twins, one public and one
-- internal. The reader downloaded the agency's own answer (UserArea.Details.
-- WhoMayApply and HiringPath) on every read and stored neither. job-board .104
-- stores both, so a federal row can say who may apply before the API or the
-- connector serves it (OD16), and a stored row learns them on its next read.
--
-- TWO COLUMNS on job_board_postings, catalog-only:
--   who_may_apply  text    WhoMayApply.Name as the agency words it
--                          ("United States Citizens"); NULL where unstated
--                          and on every other vendor's row
--   hiring_paths   text[]  HiringPath's codes ("public", "fed-internal-search",
--                          "vet", ...), lowercased; NULL where unstated
-- No default, no index and no CHECK, so neither ALTER rewrites or scans the
-- ~1M rows. The lock is waited on for at most five seconds.
--
-- ACCESS. anon's and authenticated's SELECT on job_board_postings were revoked
-- by 20260827130000 (the key wall); every read goes through the job-board
-- function or a SECURITY DEFINER search function. If either role holds table
-- SELECT again, this file revokes it: no client reads the table (grep of src/
-- on 2026-11-19 finds the name only in comments and generated types). The new
-- columns grant nothing a role did not already hold on the table.
--
-- ORDER: before fn:job-board .104. A .104 that runs first still stores its
-- rows: an insert that names a missing column is sent again without both, and
-- the stored-row read drops them on the column's error. Re-runnable.

SET lock_timeout = '5s';

ALTER TABLE public.job_board_postings ADD COLUMN IF NOT EXISTS who_may_apply text;
ALTER TABLE public.job_board_postings ADD COLUMN IF NOT EXISTS hiring_paths text[];

RESET lock_timeout;

DO $$
BEGIN
  IF has_table_privilege('anon', 'public.job_board_postings', 'SELECT') THEN
    REVOKE SELECT ON public.job_board_postings FROM anon;
  END IF;
  IF has_table_privilege('authenticated', 'public.job_board_postings', 'SELECT') THEN
    REVOKE SELECT ON public.job_board_postings FROM authenticated;
  END IF;
END $$;

COMMENT ON COLUMN public.job_board_postings.who_may_apply IS
  'USAJOBS: who the agency takes applications from (UserArea.Details.WhoMayApply.Name), as it words it; NULL where unstated and on other vendors (20261119110000).';
COMMENT ON COLUMN public.job_board_postings.hiring_paths IS
  'USAJOBS: the announcement''s hiring paths (UserArea.Details.HiringPath), lowercased codes such as public or fed-internal-search; NULL where unstated (20261119110000).';

-- Self-check: both columns exist with their types, and neither anon nor
-- authenticated can read either.
DO $$
DECLARE
  c text;
  r text;
BEGIN
  IF (SELECT data_type FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'job_board_postings' AND column_name = 'who_may_apply')
     IS DISTINCT FROM 'text' THEN
    RAISE EXCEPTION '20261119110000: job_board_postings.who_may_apply is missing or not text';
  END IF;
  IF (SELECT udt_name FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'job_board_postings' AND column_name = 'hiring_paths')
     IS DISTINCT FROM '_text' THEN
    RAISE EXCEPTION '20261119110000: job_board_postings.hiring_paths is missing or not text[]';
  END IF;
  FOREACH c IN ARRAY ARRAY['who_may_apply', 'hiring_paths'] LOOP
    FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF has_column_privilege(r, 'public.job_board_postings', c, 'SELECT') THEN
        RAISE EXCEPTION '20261119110000: % can read job_board_postings.%', r, c;
      END IF;
    END LOOP;
  END LOOP;
END $$;

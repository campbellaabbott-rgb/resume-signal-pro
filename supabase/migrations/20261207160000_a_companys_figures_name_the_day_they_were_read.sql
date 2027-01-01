-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-11-21 in the bug fix lane company-facts).
--
-- A COMPANY'S FIGURES NAME THE DAY THEY WERE READ (FACTS-05, the bug sweep of
-- 2026-11-18).
--
-- The SEC card on an employer page ends "Figures loaded <date>.". The card
-- prints the row's loaded_at when the reader returns one, and the reader,
-- get_company_financials (20261012101000), never returned one, so every card
-- printed the constant the table was first measured as loaded on, 23 July
-- 2026. 20261112190000 re-read U-Haul's, Affirm's, Oscar's, M&T Bank's and
-- five other filers' revenue from SEC's company facts on 2026-11-16 and
-- stamped those rows' updated_at when it applied, and their cards still said
-- the figures were loaded in July: a job seeker weighing an employer read
-- November's corrected figures under a date four months older.
--
-- 1. get_company_financials returns loaded_at inside its jsonb: the day, in
--    UTC, of the row's own updated_at, as 'YYYY-MM-DD'. It is the row's own
--    stamp, never the table's newest: a filer last loaded in July keeps its
--    July date, and only a row a later load rewrote carries the later day.
--    slug is the table's primary key, so the reader reads one row and the
--    stamp is that row's. Nothing new is stored; the column has existed
--    since 20260722234500.
-- 2. Every other line of the body is 20261012101000's, the reader's live
--    definition: the slug is the token's first segment and its employer
--    segment, the row was matched to a hiring system, and the token's own
--    postings come from that system. The signature and RETURNS jsonb do not
--    change, so CREATE OR REPLACE keeps the function's identity. It stays
--    SECURITY DEFINER with search_path fixed to public, as before: the table
--    has been closed to the client roles since 20261012130000, so the
--    company page (as anon) reads it only through this reader, and an
--    invoker reader would read nothing.
-- 3. It is an allowlisted public read (the census lists
--    public.get_company_financials(text) with PublicCompanyCard as its
--    caller), so its grants are restated exactly as 20261012101000 issued
--    them: REVOKE from PUBLIC, anon and authenticated, then EXECUTE to anon,
--    authenticated and service_role. No caller gains or loses it.
--
-- Before anything is replaced, block 0 reads the live body: a reader that no
-- longer carries 20261012101000's predicates has drifted from the chain, and
-- this file refuses rather than writing an older body over it. The closing
-- block reads the end state back: the body names loaded_at and keeps the
-- predicates, the function is still a definer with its search_path, anon
-- still holds EXECUTE and PUBLIC does not, and one company that has figures
-- and a board answers a loaded_at that is a day. Read-only apart from the
-- function itself. Safe to run twice.

SET LOCAL statement_timeout = '2min';

-- 0. the live reader is the one this file restates, or nothing is replaced.
DO $drift$
DECLARE
  v_src  text;
  v_need text[] := ARRAY[
    'f.slug = split_part(p_token, ''~'', 1)',
    'f.slug = public.employer_segment(p_token)',
    'f.matched_source IS NOT NULL',
    'q.company_token = p_token AND q.source = f.matched_source'
  ];
  v_bit  text;
BEGIN
  IF to_regprocedure('public.get_company_financials(text)') IS NULL THEN
    RAISE EXCEPTION 'get_company_financials(text) does not exist: 20261012101000 has not applied, so there is no reader to add the load day to';
  END IF;
  IF to_regprocedure('public.employer_segment(text)') IS NULL THEN
    RAISE EXCEPTION 'employer_segment(text) does not exist: 20261012100000 has not applied, and the reader pools by it';
  END IF;
  -- Runs of whitespace read as one space: Lovable's runner retypes a file's
  -- SQL, and a retyped line break is not drift.
  SELECT regexp_replace(p.prosrc, '\s+', ' ', 'g') INTO v_src FROM pg_proc p WHERE p.oid = 'public.get_company_financials(text)'::regprocedure;
  FOREACH v_bit IN ARRAY v_need LOOP
    IF position(v_bit IN v_src) = 0 THEN
      RAISE EXCEPTION 'get_company_financials has drifted from 20261012101000 (its body lacks %): read the live body before replacing it', v_bit;
    END IF;
  END LOOP;
END
$drift$;

-- 1. the reader, with the row's load day.
CREATE OR REPLACE FUNCTION public.get_company_financials(p_token text)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT jsonb_build_object(
       'ticker', f.ticker, 'exchange', f.exchange, 'sec_name', f.sec_name,
       'cik', f.cik, 'currency', f.currency, 'series', f.series,
       'loaded_at', to_char(f.updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD'))
     FROM public.company_financials f
     WHERE f.slug = split_part(p_token, '~', 1)
       AND f.slug = public.employer_segment(p_token)
       AND f.matched_source IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM public.job_board_postings q
          WHERE q.company_token = p_token AND q.source = f.matched_source
       )
     LIMIT 1),
    'null'::jsonb
  );
$$;

COMMENT ON FUNCTION public.get_company_financials(text) IS
  'The SEC figures of the employer whose board p_token is: ticker, exchange, filer name, CIK, currency, up to three fiscal years, '
  'and loaded_at, the UTC day of that row''s own updated_at (when its figures were last loaded). null for a token no row was matched for '
  '(20261012101000; the day since a_companys_figures_name_the_day_they_were_read).';

-- 2. the grants, exactly as 20261012101000 issued them.
REVOKE ALL ON FUNCTION public.get_company_financials(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_company_financials(text) TO anon, authenticated, service_role;

-- 3. self-check.
DO $verify$
DECLARE
  v_fn    regprocedure := 'public.get_company_financials(text)'::regprocedure;
  v_src   text;
  v_def   boolean;
  v_cfg   text[];
  v_need  text[] := ARRAY[
    'f.slug = split_part(p_token, ''~'', 1)',
    'f.slug = public.employer_segment(p_token)',
    'f.matched_source IS NOT NULL',
    'q.company_token = p_token AND q.source = f.matched_source',
    '''loaded_at'', to_char(f.updated_at AT TIME ZONE ''UTC'', ''YYYY-MM-DD'')'
  ];
  v_bit   text;
  r       record;
  v_tok   text;
  v_ans   jsonb;
  v_seen  int := 0;
BEGIN
  SELECT regexp_replace(p.prosrc, '\s+', ' ', 'g'), p.prosecdef, p.proconfig INTO v_src, v_def, v_cfg FROM pg_proc p WHERE p.oid = v_fn;
  FOREACH v_bit IN ARRAY v_need LOOP
    IF position(v_bit IN v_src) = 0 THEN
      RAISE EXCEPTION 'get_company_financials lacks %: the reader did not take this file''s body', v_bit;
    END IF;
  END LOOP;
  IF NOT v_def THEN
    RAISE EXCEPTION 'get_company_financials is no longer SECURITY DEFINER: anon cannot read company_financials, so every card would go blank';
  END IF;
  IF v_cfg IS NULL OR NOT ('search_path=public' = ANY (v_cfg)) THEN
    RAISE EXCEPTION 'get_company_financials runs with no fixed search_path (%)', v_cfg;
  END IF;
  IF NOT has_function_privilege('anon', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'anon lost EXECUTE on get_company_financials: every company page, which reads it as anon, would lose its SEC card';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a
              WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    RAISE EXCEPTION 'PUBLIC holds EXECUTE on get_company_financials, which 20261012101000 revoked';
  END IF;

  -- One company with figures and a board answers a day. A row's board is a
  -- token whose first segment is the slug and whose postings come from the
  -- system the row was matched to; the first one that answers is enough.
  FOR r IN
    SELECT f.slug, f.matched_source FROM public.company_financials f
     WHERE f.matched_source IS NOT NULL
     ORDER BY f.slug
  LOOP
    SELECT q.company_token INTO v_tok
      FROM public.job_board_postings q
     WHERE split_part(q.company_token, '~', 1) = r.slug
       AND q.source = r.matched_source
       AND public.employer_segment(q.company_token) = r.slug
     LIMIT 1;
    CONTINUE WHEN v_tok IS NULL;
    v_ans := public.get_company_financials(v_tok);
    CONTINUE WHEN v_ans IS NULL OR v_ans = 'null'::jsonb;
    v_seen := v_seen + 1;
    IF NOT (v_ans ? 'loaded_at') THEN
      RAISE EXCEPTION 'get_company_financials(%) answers no loaded_at: the card would print no load day', v_tok;
    END IF;
    IF COALESCE(v_ans ->> 'loaded_at', '') !~ '^\d{4}-\d{2}-\d{2}$' THEN
      RAISE EXCEPTION 'get_company_financials(%) answers loaded_at %, not a day the card can print', v_tok, v_ans -> 'loaded_at';
    END IF;
    RAISE NOTICE 'get_company_financials(%) answers % (%) loaded %', v_tok, v_ans ->> 'ticker', r.slug, v_ans ->> 'loaded_at';
    EXIT;
  END LOOP;
  IF v_seen = 0 THEN
    RAISE EXCEPTION 'no company with SEC figures and a board answered get_company_financials, so no loaded_at could be read back';
  END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

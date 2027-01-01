-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_EXPLORE_DENOMINATORS READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_explore_denominators, one of the readers behind Explore's denominators, field grid, role rows, size bands, re-listing and transparency lists, the salary and employer benchmarks, and the deprecated fill-speed reader.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20260908134500_a_denominator_that_follows_its_leaderboard.sql, with only its 3
-- serving site(s) changed. The pre-check refuses to run unless the
-- live body is byte for byte that definition (md5 of the stored source) or already this
-- file's body (a re-run), so it can never write an older body over a newer one.
--
-- Self-verifying (end-state block): it reads the helper at each serving site, types no
-- serving window in days, is still a definer with its search_path pinned, and keeps its
-- security, volatility, settings, owner, return type and grants, and the roles that
-- could execute it still can and no other role can.

SET LOCAL statement_timeout = '2min';

DO $pre$
DECLARE
  r record;
  v_oid regprocedure;
  v_md5 text;
BEGIN
  IF to_regprocedure('public.serving_window_days()') IS NULL THEN
    RAISE EXCEPTION '20261231212900: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_explore_denominators()'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231212900: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231212900', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_explore_denominators()', '20260908134500', 'cc288bcddfc9463847a9e8eb041205bd', 'be268cbba478d597f4ca2f57237ff8c3')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231212900: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_explore_denominators: from 20260908134500_a_denominator_that_follows_its_leaderboard.sql, 3 serving site(s).
CREATE OR REPLACE FUNCTION public.get_explore_denominators()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
SET statement_timeout = '3min'
AS $$
  WITH co AS (
    SELECT company_token,
           count(*)::int AS total,
           count(*) FILTER (WHERE salary IS NOT NULL)::int AS pay_n,
           count(*) FILTER (WHERE experience_band = 'entry')::int AS entry_n
    FROM public.job_board_postings
    WHERE company <> ''
      AND company_token NOT IN (SELECT company_token FROM public.showcase_excluded)
      AND missing_since IS NULL
      AND effective_posted >= now() - public.serving_window_days() * interval '1 day'
    GROUP BY company_token
  ),
  fld AS (
    SELECT category, count(*)::int AS n
    FROM public.job_board_postings
    WHERE missing_since IS NULL
      AND effective_posted >= now() - public.serving_window_days() * interval '1 day'
      AND category IS NOT NULL
    GROUP BY category
  ),
  board AS (
    SELECT count(*)::int AS postings_n,
           count(*) FILTER (WHERE salary IS NOT NULL)::int AS postings_pay_n
    FROM public.job_board_postings
    WHERE missing_since IS NULL
      AND effective_posted >= now() - public.serving_window_days() * interval '1 day'
  )
  -- strip_nulls + NULLIF(_, 0): a zero denominator is either a broken scan or a
  -- meaningless sentence ("12 of 0"), and in both cases the honest render is no
  -- sentence at all. The frontend gates on key presence, so a stripped key
  -- degrades to silence rather than to a zero.
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'fields',         (SELECT COALESCE(jsonb_object_agg(category, n), '{}'::jsonb)
                       FROM fld WHERE n >= 50),
    'employers_n',    (SELECT NULLIF(count(*), 0)::int FROM co),
    -- BOTH halves of the ranking's gate, in the ranking's spelling, over the
    -- ranking's own grouping key: `co` groups by company_token alone, and
    -- 20260908134000 moved get_entry_level_companies onto that same key in the
    -- same commit. This is the pool the twelve entry-level cards are chosen
    -- from and nothing else.
    'entry_n',        (SELECT NULLIF(count(*), 0)::int FROM co
                       WHERE entry_n >= 10 AND total >= 50),
    -- THE GATE ITSELF, SO THE PAGE CAN TELL WHICH ONE PRODUCED entry_n.
    -- entry_n exists under BOTH definitions -- the deployed `entry_n >= 5` with
    -- no board floor, and the pair above -- so key presence cannot distinguish
    -- them, and the frontend deploys before migrations apply. Every other new
    -- quantity on this page degrades to SILENCE when its migration has not
    -- landed, because its key is new; without these two, entry_n would degrade
    -- to a WRONG NUMBER underneath a sentence naming floors it was not counted
    -- under. Deliberately not NULLIF'd: their presence IS the shape marker.
    'entry_min_entry', 10,
    'entry_min_open',  50,
    -- The pay pair CANNOT be read off get_transparent_employers' agg CTE: its
    -- HAVING combines >=20 roles AND >=80% stated, so counting rows there gives
    -- the numerator twice and a median around 90% rather than the board's real
    -- rate. The denominator has to be built from the >=20 condition ALONE.
    'pay_pool_n',     (SELECT NULLIF(count(*), 0)::int FROM co WHERE total >= 20),
    'pay_n',          (SELECT NULLIF(count(*), 0)::int FROM co
                       WHERE total >= 20 AND 100.0 * pay_n / GREATEST(total, 1) >= 80),
    'postings_n',     (SELECT NULLIF(postings_n, 0) FROM board),
    'postings_pay_n', (SELECT NULLIF(postings_pay_n, 0) FROM board)
  ));
$$;

REVOKE ALL ON FUNCTION public.get_explore_denominators() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_explore_denominators() TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231212900: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_explore_denominators()', 3, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231212900: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231212900: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231212900: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231212900: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231212900: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231212900', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231212900: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231212900', '', false);
END
$end$;

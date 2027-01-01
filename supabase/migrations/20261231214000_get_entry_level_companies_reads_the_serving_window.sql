-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_ENTRY_LEVEL_COMPANIES READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_entry_level_companies, one of the readers behind the Ghost Job Index payload, the Entry-Level Index's two readers and the layoff partition (the indexes builder's pages read these; their pages are not touched).
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20260908134000_a_beginners_chance_is_a_share_not_a_pile.sql, with only its 1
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
    RAISE EXCEPTION '20261231214000: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_entry_level_companies(integer)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231214000: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231214000', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_entry_level_companies(integer)', '20260908134000', '2aae04c4b10cb5367baf3299d8174740', 'e3adb7917723affa567aef1485ccdd93')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231214000: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_entry_level_companies: from 20260908134000_a_beginners_chance_is_a_share_not_a_pile.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.get_entry_level_companies(p_limit int DEFAULT 25)
RETURNS TABLE (company text, company_token text, entry_roles int, open_roles int)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '20s' AS $$
  SELECT max(company) AS company, company_token,
    (count(*) FILTER (WHERE experience_band = 'entry'))::int AS entry_roles, count(*)::int AS open_roles
  FROM public.job_board_postings
  WHERE company <> ''
    AND company_token NOT IN (SELECT company_token FROM public.showcase_excluded)
    AND missing_since IS NULL
    AND effective_posted >= now() - public.serving_window_days() * interval '1 day'
  -- ONE GROUP PER BOARD, KEYED THE WAY EVERY OTHER RANKING ON THIS PAGE KEYS
  -- IT. See the header: grouping by (company, company_token) splits a board
  -- across its display-name spellings, and the floors are then applied to the
  -- halves while get_explore_denominators applies them to the whole.
  GROUP BY company_token
  HAVING count(*) FILTER (WHERE experience_band = 'entry') >= 10
     AND count(*) >= 50
  -- The share, then the count as the tie-break. NULLIF guards a denominator
  -- that the HAVING above already makes impossible -- belt and braces on a
  -- division, because a zero here would be an error where a ranking should
  -- simply be an ordering.
  ORDER BY (count(*) FILTER (WHERE experience_band = 'entry'))::numeric
             / NULLIF(count(*), 0) DESC,
           count(*) FILTER (WHERE experience_band = 'entry') DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100);
$$;

GRANT EXECUTE ON FUNCTION public.get_entry_level_companies(integer) TO anon, authenticated, service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231214000: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_entry_level_companies(integer)', 1, true, true, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231214000: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231214000: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231214000: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231214000: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231214000: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231214000', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231214000: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231214000', '', false);
END
$end$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_APPLY_HOSTS READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_apply_hosts, one of the readers behind the headline and facet counts, the filter coverage, the apply-host list, the meaning-match rescue tier and the posting check.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20260824160116_b4999e7a-949b-4c6e-8327-54d39092ce4d.sql, with only its 1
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
    RAISE EXCEPTION '20261231211400: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_apply_hosts()'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231211400: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231211400', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_apply_hosts()', '20260824160116', '37d3422aae0f5510cf252027b47c0bb1', '2e25eef17c8982c3d62156a8d8499171')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231211400: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_apply_hosts: from 20260824160116_b4999e7a-949b-4c6e-8327-54d39092ce4d.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.get_apply_hosts()
RETURNS TABLE (host text, postings bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '120s'
AS $$
  SELECT split_part(split_part(apply_url, '://', 2), '/', 1) AS host,
         count(*)::bigint AS postings
  FROM public.job_board_postings
  WHERE missing_since IS NULL
    AND effective_posted >= now() - public.serving_window_days() * interval '1 day'
    AND apply_url LIKE 'https://%'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.recruitee.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.greenhouse.io'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.myworkdayjobs.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.bamboohr.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.teamtailor.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.icims.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.ashbyhq.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.lever.co'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.workable.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.smartrecruiters.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.personio.%'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.breezy.hr'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.pinpointhq.com'
    AND split_part(split_part(apply_url, '://', 2), '/', 1) NOT LIKE '%.oraclecloud.com'
  GROUP BY 1
  HAVING count(*) >= 1
  ORDER BY 2 DESC, 1 ASC;
$$;

REVOKE ALL ON FUNCTION public.get_apply_hosts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_apply_hosts() TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231211400: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_apply_hosts()', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231211400: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231211400: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231211400: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231211400: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231211400: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231211400', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231211400: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231211400', '', false);
END
$end$;

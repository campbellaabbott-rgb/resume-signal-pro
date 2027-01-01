-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as the catalogue holds it, security, settings, owner and grants compared before and after (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- REFRESH_LAYOFF_PARTITION READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves refresh_layoff_partition, one of the readers behind the Ghost Job Index payload, the Entry-Level Index's two readers and the layoff partition (the indexes builder's pages read these; their pages are not touched).
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Its live body is not any file's text: a DO block (last 20261112182000) rewrote it
-- from the catalogue. It is rewritten here the same way: its 1 serving site(s) replaced in
-- pg_get_functiondef's text after counting them (a different count refuses), with security,
-- volatility, settings, owner, return type and grants compared before and after.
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
    RAISE EXCEPTION '20261231214200: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.refresh_layoff_partition()'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231214200: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231214200', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
END
$pre$;

DO $cat$
DECLARE
  r record;
  v_oid regprocedure;
  v_def text;
  v_old text := $s$effective_posted >= now() - interval '30 days'$s$;
  v_new text := $s$effective_posted >= now() - public.serving_window_days() * interval '1 day'$s$;
  n_old int;
  n_new int;
  v_pre text;
  v_post text;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('public.refresh_layoff_partition()', 1)
  ) AS v(sig, sites) LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231214200: % does not exist: this file rewrites a live reader and creates none', r.sig;
    END IF;
    v_def := pg_get_functiondef(v_oid);
    n_old := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
    n_new := (length(v_def) - length(replace(v_def, v_new, ''))) / length(v_new);
    IF n_old = 0 AND n_new = r.sites THEN
      RAISE NOTICE '20261231214200: % already reads the serving window (a re-run)', r.sig;
      CONTINUE;
    END IF;
    IF n_old <> r.sites OR n_new <> 0 THEN
      RAISE EXCEPTION '20261231214200: % carries % typed serving site(s) and % helper site(s), expected % and 0: it drifted -- read pg_get_functiondef and fold this change in rather than overwrite it', r.sig, n_old, n_new, r.sites;
    END IF;
    SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) INTO v_pre FROM pg_proc p WHERE p.oid = v_oid;
    EXECUTE replace(v_def, v_old, v_new);
    SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) INTO v_post FROM pg_proc p WHERE p.oid = v_oid;
    IF v_pre IS DISTINCT FROM v_post THEN
      RAISE EXCEPTION '20261231214200: rewriting % moved an attribute (before: %; after: %)', r.sig, v_pre, v_post;
    END IF;
  END LOOP;
END
$cat$;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231214200: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.refresh_layoff_partition()', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231214200: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231214200: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231214200: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231214200: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231214200: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231214200', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231214200: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231214200', '', false);
END
$end$;

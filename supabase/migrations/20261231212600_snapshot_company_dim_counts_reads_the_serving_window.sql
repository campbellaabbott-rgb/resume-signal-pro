-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- SNAPSHOT_COMPANY_DIM_COUNTS READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves snapshot_company_dim_counts, one of the readers behind the company pages, the directory, the outlook, the perks, the actively-hiring list and the nightly company snapshots.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20260906211000_a_daily_scalar_cannot_answer_which_team_or_where.sql, with only its 1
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
    RAISE EXCEPTION '20261231212600: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.snapshot_company_dim_counts()'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231212600: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231212600', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.snapshot_company_dim_counts()', '20260906211000', '983a7fa5b65badea8b87f62a2a45f9c4', 'dd1a9f78d0ca8efb08bcf8a650cbe0f4')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231212600: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- snapshot_company_dim_counts: from 20260906211000_a_daily_scalar_cannot_answer_which_team_or_where.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.snapshot_company_dim_counts()
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
-- 240s, not longer: this function is PERFORMed once inside this migration to
-- start the series today, and a migration that can hang for ten minutes is a
-- deploy incident. The work is one scan of job_board_postings with a six-way
-- fan-out and a GROUP BY; if it ever cannot finish in four minutes the cron
-- run is the place to find that out, not the deploy.
SET statement_timeout = '240s'
AS $$
BEGIN
  INSERT INTO public.job_board_company_dim_snapshots
    (company_token, snapshot_date, dimension, value, roles_served, roles_stored)
  WITH base AS (
    SELECT p.company_token,
           (p.missing_since IS NULL
              AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day') AS served,
           left(COALESCE(NULLIF(btrim(p.department),      ''), '(none)'), 120) AS f_department,
           left(COALESCE(NULLIF(btrim(p.country),         ''), '(none)'), 120) AS f_country,
           left(COALESCE(NULLIF(btrim(p.work_mode),       ''), '(none)'), 120) AS f_work_mode,
           left(COALESCE(NULLIF(btrim(p.employment_type), ''), '(none)'), 120) AS f_employment_type,
           left(COALESCE(NULLIF(btrim(p.experience_band), ''), '(none)'), 120) AS f_experience_band,
           left(COALESCE(NULLIF(btrim(p.category),        ''), 'other'),  120) AS f_category
    FROM public.job_board_postings p
  ),
  melted AS (
    SELECT b.company_token, b.served, d.dimension, d.value
    FROM base b
    CROSS JOIN LATERAL (VALUES
      ('department',      b.f_department),
      ('country',         b.f_country),
      ('work_mode',       b.f_work_mode),
      ('employment_type', b.f_employment_type),
      ('experience_band', b.f_experience_band),
      ('category',        b.f_category)
    ) AS d(dimension, value)
  ),
  counted AS (
    SELECT m.company_token, m.dimension, m.value,
           count(*) FILTER (WHERE m.served)::int AS n_served,
           count(*)::int                         AS n_stored
    FROM melted m
    GROUP BY m.company_token, m.dimension, m.value
  ),
  ranked AS (
    SELECT c.company_token, c.dimension, c.value, c.n_served, c.n_stored,
           row_number() OVER (PARTITION BY c.company_token, c.dimension
                              ORDER BY c.n_stored DESC, c.value) AS rn
    FROM counted c
  ),
  capped AS (
    SELECT r.company_token, r.dimension, r.value, r.n_served, r.n_stored
    FROM ranked r WHERE r.rn <= 25
    UNION ALL
    SELECT r.company_token, r.dimension, '(other)',
           sum(r.n_served)::int, sum(r.n_stored)::int
    FROM ranked r WHERE r.rn > 25
    GROUP BY r.company_token, r.dimension
  ),
  -- ONE MORE FOLD, AND IT IS NOT COSMETIC. `capped` is a UNION ALL, so an
  -- employer whose top 25 already contains a department literally named
  -- "(other)" AND who has a tail beyond rank 25 emits TWO rows with the same
  -- primary key. INSERT ... ON CONFLICT DO UPDATE cannot affect one row twice:
  -- Postgres raises 21000 and the statement rolls back — not one bucket, the
  -- WHOLE snapshot, for every company, silently, from cron. department is free
  -- vendor text across ~44,500 boards, so this is a value the corpus can
  -- produce. Summing here merges the real bucket into the tail, which is what
  -- the value comment already promised happens.
  merged AS (
    SELECT k.company_token, k.dimension, k.value,
           sum(k.n_served)::int AS n_served,
           sum(k.n_stored)::int AS n_stored
    FROM capped k
    GROUP BY k.company_token, k.dimension, k.value
  )
  SELECT k.company_token, current_date, k.dimension, k.value, k.n_served, k.n_stored
  FROM merged k
  ON CONFLICT (company_token, snapshot_date, dimension, value)
  DO UPDATE SET roles_served = EXCLUDED.roles_served,
                roles_stored = EXCLUDED.roles_stored;
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_company_dim_counts() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.snapshot_company_dim_counts() TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231212600: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.snapshot_company_dim_counts()', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231212600: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231212600: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231212600: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231212600: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231212600: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231212600', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231212600: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231212600', '', false);
END
$end$;

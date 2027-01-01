-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_EXPLORE_FIELD_GRID READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_explore_field_grid, one of the readers behind Explore's denominators, field grid, role rows, size bands, re-listing and transparency lists, the salary and employer benchmarks, and the deprecated fill-speed reader.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20261005134500_oracle_leaves_the_one_click_mirror_with_the_list_it_mirrors.sql, with only its 1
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
    RAISE EXCEPTION '20261231213000: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_explore_field_grid()'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231213000: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231213000', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_explore_field_grid()', '20261005134500', 'afa65f1ce707933d744a48e183ef476d', '5842077472a9dd2255f7366f9b2d444d')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231213000: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_explore_field_grid: from 20261005134500_oracle_leaves_the_one_click_mirror_with_the_list_it_mirrors.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.get_explore_field_grid()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '120s'
AS $$
  WITH
  served AS (
    SELECT p.category, p.remote, p.work_mode, p.salary, p.salary_min_annual,
           p.salary_rank_usd, p.experience_band, p.employment_type,
           p.posted_at,
           -- ONE-CLICK APPLY IS A HAND COPY OF ANOTHER RUNTIME'S LIST, kept
           -- in ONE SQL place: public.one_click_vendors() mirrors
           -- SENDABLE_VENDORS in supabase/functions/_shared/apply-automation.ts,
           -- which is itself a hand copy of the worker's ADAPTERS keys -- there
           -- is no import across Node, Deno and SQL. A vendor listed there and
           -- not in the worker prices a chip against roles the agent will
           -- refuse; a vendor in the worker and not there undercounts the one
           -- feature that pins this board to a slice a person can reach.
           (p.source = ANY (public.one_click_vendors()))
             AS one_click
    FROM public.job_board_postings p
    WHERE p.missing_since IS NULL
      AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
  ),
  agg AS (
    SELECT
      s.category,
      -- n: served postings in this field. THE TILE'S OWN NUMBER, and the
      -- number /jobs?category=<field> will show. Point-in-time, 30-day window.
      count(*)::int AS n,
      -- remote_n: `remote = true`, a boolean that is NOT NULL on every row.
      -- NO CHIP BINDS THIS COLUMN. It is kept because /jobs' own `remote=1`
      -- URL parameter reads it, and it is labelled here so nobody quotes its
      -- full coverage beside a work-mode control.
      count(*) FILTER (WHERE s.remote)::int AS remote_n,
      -- remote_mode_n: `work_mode = 'remote'`, THE POPULATION THE REMOTE CHIP
      -- ACTUALLY OPENS. Free on this pass, and its denominator is work_mode_n
      -- exactly like onsite_n's -- which is the whole point: the pair is
      -- symmetric, and the boolean is not part of it.
      count(*) FILTER (WHERE s.work_mode = 'remote')::int AS remote_mode_n,
      -- onsite_n: `work_mode = 'onsite'`, the STATED mode. Its denominator is
      -- work_mode_n, not n.
      count(*) FILTER (WHERE s.work_mode = 'onsite')::int AS onsite_n,
      -- work_mode_n: postings that stated ANY mode. The onsite chip's real
      -- denominator; everything else is silence, never onsite.
      count(*) FILTER (WHERE s.work_mode IS NOT NULL)::int AS work_mode_n,
      -- pay_floor_n: `salary_rank_usd IS NOT NULL` -- a parsed figure in a
      -- currency we identified. THE ONLY POPULATION A PAY FLOOR CAN SEE, and
      -- the number a "$80k+" chip must quote. See 20260909100000.
      count(*) FILTER (WHERE s.salary_rank_usd IS NOT NULL)::int AS pay_floor_n,
      -- stated_pay_n: `salary_min_annual IS NOT NULL` -- a parsed figure in any
      -- currency. What the states-pay filter binds. Wider than pay_floor_n.
      count(*) FILTER (WHERE s.salary_min_annual IS NOT NULL)::int AS stated_pay_n,
      -- pay_text_n: `salary IS NOT NULL` -- the employer wrote SOMETHING in a
      -- pay field, parseable or not. A transparency statistic; no filter binds
      -- it, and no pay control may quote it.
      count(*) FILTER (WHERE s.salary IS NOT NULL)::int AS pay_text_n,
      -- experience_n: a stated band. 'unspecified' is a stated value meaning
      -- nothing was stated and is excluded here exactly as the filter excludes
      -- it, so this is the population a band chip can reach.
      count(*) FILTER (WHERE s.experience_band IS NOT NULL
                         AND s.experience_band <> 'unspecified')::int AS experience_n,
      -- employment_type_n: a stated employment type. Same NULL-discard shape.
      count(*) FILTER (WHERE s.employment_type IS NOT NULL)::int AS employment_type_n,
      -- dated_n: `posted_at IS NOT NULL` -- the employer stated a date. THE
      -- DENOMINATOR OF EVERY FRESHNESS CHIP, because an undated posting can
      -- never match one however new it is.
      count(*) FILTER (WHERE s.posted_at IS NOT NULL)::int AS dated_n,
      -- week_n: `posted_at >= now() - 7 days`, the employer's stated date and
      -- never effective_posted. Bounded by dated_n by construction.
      count(*) FILTER (WHERE s.posted_at >= now() - interval '7 days')::int AS week_n,
      -- one_click_n: postings on a vendor the apply agent can actually drive.
      -- A cross-runtime mirror -- see `one_click` in the `served` CTE above.
      count(*) FILTER (WHERE s.one_click)::int AS one_click_n
    FROM served s
    GROUP BY s.category
  ),
  tiles AS (SELECT * FROM agg WHERE n >= 50)
  SELECT jsonb_build_object(
    -- PROVENANCE, on the object rather than on each number: one scan, one
    -- instant, one window. A count with no date basis is a claim.
    'at',            now(),
    'window_days',   30,
    'week_days',     7,
    'min_field_n',   50,
    -- board: the WHOLE serving population, floors and all. This is the
    -- denominator a reach sentence divides by.
    'board', (SELECT jsonb_build_object(
                'n',                  COALESCE(sum(n), 0)::int,
                'remote_n',           COALESCE(sum(remote_n), 0)::int,
                'remote_mode_n',      COALESCE(sum(remote_mode_n), 0)::int,
                'onsite_n',           COALESCE(sum(onsite_n), 0)::int,
                'work_mode_n',        COALESCE(sum(work_mode_n), 0)::int,
                'pay_floor_n',        COALESCE(sum(pay_floor_n), 0)::int,
                'stated_pay_n',       COALESCE(sum(stated_pay_n), 0)::int,
                'pay_text_n',         COALESCE(sum(pay_text_n), 0)::int,
                'experience_n',       COALESCE(sum(experience_n), 0)::int,
                'employment_type_n',  COALESCE(sum(employment_type_n), 0)::int,
                'dated_n',            COALESCE(sum(dated_n), 0)::int,
                'week_n',             COALESCE(sum(week_n), 0)::int,
                'one_click_n',        COALESCE(sum(one_click_n), 0)::int,
                -- fields_n: how many categories exist at all, tiled or not.
                'fields_n',           count(*)::int
              ) FROM agg),
    -- tiled_n: the sum of the tiles ACTUALLY RETURNED. Published so a caller
    -- can state its reach as a measured fraction rather than assuming the
    -- tiles partition the board -- they do only while every category clears
    -- min_field_n.
    'tiled_n',  (SELECT COALESCE(sum(n), 0)::int FROM tiles),
    'tiles_n',  (SELECT count(*)::int FROM tiles),
    'fields',   (SELECT COALESCE(jsonb_object_agg(t.category, to_jsonb(t) - 'category'), '{}'::jsonb)
                 FROM tiles t)
  );
$$;

REVOKE ALL ON FUNCTION public.get_explore_field_grid() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_explore_field_grid() TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231213000: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_explore_field_grid()', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231213000: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231213000: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231213000: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231213000: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231213000: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231213000', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231213000: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231213000', '', false);
END
$end$;

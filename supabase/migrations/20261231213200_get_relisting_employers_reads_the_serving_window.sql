-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_RELISTING_EMPLOYERS READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_relisting_employers, one of the readers behind Explore's denominators, field grid, role rows, size bands, re-listing and transparency lists, the salary and employer benchmarks, and the deprecated fill-speed reader.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20260909201000_the_same_late_date_in_thirteen_more_places.sql, with only its 2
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
    RAISE EXCEPTION '20261231213200: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_relisting_employers(integer)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231213200: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231213200', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_relisting_employers(integer)', '20260909201000', '10dd19ae1eb0f3f6b568972aaa220457', '710cbb9b73ac12f0f5cecc6a7e00f9c8')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231213200: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_relisting_employers: from 20260909201000_the_same_late_date_in_thirteen_more_places.sql, 2 serving site(s).
CREATE OR REPLACE FUNCTION public.get_relisting_employers(p_limit int DEFAULT 12)
RETURNS TABLE (
  company                  text,
  company_token            text,
  relist_events_floor      bigint,
  relisted_titles          bigint,
  events_per_title         numeric,
  worst_title              text,
  worst_title_events_floor bigint,
  worst_title_first_at     timestamptz,
  first_relisted_at        timestamptz,
  observed_days            int,
  window_days              int,
  board_median_per_title   numeric,
  board_p90_per_title      numeric,
  board_pool_n             int
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
SET statement_timeout = '120s'
AS $$
  -- Still-serving employers only, with the showcase exclusions the other
  -- editorial rankings apply. A warning on a card that cannot be reached is a
  -- verdict with no page behind it, and this is a ranking of employers against
  -- each other, which is the definition of an editorial surface here.
  WITH live AS (
    SELECT p.company_token AS tok, max(p.company) AS co_name
    FROM public.job_board_postings p
    WHERE p.company <> ''
      AND p.company_token NOT IN (SELECT company_token FROM public.showcase_excluded)
      AND p.missing_since IS NULL
      AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
    GROUP BY p.company_token
  ),
  -- The board as it is, used only as the feed-dark denominator below. Both
  -- serving predicates and nothing else, so it is the same population
  -- /jobs/company/{token} shows.
  serving AS (
    SELECT p.company_token AS tok, count(*)::int AS n
    FROM public.job_board_postings p
    WHERE p.missing_since IS NULL
      AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
    GROUP BY p.company_token
  ),
  -- (company_token, closed_at) IS the batch key: the collector writes one
  -- closed_at per board pass. Counted over ALL closures of the pass, not just
  -- the superseded ones, because the question is how much of the feed vanished
  -- at once.
  --
  -- UNSTAMPED HISTORY ONLY, exactly as the estimator scopes it. From
  -- 2026-09-06 every closure carries its batch's own alibi and the collector
  -- stamps `suspect` itself, so a proxy applied there would second-guess a
  -- decision made with more information than this query has. batch_live_before
  -- IS NULL selects the era that has no such stamp -- and that era is finite,
  -- so this scan shrinks as it ages out of the window.
  batches AS (
    SELECT c.company_token AS tok, c.closed_at AS at, count(*)::int AS n_removed
    FROM public.job_board_closures c
    WHERE c.closed_at >= now() - interval '90 days'
      AND c.batch_live_before IS NULL
      AND c.absence_basis IS DISTINCT FROM 'lap_backfill'
    GROUP BY c.company_token, c.closed_at
  ),
  dark AS (
    SELECT b.tok, b.at
    FROM batches b
    LEFT JOIN serving s ON s.tok = b.tok
    WHERE b.n_removed > GREATEST(25, 0.30 * COALESCE(s.n, 0))
  ),
  -- One row per (employer, NORMALISED title). raw_title is the most common raw
  -- spelling inside the group, so the card can print a title a reader
  -- recognises while the grouping stays on the key the flag was written under.
  sup AS (
    SELECT c.company_token AS tok,
           public.normalize_close_title(c.title) AS norm_title,
           count(*)::bigint AS n,
           min(c.closed_at) AS first_ev,
           mode() WITHIN GROUP (ORDER BY c.title) AS raw_title
    FROM public.job_board_closures c
    LEFT JOIN dark d ON d.tok = c.company_token AND d.at = c.closed_at
    WHERE c.superseded
      AND c.closed_at >= now() - interval '90 days'
      AND NOT COALESCE(c.suspect, false)
      AND c.absence_basis IS DISTINCT FROM 'lap_backfill'
      AND d.tok IS NULL
    GROUP BY c.company_token, public.normalize_close_title(c.title)
  ),
  agg AS (
    SELECT s.tok,
           sum(s.n)::bigint AS n_events,
           count(*)::bigint AS n_titles,
           round(sum(s.n)::numeric / count(*), 2) AS per_title,
           min(s.first_ev) AS first_ev
    FROM sup s
    GROUP BY s.tok
    HAVING sum(s.n) >= 25
  ),
  pool AS (
    SELECT a.tok, a.n_events, a.n_titles, a.per_title, a.first_ev, l.co_name
    FROM agg a
    JOIN live l ON l.tok = a.tok
  ),
  -- The baseline, over the pool the twelve are drawn from, in this statement.
  board AS (
    SELECT count(*)::int AS pool_n,
           round((percentile_cont(0.5) WITHIN GROUP (ORDER BY pool.per_title))::numeric, 2) AS med,
           round((percentile_cont(0.9) WITHIN GROUP (ORDER BY pool.per_title))::numeric, 2) AS p90
    FROM pool
  ),
  -- How long the record actually is. The 90-day predicate above cannot select
  -- more log than exists, so the window a card may name is the log's own span.
  span AS (
    SELECT LEAST(90, GREATEST(EXTRACT(DAY FROM now() - (
             SELECT min(c.closed_at) FROM public.job_board_closures c
              WHERE c.absence_basis IS DISTINCT FROM 'lap_backfill'))::int, 1))::int AS win_days
  ),
  worst AS (
    SELECT DISTINCT ON (s.tok) s.tok, s.raw_title, s.n, s.first_ev
    FROM sup s
    JOIN pool ON pool.tok = s.tok
    ORDER BY s.tok, s.n DESC, s.norm_title
  )
  SELECT pool.co_name,
         pool.tok,
         pool.n_events,
         pool.n_titles,
         pool.per_title,
         worst.raw_title,
         worst.n,
         worst.first_ev,
         pool.first_ev,
         GREATEST(EXTRACT(DAY FROM now() - pool.first_ev)::int, 1),
         span.win_days,
         board.med,
         board.p90,
         board.pool_n
  FROM pool
  JOIN worst ON worst.tok = pool.tok
  CROSS JOIN board
  CROSS JOIN span
  -- The rate is the ranking key, and the aggregate below it in the caller must
  -- not re-sort: a list chosen by one rule and shown in another order is the
  -- defect 20260811203000 fixed on the transparency list.
  ORDER BY pool.per_title DESC, pool.n_events DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 50);
$$;

REVOKE ALL ON FUNCTION public.get_relisting_employers(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_relisting_employers(integer) TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231213200: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_relisting_employers(integer)', 2, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231213200: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231213200: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231213200: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231213200: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231213200: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231213200', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231213200: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231213200', '', false);
END
$end$;

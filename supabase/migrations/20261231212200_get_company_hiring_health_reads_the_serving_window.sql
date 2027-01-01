-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_COMPANY_HIRING_HEALTH READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_company_hiring_health, one of the readers behind the company pages, the directory, the outlook, the perks, the actively-hiring list and the nightly company snapshots.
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
    RAISE EXCEPTION '20261231212200: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_company_hiring_health(text[])'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231212200: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231212200', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_company_hiring_health(text[])', '20260909201000', 'b63036ce6474d08ff69e721f90187dec', '1d681cf8ebdcc204a2e42042353aeb55')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231212200: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_company_hiring_health: from 20260909201000_the_same_late_date_in_thirteen_more_places.sql, 2 serving site(s).
CREATE OR REPLACE FUNCTION public.get_company_hiring_health(p_tokens text[])
RETURNS TABLE(company_token text, open_roles integer, closed_90d integer, superseded_90d integer, median_days_open numeric, median_days_to_close numeric, tracking_days integer, feed_total integer)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
  WITH toks AS (SELECT DISTINCT unnest(p_tokens) AS t),
  -- Retroactive feed-dark proxy, identical in shape and threshold to the one in
  -- get_company_fill_curve, so the company lander and the curve card cannot
  -- publish two different fill counts for the same employer. It applies only to
  -- unstamped history (batch_live_before IS NULL); the collector stamps its own
  -- batch now, so this retires itself. The denominator is the board size AT THE
  -- TIME of the batch -- today's count deletes exactly the employer that filled
  -- a hiring class and then shrank.
  open_now AS (
    SELECT p.company_token AS tok, count(*)::int AS n
    FROM public.job_board_postings p
    WHERE p.company_token = ANY (p_tokens)
      AND p.missing_since IS NULL
      AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
    GROUP BY p.company_token
  ),
  batches AS (
    SELECT c.company_token AS tok, c.closed_at AS at,
           date_trunc('day', c.closed_at)::date AS on_day,
           count(*)::int AS n_removed
    FROM public.job_board_closures c
    WHERE c.company_token = ANY (p_tokens)
      AND c.closed_at > now() - interval '90 days'
      AND c.batch_live_before IS NULL
      AND c.absence_basis IS DISTINCT FROM 'lap_backfill'
    GROUP BY c.company_token, c.closed_at, date_trunc('day', c.closed_at)::date
  ),
  sized AS (
    -- Era board size as a scalar subquery, not a lateral join: the guard on
    -- get_actively_hiring_companies forbids the word, correctly, because a
    -- per-company lateral counting open roles is what forced the leaderboard to
    -- pre-truncate. This is a primary-key seek per BATCH into a 35-day table,
    -- not a count per company, but the guard should keep its teeth and the
    -- spelling should change instead.
    SELECT b.*,
           (SELECT s.open_roles
              FROM public.job_board_company_snapshots s
             WHERE s.company_token = b.tok
               AND s.snapshot_date <= b.on_day
             ORDER BY s.snapshot_date DESC
             LIMIT 1) AS era_n
    FROM batches b
  ),
  dark AS (
    SELECT z.tok, z.at
    FROM sized z
    LEFT JOIN open_now o ON o.tok = z.tok
    WHERE z.n_removed > CASE
             WHEN z.era_n IS NOT NULL THEN GREATEST(5,  0.30 * z.era_n)
             ELSE GREATEST(25, 0.30 * COALESCE(o.n, 0))
           END
  ),
  span AS (
    SELECT t.t AS company_token,
           LEAST(GREATEST(COALESCE(
             EXTRACT(DAY FROM now() - (SELECT min(c.closed_at) FROM public.job_board_closures c
                WHERE c.company_token = t.t AND c.absence_basis IS DISTINCT FROM 'lap_backfill'))::int,
             EXTRACT(DAY FROM now() - (SELECT min(p.first_seen) FROM public.job_board_postings p WHERE p.company_token = t.t))::int,
             0), 0), 90) AS days
    FROM toks t
  ),
  live AS (
    SELECT company_token, count(*)::int AS open_roles,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY GREATEST(EXTRACT(EPOCH FROM (now() - posted_at)) / 86400.0, 0))
             FILTER (WHERE posted_at IS NOT NULL))::numeric AS median_days_open
    FROM public.job_board_postings
    WHERE company_token = ANY (p_tokens)
      AND missing_since IS NULL
      AND effective_posted >= now() - public.serving_window_days() * interval '1 day'
    GROUP BY company_token
  ),
  closed AS (
    -- A batch the collector marked suspect is a collection failure recorded as
    -- several hundred takedowns in one second; it is excluded here, not counted
    -- and then explained away downstream. So is an unstamped batch the
    -- retroactive proxy flags, on the same threshold the curve RPCs use.
    --
    -- THE SUSPECT TEST IS ON BOTH COUNTS, NOT JUST THE FILLS. An earlier draft
    -- excluded suspect batches from closed_90d and from the median while leaving
    -- superseded_90d counting them, which inflated the published relist floor
    -- with our own outage -- and, worse, fed the same asymmetry into
    -- get_actively_hiring_companies' HAVING, where a dark batch's superseded
    -- minority was compared against a fill count that had already ruled the
    -- batch inadmissible.
    SELECT c.company_token,
           count(*) FILTER (
             WHERE c.closed_at > now() - interval '90 days'
               AND NOT c.superseded
               AND NOT COALESCE(c.suspect, false)
               AND dk.tok IS NULL
           )::int AS closed_90d,
           count(*) FILTER (
             WHERE c.closed_at > now() - interval '90 days'
               AND c.superseded
               AND NOT COALESCE(c.suspect, false)
               AND dk.tok IS NULL
           )::int AS superseded_90d,
           (percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (c.closed_at - c.posted_at)) / 86400.0)
             FILTER (WHERE c.closed_at > now() - interval '90 days'
                       AND NOT c.superseded
                       AND NOT COALESCE(c.suspect, false)
                       AND dk.tok IS NULL
                       AND c.posted_at IS NOT NULL
                       AND c.closed_at >= c.posted_at))::numeric AS median_days_to_close
    FROM public.job_board_closures c
    LEFT JOIN dark dk ON dk.tok = c.company_token AND dk.at = c.closed_at
    WHERE c.company_token = ANY (p_tokens)
      AND c.absence_basis IS DISTINCT FROM 'lap_backfill'
    GROUP BY c.company_token
  ),
  ver AS (
    SELECT company_token, feed_total FROM public.job_board_verifications
    WHERE company_token = ANY (p_tokens)
  )
  SELECT toks.t AS company_token,
         COALESCE(live.open_roles, 0),
         COALESCE(closed.closed_90d, 0),
         COALESCE(closed.superseded_90d, 0),
         live.median_days_open,
         closed.median_days_to_close,
         span.days,
         ver.feed_total
  FROM toks
  LEFT JOIN live   ON live.company_token   = toks.t
  LEFT JOIN closed ON closed.company_token = toks.t
  LEFT JOIN ver    ON ver.company_token    = toks.t
  LEFT JOIN span   ON span.company_token   = toks.t;
$$;

GRANT EXECUTE ON FUNCTION public.get_company_hiring_health(text[]) TO anon, authenticated, service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231212200: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_company_hiring_health(text[])', 2, true, true, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231212200: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231212200: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231212200: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231212200: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231212200: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231212200', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231212200: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231212200', '', false);
END
$end$;

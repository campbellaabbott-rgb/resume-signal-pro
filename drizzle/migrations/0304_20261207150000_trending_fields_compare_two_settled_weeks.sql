-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-11-21 in the bug fix lane data-pages).
--
-- TRENDING FIELDS COMPARE TWO SETTLED WEEKS (DS-1.29; owner decision 8 of
-- 2026-11-21, taken as recommended: "compare two finished weeks ending three
-- days back and label the table with that date").
--
-- /hiring-trends prints, per field, (last7 - prior7) / prior7 from
-- get_trending_categories. Both windows ended at now(): last7 was
-- posted_at > now() - 7 days and prior7 the seven days before it. prior7 is
-- complete when it is read; last7 is not, because a posting dated in the last
-- three days is still being admitted as it is first seen (the three-day
-- first_seen rule). So the change read low in a flat market, by an amount
-- that depended on the hour. Live on 2026-11-19, the same watched boards on
-- the same UTC day: at 02:05Z the top fifteen fields totalled last7 227,530
-- against prior7 286,505 (-20.6%); at 15:30Z last7 244,533 against 285,971
-- (-14.5%). last7 grew 7.5% in 13.5 hours while prior7 moved -0.2%.
--
-- 1. BOTH WINDOWS END AT A SETTLED EDGE. edge.e is the start of today (UTC)
--    less the three-day first_seen allowance. last7 counts postings dated in
--    [e - 7 days, e) and prior7 those in [e - 14 days, e - 7 days). A posting
--    first seen today or later carries a date after e (the rule admits it
--    only when it is seen within three days of its date), so nothing that
--    arrives during the day can enter either window: the table reads the same
--    at every hour of a UTC day and moves only when the day turns. The row
--    bounds move with the windows (the closure leg keeps its one day of slack
--    below the window's start), the watched-board floor is counted back from
--    edge.d instead of today, and the closure log's tenure must reach back to
--    the older window's start.
-- 2. EACH ROW SAYS WHERE ITS WINDOWS END. window_end is e itself, the same on
--    every row, so the page labels the table with the two weeks it compares
--    instead of "the last 7 days". The stats cache stores the rows as
--    row_to_json, so the column reaches the page through the hourly cache
--    with no change to refresh_stats_cache.
--
-- RETURNS TABLE gains a column, so the function is dropped from the catalogue
-- by name and re-created; refresh_stats_cache calls it with no argument and
-- the page with none, which the DEFAULT keeps working. Every other rule is
-- 20261112191000's, letter for letter: the two legs (live rows and the
-- DISTINCT postings among closure rows not already counted live), the
-- watched-board clause on both, a same-title re-list counted in the week it
-- was dated, lap_backfill excluded, the twenty-posting floor and the top
-- fifteen. It keeps SECURITY DEFINER (job_board_closures is service_role-only
-- and an INVOKER version publishes emptiness with a 200), its pinned
-- search_path, its sixty-second header, and its grants and census status:
-- client-callable and allowlisted under the same signature, so the census is
-- not re-issued. The watch table is named in its owner's IF NOT EXISTS form,
-- so the file also loads alone onto a schema that lacks it; on the live
-- database that is a no-op.
--
-- The last block reads the end state back and runs the new body over four
-- temporary tables at 02:05Z and at 15:30Z of one day: it raises unless both
-- reads give the same counts and the same edge. Nothing outside the session's
-- temporary schema is written. Safe to run twice.

SET LOCAL lock_timeout = '10s';

CREATE TABLE IF NOT EXISTS public.job_board_board_watch (
  company_token        text PRIMARY KEY,
  first_observed_on    date NOT NULL,
  first_observed_basis text NOT NULL,
  is_censored          boolean NOT NULL DEFAULT false,
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- 1. the field table, dropped by name from pg_proc and re-created.
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
     WHERE ns.nspname = 'public' AND p.proname = 'get_trending_categories'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r.sig);
  END LOOP;
END $$;
-- The signature the loop above dropped, named, so a reader of the migrations
-- alone sees the old one go (a no-op here; IF EXISTS).
DROP FUNCTION IF EXISTS public.get_trending_categories(integer);

CREATE OR REPLACE FUNCTION public.get_trending_categories(p_watch_days int DEFAULT 14)
RETURNS TABLE (category text, last7 int, prior7 int, window_end timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public SET statement_timeout = '60s' AS $$
  WITH edge AS (
    SELECT (date_trunc('day', now() AT TIME ZONE 'UTC') - interval '3 days') AT TIME ZONE 'UTC' AS e,
           (now() AT TIME ZONE 'UTC')::date - 3 AS d
  ),
  excluded AS (SELECT company_token FROM public.showcase_excluded),
  watched AS (
    SELECT w.company_token FROM public.job_board_board_watch w
    WHERE w.first_observed_on <= (SELECT x.d FROM edge x) - GREATEST(COALESCE(p_watch_days, 14), 14)
  ),
  live AS (
    SELECT p.category AS cat, p.posted_at
    FROM public.job_board_postings p
    WHERE p.posted_at IS NOT NULL
      AND p.posted_at >= (SELECT x.e FROM edge x) - interval '14 days'
      AND p.posted_at < (SELECT x.e FROM edge x)
      AND p.first_seen - p.posted_at < interval '3 days'
      AND p.company_token NOT IN (SELECT company_token FROM excluded)
      AND p.company_token IN (SELECT company_token FROM watched)
  ),
  closed AS (
    SELECT DISTINCT ON (c.posting_id)
           COALESCE(NULLIF(c.category, ''), 'other') AS cat, c.posted_at
    FROM public.job_board_closures c
    WHERE c.posted_at IS NOT NULL
      AND c.posted_at >= (SELECT x.e FROM edge x) - interval '14 days'
      AND c.posted_at < (SELECT x.e FROM edge x)
      AND c.closed_at > (SELECT x.e FROM edge x) - interval '15 days'
      AND c.first_seen IS NOT NULL AND c.first_seen - c.posted_at < interval '3 days'
      AND c.absence_basis IS DISTINCT FROM 'lap_backfill'
      AND c.company_token NOT IN (SELECT company_token FROM excluded)
      AND c.company_token IN (SELECT company_token FROM watched)
      AND NOT EXISTS (
        SELECT 1 FROM public.job_board_postings p
        WHERE p.id = c.posting_id
          AND p.posted_at IS NOT NULL
          AND p.posted_at >= (SELECT x.e FROM edge x) - interval '14 days'
          AND p.posted_at < (SELECT x.e FROM edge x)
          AND p.first_seen - p.posted_at < interval '3 days')
    ORDER BY c.posting_id, c.closed_at
  ),
  dated AS (
    SELECT l.cat, l.posted_at FROM live l
    UNION ALL
    SELECT k.cat, k.posted_at FROM closed k
  )
  SELECT d.cat AS category,
    (count(*) FILTER (WHERE d.posted_at >= (SELECT x.e FROM edge x) - interval '7 days'))::int AS last7,
    CASE WHEN (SELECT min(closed_at) FROM public.job_board_closures
                 WHERE absence_basis IS DISTINCT FROM 'lap_backfill') <= (SELECT x.e FROM edge x) - interval '14 days'
         THEN (count(*) FILTER (WHERE d.posted_at < (SELECT x.e FROM edge x) - interval '7 days'))::int
         ELSE NULL END AS prior7,
    (SELECT x.e FROM edge x) AS window_end
  FROM dated d
  GROUP BY d.cat
  HAVING count(*) FILTER (WHERE d.posted_at >= (SELECT x.e FROM edge x) - interval '7 days') >= 20
  ORDER BY 2 DESC LIMIT 15;
$$;
COMMENT ON FUNCTION public.get_trending_categories(int) IS
  'Fields by new postings dated in the seven days before window_end, with the '
  'seven days before those as a comparison (20261207150000). window_end is the '
  'start of today (UTC) less three days, the first_seen allowance, and is the '
  'same on every row: a posting first seen today or later carries a date after '
  'it, so neither window can still be filling in when it is read, and the '
  'table moves only when the UTC day turns. Ending last7 at now() compared a '
  'week still being admitted with a finished one (live 2026-11-19: -20.6% at '
  '02:05Z and -14.5% at 15:30Z over the same boards). Each window is counted '
  'the way get_hiring_trends counts a week: postings dated in the window and '
  'seen within three days of that date, live rows plus the DISTINCT postings '
  'among closure rows not already counted live (20261008111500). Only boards '
  'job_board_board_watch says we observed at least p_watch_days days before '
  'the window''s end date (never fewer than fourteen, the span of both '
  'windows) count, so a board catalogued mid-window adds to neither week '
  '(20261112191000). A posting later taken down as a same-title re-list still '
  'counts in the week it was dated, as the re-list''s own posting counts in '
  'its week. Doubted takedowns stay, because the doubt is about the takedown, '
  'not the posting date. SECURITY DEFINER: it reads job_board_closures, which '
  'is service_role-only, and an INVOKER version publishes emptiness with a 200 '
  '(20260820174500). prior7 is NULL until the closure log reaches back to the '
  'older window''s start (min(closed_at), a TENURE). ADMITTED ABSENCE BASES: '
  'full_read, lap, and NULL (a row written before the column existed on '
  '2026-09-08, a full_read closure). lap_backfill is EXCLUDED and must stay '
  'excluded: its closed_at is the day we could finally see the takedown, late '
  'by an unknown amount up to the freshness window.';
REVOKE ALL ON FUNCTION public.get_trending_categories(int) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_trending_categories(int) TO anon, authenticated, service_role;

-- 2. the end state, read back, and the new body read at two hours of one day.
DO $verify$
DECLARE
  n      int;
  f      regprocedure := to_regprocedure('public.get_trending_categories(integer)');
  src    text;
  census text;
  probe  text;
  early  record;
  late   record;
BEGIN
  SELECT count(*) INTO n
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'get_trending_categories';
  IF n <> 1 OR f IS NULL THEN
    RAISE EXCEPTION 'get_trending_categories: expected one definition taking the watch days, found %', n;
  END IF;
  IF NOT (SELECT 'window_end' = ANY (p.proargnames) FROM pg_proc p WHERE p.oid = f) THEN
    RAISE EXCEPTION 'get_trending_categories: re-created without window_end, so the page cannot say which weeks it compares';
  END IF;
  SELECT p.prosrc INTO src FROM pg_proc p WHERE p.oid = f;
  IF position('edge AS (' IN src) = 0
     OR position('now() - interval' IN src) > 0
     OR (length(src) - length(replace(src, 'now()', ''))) / length('now()') <> 2 THEN
    RAISE EXCEPTION 'get_trending_categories: a window still ends at the clock instead of the settled edge';
  END IF;
  IF position('public.job_board_board_watch w' IN src) = 0
     OR position('c.company_token IN (SELECT company_token FROM watched)' IN src) = 0
     OR position('p.company_token IN (SELECT company_token FROM watched)' IN src) = 0 THEN
    RAISE EXCEPTION 'get_trending_categories: a leg is not held to the boards watched through both windows';
  END IF;
  IF position('AND NOT c.superseded' IN src) > 0 THEN
    RAISE EXCEPTION 'get_trending_categories: drops a posting that came down as a same-title re-list from its own window';
  END IF;
  IF NOT (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = f) THEN
    RAISE EXCEPTION 'get_trending_categories: not SECURITY DEFINER, so anon reads an empty ledger';
  END IF;
  IF NOT (SELECT 'statement_timeout=60s' = ANY (p.proconfig) AND 'search_path=public' = ANY (p.proconfig)
            FROM pg_proc p WHERE p.oid = f) THEN
    RAISE EXCEPTION 'get_trending_categories: lost its sixty-second header or its pinned search_path';
  END IF;
  IF NOT has_function_privilege('anon', f, 'EXECUTE') OR NOT has_function_privilege('authenticated', f, 'EXECUTE') THEN
    RAISE EXCEPTION 'get_trending_categories: the page''s roles cannot execute it';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = f AND a.grantee = 0) THEN
    RAISE EXCEPTION 'get_trending_categories: still granted to PUBLIC';
  END IF;
  SELECT p.prosrc INTO census FROM pg_proc p WHERE p.oid = to_regprocedure('public.client_callable_census()');
  IF census IS NULL OR position('public.get_trending_categories(integer)' IN census) = 0 THEN
    RAISE EXCEPTION 'the census does not name get_trending_categories by the signature it has';
  END IF;

  -- The body, pointed at four temporary tables and given the clock as an
  -- argument. One board watched for sixty days; a posting dated every three
  -- hours from 2026-10-29 to 15:00Z on 2026-11-19, each seen an hour after its
  -- date; a closed posting in each window; a closure log three weeks deep.
  -- Read at 02:05Z and at 15:30Z of 2026-11-19 (edge 2026-11-16 00:00Z), both
  -- reads must give 57 and 57 and the same edge. Over these rows the old body
  -- read last7 62 at 02:05Z and 56 at 15:30Z.
  DROP TABLE IF EXISTS pg_temp.fdp_postings, pg_temp.fdp_closures, pg_temp.fdp_watch, pg_temp.fdp_excluded;
  CREATE TEMP TABLE fdp_postings (id text, company_token text, category text, posted_at timestamptz, first_seen timestamptz);
  CREATE TEMP TABLE fdp_closures (posting_id text, company_token text, category text, posted_at timestamptz,
                                  first_seen timestamptz, closed_at timestamptz, absence_basis text);
  CREATE TEMP TABLE fdp_watch (company_token text, first_observed_on date);
  CREATE TEMP TABLE fdp_excluded (company_token text);
  INSERT INTO pg_temp.fdp_watch VALUES ('fdp-a', DATE '2026-09-20');
  INSERT INTO pg_temp.fdp_postings
  SELECT 'fdp-a:' || g, 'fdp-a', 'finance', t, t + interval '1 hour'
    FROM generate_series(timestamptz '2026-10-29 00:00+00', timestamptz '2026-11-19 15:00+00', interval '3 hours') WITH ORDINALITY AS s(t, g);
  INSERT INTO pg_temp.fdp_closures VALUES
    ('fdp-a:gone-last',  'fdp-a', 'finance', timestamptz '2026-11-12 07:00+00', timestamptz '2026-11-12 08:00+00', timestamptz '2026-11-14 00:00+00', 'full_read'),
    ('fdp-a:gone-prior', 'fdp-a', 'finance', timestamptz '2026-11-05 07:00+00', timestamptz '2026-11-05 08:00+00', timestamptz '2026-11-06 00:00+00', 'full_read'),
    ('fdp-a:old',        'fdp-a', 'finance', NULL, NULL, timestamptz '2026-10-25 00:00+00', 'full_read');
  probe := replace(replace(replace(replace(replace(src,
             'public.job_board_postings', 'pg_temp.fdp_postings'),
             'public.job_board_closures', 'pg_temp.fdp_closures'),
             'public.job_board_board_watch', 'pg_temp.fdp_watch'),
             'public.showcase_excluded', 'pg_temp.fdp_excluded'),
             'now()', 'p_at');
  IF position('public.' IN probe) > 0 THEN
    RAISE EXCEPTION 'get_trending_categories: the self-check could not point every table the body reads at its own copy';
  END IF;
  EXECUTE 'CREATE OR REPLACE FUNCTION pg_temp.fdp_trend(p_watch_days int, p_at timestamptz) '
       || 'RETURNS TABLE (category text, last7 int, prior7 int, window_end timestamptz) LANGUAGE sql STABLE AS '
       || quote_literal(probe);
  SELECT * INTO early FROM pg_temp.fdp_trend(14, timestamptz '2026-11-19 02:05+00');
  SELECT * INTO late  FROM pg_temp.fdp_trend(14, timestamptz '2026-11-19 15:30+00');
  DROP FUNCTION pg_temp.fdp_trend(int, timestamptz);
  DROP TABLE pg_temp.fdp_postings, pg_temp.fdp_closures, pg_temp.fdp_watch, pg_temp.fdp_excluded;
  IF early.last7 IS DISTINCT FROM 57 OR early.prior7 IS DISTINCT FROM 57
     OR early.window_end IS DISTINCT FROM timestamptz '2026-11-16 00:00+00' THEN
    RAISE EXCEPTION 'get_trending_categories: read at 02:05Z the seeded board gave last7 %, prior7 %, edge %; expected 57, 57, 2026-11-16 00:00Z',
      early.last7, early.prior7, early.window_end;
  END IF;
  IF late.last7 IS DISTINCT FROM early.last7 OR late.prior7 IS DISTINCT FROM early.prior7
     OR late.window_end IS DISTINCT FROM early.window_end THEN
    RAISE EXCEPTION 'get_trending_categories: the same rows read at 15:30Z gave last7 %, prior7 %, edge %: the windows still move with the hour',
      late.last7, late.prior7, late.window_end;
  END IF;
END $verify$;

NOTIFY pgrst, 'reload schema';

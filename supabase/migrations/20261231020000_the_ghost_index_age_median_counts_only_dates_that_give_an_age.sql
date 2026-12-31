-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-12-31, get found round 23 follow-up).
--
-- THE GHOST INDEX AGE MEDIAN COUNTS ONLY DATES THAT GIVE AN AGE.
--
-- /ghost-job-index prints median_days_open as "median age of an open posting,
-- by the company's own stated post date". refresh_ghost_stats
-- (20261112194000) took it over every dated, still-served posting, including
-- the systems whose date moves: Breezy, Paylocity and UKG rewrite it on an
-- edit (audit JL2, 2026-10-11: up to 248 days younger than the posting),
-- USAJOBS on a repost (OD16), Ashby on a republish under the same id. The
-- listing never prints an age from those dates; the headline median did. On
-- the 2026-12-31 02:00Z stats reading those systems carried 111,205 of
-- 773,631 still-listed postings (12.2% + 2.2%; get found round 23, r23/
-- stats-cache.json). They now leave the median and nothing else: the four
-- counts, posted_coverage_pct, open_window_days and the closure figures are
-- unchanged, and so is the reader (get_ghost_job_index_stats), whose columns
-- this file does not touch.
--
-- Re-issued whole from 20261112194000 but for the median's WHERE, the
-- comment above it and the COMMENT's BASIS sentence. Any order against the
-- frontend: the page reads the same key; the next hourly refresh writes the
-- new figure.

CREATE OR REPLACE FUNCTION public.refresh_ghost_stats()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '15min'
AS $$
DECLARE
  prev    jsonb := '{}'::jsonb;
  payload jsonb := '{}'::jsonb;
  stale   text[] := '{}';
  open_n   bigint;
  dated_n  bigint;
  tokens_n bigint;
  names_n  bigint;
BEGIN
  SELECT COALESCE(v, '{}'::jsonb) INTO prev
    FROM public.job_board_stats_rollup WHERE k = 'ghost_stats';

  -- The four postings counts, in a single sequential pass.
  --
  -- SAME DEFINITIONS AS EVER, and two of them were incidents:
  --   * every count filters missing_since IS NULL — a column headed "open
  --     postings" must mean postings the board will actually serve;
  --   * and, since 20261112194000, the board's own 30-day window on
  --     effective_posted, the rule the board and chip_coverage serve by: a
  --     row past it is stored but never served, so it is not open;
  --   * total_company_names groups on the RAW company string, the same key
  --     get_size_segments uses, so the headline and the segments page cannot
  --     disagree about what one employer is.
  BEGIN
    SET LOCAL statement_timeout = '8min';
    SELECT
      count(*) FILTER (WHERE missing_since IS NULL AND effective_posted >= now() - interval '30 days'),
      count(posted_at) FILTER (WHERE missing_since IS NULL AND effective_posted >= now() - interval '30 days'),
      count(DISTINCT company_token) FILTER (WHERE missing_since IS NULL AND effective_posted >= now() - interval '30 days'),
      count(DISTINCT company) FILTER (WHERE missing_since IS NULL AND effective_posted >= now() - interval '30 days' AND company <> '')
    INTO open_n, dated_n, tokens_n, names_n
    FROM public.job_board_postings;

    payload := jsonb_build_object(
      'total_open',          open_n,
      'total_companies',     tokens_n,
      'total_company_names', names_n,
      -- The window the four counts and the age median were taken over.
      'open_window_days',    30,
      -- Kept in the payload because GhostJobIndex gates its coverage caveat on
      -- it; when the column went missing the caveat never rendered once.
      'posted_coverage_pct',
        CASE WHEN open_n > 0 THEN round(100.0 * dated_n / open_n, 1) END);
  EXCEPTION
    WHEN QUERY_CANCELED THEN
    stale := stale || 'counts'::text;
    payload := jsonb_build_object(
      'total_open',          prev -> 'total_open',
      'total_companies',     prev -> 'total_companies',
      'total_company_names', prev -> 'total_company_names',
      'open_window_days',    prev -> 'open_window_days',
      'posted_coverage_pct', prev -> 'posted_coverage_pct');
    WHEN OTHERS THEN
    stale := stale || 'counts'::text;
    payload := jsonb_build_object(
      'total_open',          prev -> 'total_open',
      'total_companies',     prev -> 'total_companies',
      'total_company_names', prev -> 'total_company_names',
      'open_window_days',    prev -> 'open_window_days',
      'posted_coverage_pct', prev -> 'posted_coverage_pct');
  END;

  -- Posting-age median. From the EMPLOYER's stated posted_at and never from
  -- first_seen, which is when WE noticed: on 4,179 rows carrying both, the two
  -- bases differ by 17.6 days at the median and the published figure was the
  -- flattering one. Sorts only the dated, still-served subset.
  --
  -- And only from systems whose date gives an age (20261231020000). Breezy,
  -- Paylocity and UKG rewrite the date when a posting is edited, USAJOBS when
  -- an announcement is reposted, Ashby when the employer republishes the same
  -- posting: the listing prints none of them as an age (REDATING_SOURCES in
  -- src/lib/listing/age.ts; FEED_DATE_MOVES_ON_EDIT and REPUBLISH_MOVES_DATE
  -- in supabase/functions/public-api/date-classes.ts), so the median does not
  -- count them either. Workday's "posted N days ago" stays: it is the
  -- employer's own statement of age, right to within about a day, and the
  -- 30-day window ends before its "30+ days" step.
  BEGIN
    SET LOCAL statement_timeout = '5min';
    payload := payload || jsonb_build_object('median_days_open', (
      SELECT round(percentile_cont(0.5) WITHIN GROUP (
               ORDER BY GREATEST(EXTRACT(EPOCH FROM (now() - posted_at)) / 86400.0, 0)
             )::numeric, 1)
      FROM public.job_board_postings
      WHERE missing_since IS NULL AND effective_posted >= now() - interval '30 days' AND posted_at IS NOT NULL
        AND source NOT IN ('breezy', 'paylocity', 'ukg', 'usajobs', 'ashby')));
  EXCEPTION
    WHEN QUERY_CANCELED THEN
    stale := stale || 'median_days_open'::text;
    payload := payload || jsonb_build_object('median_days_open', prev -> 'median_days_open');
    WHEN OTHERS THEN
    stale := stale || 'median_days_open'::text;
    payload := payload || jsonb_build_object('median_days_open', prev -> 'median_days_open');
  END;

  -- Closure-derived figures. A different, far smaller table.
  BEGIN
    SET LOCAL statement_timeout = '2min';
    payload := payload || jsonb_build_object(
      'closed_90d', (SELECT count(*) FROM public.job_board_closures
                      WHERE closed_at > now() - interval '90 days'
                        AND NOT superseded
                        AND NOT COALESCE(suspect, false)
                        AND absence_basis IS DISTINCT FROM 'lap_backfill'),
      'observed_days', (SELECT GREATEST(1, CEIL(EXTRACT(epoch FROM (now() - MIN(closed_at))) / 86400.0))::integer
                          FROM public.job_board_closures
                         WHERE absence_basis IS DISTINCT FROM 'lap_backfill'),
      'median_days_to_close', (
        SELECT round((percentile_cont(0.5) WITHIN GROUP (
                 ORDER BY EXTRACT(EPOCH FROM (closed_at - posted_at)) / 86400.0))::numeric, 1)
        FROM public.job_board_closures
        WHERE closed_at > now() - interval '90 days'
          AND NOT superseded
          AND NOT COALESCE(suspect, false)
          AND posted_at IS NOT NULL
          AND absence_basis IS DISTINCT FROM 'lap_backfill'
          AND closed_at >= posted_at));
  EXCEPTION
    WHEN QUERY_CANCELED THEN
    stale := stale || 'closures'::text;
    payload := payload || jsonb_build_object(
      'closed_90d',           prev -> 'closed_90d',
      'observed_days',        prev -> 'observed_days',
      'median_days_to_close', prev -> 'median_days_to_close');
    WHEN OTHERS THEN
    stale := stale || 'closures'::text;
    payload := payload || jsonb_build_object(
      'closed_90d',           prev -> 'closed_90d',
      'observed_days',        prev -> 'observed_days',
      'median_days_to_close', prev -> 'median_days_to_close');
  END;

  -- ALWAYS write. A row that says "these three parts are stale" is worth far
  -- more than no row, which is what the previous all-or-nothing version left
  -- behind through two cron ticks and a migration seed.
  payload := payload || jsonb_build_object('stale_parts', to_jsonb(stale));

  INSERT INTO public.job_board_stats_rollup (k, v, computed_at)
  VALUES ('ghost_stats', payload, now())
  ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v, computed_at = EXCLUDED.computed_at;
END $$;
COMMENT ON FUNCTION public.refresh_ghost_stats() IS
  'Recomputes the Ghost Job Index payload into job_board_stats_rollup '
  'k = ''ghost_stats'', in parts, each part falling back to its previous '
  'value and naming itself in stale_parts rather than losing the whole row. '
  'get_ghost_job_index_stats() serves what this writes and computes nothing '
  'itself, so the admissibility rule lives here -- the surface it feeds '
  '(/ghost-job-index) cannot state a basis its writer did not apply. DATE '
  'BASIS: median_days_open is the age of still-served postings from the '
  'employer''s stated posted_at alone, and only from systems whose date '
  'gives an age: Breezy, Paylocity, UKG, USAJOBS and Ashby move their date '
  'on an edit, repost or republish and are not counted (20261231020000); '
  'median_days_to_close is '
  'closed_at - posted_at on the same basis. '
  'ADMITTED ABSENCE BASES: full_read, lap, and NULL -- NULL is a row '
  'written before the column existed on 2026-09-08 and is a full_read '
  'closure, not an unknown one. lap_backfill is EXCLUDED and must stay '
  'excluded: it is a takedown from a big board''s FIRST observable laps, '
  'so its closed_at is the day we could finally see it and is late by an '
  'unknown amount up to the freshness window. It is a count of events, '
  'never a dated one -- see COMMENT ON COLUMN '
  'public.job_board_closures.absence_basis, and get_closure_population() '
  'for how many such rows exist. '
  'Both, plus closed_90d and observed_days, exclude it. observed_days is '
  'the one that would have gone backwards: it is the age of the log, and a '
  'backfilled board arriving with today''s closed_at cannot shorten it, '
  'but a future prune that left backfill rows as the OLDEST surviving ones '
  'would have lengthened it with a date nobody may trust. '
  'OPEN WINDOW (20261112194000): total_open, total_companies, '
  'total_company_names, posted_coverage_pct and the median_days_open '
  'population count only rows the board serves -- missing_since IS NULL and '
  'effective_posted within 30 days -- and the row says so in '
  'open_window_days; a part carried forward keeps the window it was taken '
  'over.';
REVOKE ALL ON FUNCTION public.refresh_ghost_stats() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_ghost_stats() TO service_role;

-- The end state, read back.
DO $verify$
DECLARE
  src text;
BEGIN
  SELECT p.prosrc INTO src FROM pg_proc p WHERE p.oid = to_regprocedure('public.refresh_ghost_stats()');
  IF src IS NULL THEN
    RAISE EXCEPTION 'refresh_ghost_stats() is missing';
  END IF;
  IF position('AND source NOT IN (''breezy'', ''paylocity'', ''ukg'', ''usajobs'', ''ashby'')' IN src) = 0 THEN
    RAISE EXCEPTION 'refresh_ghost_stats: the age median still counts the systems whose date moves';
  END IF;
  IF (length(src) - length(replace(src, 'effective_posted >= now() - interval ''30 days''', '')))
       / length('effective_posted >= now() - interval ''30 days''') <> 5 THEN
    RAISE EXCEPTION 'refresh_ghost_stats: the four counts and the age median are not all on the board''s 30-day window';
  END IF;
  IF position('VALUES (''ghost_stats'', payload, now())' IN src) = 0
     OR position('''stale_parts'', to_jsonb(stale)' IN src) = 0 THEN
    RAISE EXCEPTION 'refresh_ghost_stats: no longer writes the row the reader serves, or no longer names what it carried';
  END IF;
  IF has_function_privilege('anon', 'public.refresh_ghost_stats()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.refresh_ghost_stats()', 'EXECUTE') THEN
    RAISE EXCEPTION 'refresh_ghost_stats: a client role can run the recomputation';
  END IF;
END $verify$;

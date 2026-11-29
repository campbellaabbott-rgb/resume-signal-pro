-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-11-21 in the bug fix lane data-pages).
--
-- THE TAKEDOWN TICKER'S COMMENT SAYS THE LAST 24 HOURS (S11-106).
--
-- get_takedowns_today(), the /jobs ticker, counts closures logged in the last
-- 24 hours, rolling (20261008111000, re-issued unchanged by 20261112191500 and
-- 20261113102000), and each of those files' self-checks tests exactly that.
-- Its description says otherwise. 20261008111000 restated it for the rolling
-- window, and 20261008140000, which shares its date and sorts after it,
-- replaced it with a text written against the older since-midnight body: the
-- live description opens "Non-superseded closures logged since midnight UTC".
-- CREATE OR REPLACE keeps a description, so every later re-issue kept that
-- one. A reader of the catalogue is told the window the counter stopped
-- using on 2026-10-08.
--
-- This restates the description: 20261008111000's opening (the last 24 hours,
-- rolling, and why), then 20261008140000's text from the flagged-batch
-- sentence on, unchanged, with the feed's opt-in and the absence-basis
-- paragraph the closure guards rely on.
--
-- COMMENT ONLY: no function is created, replaced or re-granted, so nothing a
-- caller can execute changes. The last block reads the description back and
-- raises unless it says the last 24 hours and no longer says the count runs
-- since midnight. Stamped after 20261113102000, the last file that re-issues
-- the ticker. Safe to run twice.

COMMENT ON FUNCTION public.get_takedowns_today() IS
  'Non-superseded closures logged in the last 24 hours, rolling -- not since '
  'midnight UTC, so the figure means the same thing to a reader in any '
  'timezone (20261008111000: at 17:18 PT the since-midnight count read 63 '
  'beside a board logging tens of thousands of admissible takedowns a day; '
  'description restated by 20261121153000). An events-per-day RATE, dated '
  'entirely by closed_at. SECURITY DEFINER because '
  'job_board_closures is service_role-only; as INVOKER it returns 0 with a '
  '200, which is indistinguishable from a quiet day (20260820174500). '
  'EXCLUDES batches the collector flagged as possible read failures of its '
  'own (suspect), the filter closed_90d and the weekly series apply, since '
  '20261002113617: before it this counter read 130,373 on a day the admitted '
  'rate was a fraction of that. /v1/changes leaves the same batches out by '
  'default since API version 2026-10-08.1 (include_suspect=true returns them '
  'marked suspectBatch), so a default walk of the feed, with re-listed and '
  'closedAtIsObservation rows dropped, counts on the same rules as this '
  'figure, except that this figure also counts the sources /v1 may not '
  'redistribute: the feed can count lower by those, never higher. '
  'ADMITTED ABSENCE BASES: full_read, lap, and NULL -- NULL is a row '
  'written before the column existed on 2026-09-08 and is a full_read '
  'closure, not an unknown one. lap_backfill is EXCLUDED and must stay '
  'excluded: it is a takedown from a big board''s FIRST observable laps, '
  'so its closed_at is the day we could finally see it and is late by an '
  'unknown amount up to the freshness window. It is a count of events, '
  'never a dated one -- see COMMENT ON COLUMN '
  'public.job_board_closures.absence_basis, and get_closure_population() '
  'for how many such rows exist. '
  'This is the surface a backlog would distort most visibly: one board''s '
  'first lap could multiply the last 24 hours'' figure several-fold with '
  'takedowns that happened over the preceding month.';

-- The end state, read back from the catalogue.
DO $verify$
DECLARE
  d   text := obj_description(to_regprocedure('public.get_takedowns_today()'), 'pg_proc');
  src text := (SELECT p.prosrc FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_takedowns_today()'));
BEGIN
  IF d IS NULL OR src IS NULL THEN
    RAISE EXCEPTION 'get_takedowns_today: no function or no description after the COMMENT';
  END IF;
  IF position('last 24 hours' IN d) = 0 OR d LIKE 'Non-superseded closures logged since midnight%' THEN
    RAISE EXCEPTION 'get_takedowns_today: the description still says the count runs since midnight: %', left(d, 120);
  END IF;
  IF position('include_suspect=true' IN d) = 0 OR position('ADMITTED ABSENCE BASES' IN d) = 0
     OR position('lap_backfill is EXCLUDED' IN d) = 0 THEN
    RAISE EXCEPTION 'get_takedowns_today: the description lost the feed''s opt-in or the absence-basis paragraph';
  END IF;
  IF position('interval ''24 hours''' IN src) = 0 THEN
    RAISE EXCEPTION 'get_takedowns_today: the body no longer counts the rolling 24 hours the description now states';
  END IF;
END
$verify$;

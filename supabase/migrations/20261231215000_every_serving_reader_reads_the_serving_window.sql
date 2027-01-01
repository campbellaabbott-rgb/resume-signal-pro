-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it is an end-state check only, proving that the serving readers W2 moved read public.serving_window_days() and that it still answers 30 (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- EVERY SERVING READER READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The last of W2's files. 20261231210000 added public.serving_window_days(); the 33
-- files from 20261231211000 to 20261231214200 each moved one reader onto it and checked
-- that reader. This one checks the set, so a deploy that applied some of them and not
-- the others cannot report W2 done:
--   * the helper answers 30 (W2 moves no window) and one day times it is the same
--     instant as thirty days, so every reader still answers 30-day results;
--   * at least 33 functions in the public schema read the helper at a serving fence;
--   * no function in the public schema still types a thirty-day effective_posted fence.
--     That last one is a WARNING naming them, not a failure: the database can hold
--     functions no migration describes, and W3 must move those too before the window
--     moves. (Readers are counted from the catalogue, not named here, so this file is
--     never mistaken for any reader's definition.)

SET LOCAL statement_timeout = '2min';

DO $end$
DECLARE
  n_reading int;
  v_typed text[];
BEGIN
  IF to_regprocedure('public.serving_window_days()') IS NULL THEN
    RAISE EXCEPTION 'self-check 20261231215000: public.serving_window_days() is missing: apply 20261231210000 first';
  END IF;
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231215000: serving_window_days() answers %, not 30', public.serving_window_days();
  END IF;
  IF (now() - public.serving_window_days() * interval '1 day') IS DISTINCT FROM (now() - interval '30 days') THEN
    RAISE EXCEPTION 'self-check 20261231215000: the helper''s window is not the same instant as thirty days';
  END IF;
  SELECT count(*) INTO n_reading
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f'
     AND regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g')
         ~* $re$(effective_posted|posted_at)\s*>=\s*(now\(\)|v_now)\s*-\s*public\.serving_window_days\(\)\s*\*\s*interval$re$;
  IF n_reading < 33 THEN
    RAISE EXCEPTION 'self-check 20261231215000: % function(s) read the serving window from the helper, expected at least 33: apply every file from 20261231211000 to 20261231214200 first', n_reading;
  END IF;
  SELECT array_agg(p.oid::regprocedure::text ORDER BY 1) INTO v_typed
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.prokind = 'f'
     AND regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g')
         ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}30 days$re$;
  IF v_typed IS NOT NULL THEN
    RAISE WARNING '20261231215000: % function(s) still type a thirty-day serving fence, outside W2''s list (W3 moves them before the window moves): %', cardinality(v_typed), array_to_string(v_typed, ', ');
  END IF;
END
$end$;

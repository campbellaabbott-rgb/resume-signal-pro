-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it adds one constant function, public.serving_window_days(), that answers the job board's serving window in days (30, as today), closed to the client roles (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- THE SERVING WINDOW IS ONE NUMBER THE DATABASE CAN READ (WINDOW-90 round W2, 2026-12-31).
--
-- WHY. The owner moved the job board's posting window from 30 days to 90 ("Let's do
-- 90 days"). In the database that window was typed as a number of days in 35 separate
-- function bodies, so moving it meant 35 redefinitions in one deploy and one missed
-- reader counting a different board from the one search serves. This function is the
-- one place the database reads it from. The 33 files after this one each move one
-- reader onto it (the two fill curves wait for W3, because feat/1230-cost-r2 and -r3
-- rewrite both), and 20261231215000 checks the set; the round that moves the window
-- (W3) then moves those two and redefines only this.
--
-- WHAT IT ANSWERS. 30, the window the board serves today. Nothing changes for any
-- reader while it answers 30.
--
-- WHY IMMUTABLE, AND WHY search_path IS EMPTY. It reads no table and depends on no
-- setting, so IMMUTABLE is what it is between deploys. That lets the planner fold
-- `helper() * one day` to the same constant interval the old text typed, once per
-- plan: a range scan on effective_posted keeps its index condition, and a sequential
-- filter never calls the function per row (a STABLE helper with a pinned search_path
-- is never inlined and would be called per row: project note 2026-10-24). The body
-- names no object, so an empty search_path costs nothing and satisfies the linter.
-- A redefinition invalidates the plans that folded it (measured on pglite: a
-- plpgsql caller sees the new value in the same session), so W3's change takes
-- effect without touching the readers.
--
-- WHO MAY CALL IT. Every reader that calls it is SECURITY DEFINER and runs as the
-- owner, so no client role needs it: PUBLIC, anon and authenticated are revoked;
-- service_role executes it, so a verifier running as the service role can read it.
--
-- Self-verifying (end-state block): it answers 30, it is IMMUTABLE with an empty
-- search_path, and only service_role of the API roles may execute it.

CREATE OR REPLACE FUNCTION public.serving_window_days()
RETURNS integer
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $fn$
  SELECT 30
$fn$;

REVOKE ALL ON FUNCTION public.serving_window_days() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.serving_window_days() TO service_role;

COMMENT ON FUNCTION public.serving_window_days() IS
  'The job board''s serving window in days (20261231210000): a posting is served while its effective_posted is inside this many days. Every SQL reader that states the window reads it here. 30 until the WINDOW-90 flip.';

DO $end$
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231210000: serving_window_days() answers %, not 30', public.serving_window_days();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
    WHERE p.oid = to_regprocedure('public.serving_window_days()')
      AND p.provolatile = 'i' AND NOT p.prosecdef
      AND p.proconfig @> ARRAY['search_path=""']
  ) THEN
    RAISE EXCEPTION 'self-check 20261231210000: serving_window_days() is not an IMMUTABLE invoker function with an empty search_path';
  END IF;
  IF has_function_privilege('anon', 'public.serving_window_days()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.serving_window_days()', 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check 20261231210000: a client role may execute serving_window_days()';
  END IF;
  IF NOT has_function_privilege('service_role', 'public.serving_window_days()', 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check 20261231210000: service_role may not execute serving_window_days()';
  END IF;
  IF (now() - public.serving_window_days() * interval '1 day') IS DISTINCT FROM (now() - interval '30 days') THEN
    RAISE EXCEPTION 'self-check 20261231210000: the helper''s window is not the same instant as thirty days';
  END IF;
END
$end$;

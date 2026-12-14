-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-11-21, bug round of 2026-11-19, lane db-guards, S10-081).
--
-- A RATE LIMIT IS COUNTED IN ONE STATEMENT (bug round of 2026-11-19, lane
-- db-guards: S10-081).
--
-- WHAT WAS WRONG. check_rate_limit (20261009110000, the live definition)
-- read request_count with a plain SELECT, judged it against the limit, and
-- only then ran a separate UPDATE +1. The read takes no lock, so N calls
-- that arrive together at max-1 all read max-1, all pass, and all add one:
-- the cap limited how fast calls arrived, not how many ran. A window that
-- had just expired admitted a burst the same way, each call resetting the
-- row to 1 and answering true. Every per-address allowance on this limiter
-- is held by it: the free scan's 7 a day, a purchase's 10 generator calls a
-- day, the parsers, the Apply kit, the board's verify, report, click and
-- fit allowances, and the rest.
--
-- WHAT THIS CHANGES. The count is taken and answered by one statement: an
-- INSERT ... ON CONFLICT (ip_address, function_name) DO UPDATE that starts
-- the window again when it has passed, or adds one while the count is under
-- the limit, and RETURNS the count it wrote. Postgres locks the conflicting
-- row before it evaluates the update and its condition, so callers on the
-- same key queue on the row and each judges the count the one before it
-- wrote. A call over the limit matches no row to update and returns
-- nothing: it is refused and, as before, NOT counted, so the free scan's
-- give_back_scan_day (20261112170000) still opens exactly one slot. A row
-- whose window_start or request_count is NULL starts again rather than
-- admitting every call. The input bounds, the one-in-a-hundred sweep of
-- rows older than 1,440 minutes (20261009110000, S8-011) and the signature
-- are unchanged, so no caller changes.
--
-- SECURITY INVOKER with a fixed search_path: only the service role calls it
-- (every edge function's service client; no SQL function calls it), and the
-- service role holds every privilege on rate_limits (20261112102000). CREATE
-- OR REPLACE keeps the function's grants, so today's grantees stay as the
-- catalogue holds them; it is revoked from PUBLIC, anon and authenticated by
-- name and granted to the service role, as 20261009110000 left it.
--
-- Depends on: rate_limits (20251216002238). Safe to re-run.
-- Verify: src/test/a-burst-at-the-limit-admits-exactly-the-limit.test.ts and
-- src/test/a-day-allowance-the-limiter-sweeps-is-an-hour.test.ts run this
-- definition in pglite; the DO block below checks the catalogue and counts
-- a limit of three inside a block it undoes.

CREATE OR REPLACE FUNCTION public.check_rate_limit(p_ip text, p_function text, p_max_requests integer, p_window_minutes integer DEFAULT 60)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY INVOKER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count INT;
  v_window_cutoff TIMESTAMPTZ;
BEGIN
  -- Validate input bounds (defense-in-depth)
  IF p_max_requests < 1 OR p_max_requests > 1000 THEN
    RAISE EXCEPTION 'Invalid rate limit value';
  END IF;
  IF p_window_minutes < 1 OR p_window_minutes > 1440 THEN
    RAISE EXCEPTION 'Invalid time window value';
  END IF;
  IF p_ip IS NULL OR length(p_ip) > 45 THEN
    RAISE EXCEPTION 'Invalid IP address';
  END IF;
  IF p_function IS NULL OR length(p_function) > 100 THEN
    RAISE EXCEPTION 'Invalid function name';
  END IF;

  v_window_cutoff := NOW() - (p_window_minutes || ' minutes')::INTERVAL;

  -- Clean up periodically (1% chance per call), only rows older than the
  -- longest window any caller may pass, so no allowance is cut short.
  IF random() < 0.01 THEN
    DELETE FROM public.rate_limits WHERE window_start < NOW() - INTERVAL '1440 minutes';
  END IF;

  -- Count and judge in one statement, on the locked row: a window that has
  -- passed starts again at one, a count under the limit adds one, and a
  -- count at the limit updates nothing and returns no row.
  INSERT INTO public.rate_limits AS rl (ip_address, function_name, request_count, window_start)
  VALUES (p_ip, p_function, 1, NOW())
  ON CONFLICT (ip_address, function_name) DO UPDATE
     SET request_count = CASE
                           WHEN rl.window_start IS NULL OR rl.window_start < v_window_cutoff THEN 1
                           ELSE COALESCE(rl.request_count, 0) + 1
                         END,
         window_start = CASE
                          WHEN rl.window_start IS NULL OR rl.window_start < v_window_cutoff THEN NOW()
                          ELSE rl.window_start
                        END
   WHERE rl.window_start IS NULL
      OR rl.window_start < v_window_cutoff
      OR COALESCE(rl.request_count, 0) < p_max_requests
  RETURNING rl.request_count INTO v_count;

  RETURN FOUND;
END;
$function$;

COMMENT ON FUNCTION public.check_rate_limit(text, text, integer, integer) IS
  'One call against a per-key allowance of p_max_requests in p_window_minutes: counted and answered by a single '
  'INSERT ... ON CONFLICT DO UPDATE on the locked rate_limits row, so a burst at the limit admits exactly the limit. '
  'A refused call is not counted. Sweeps rows older than 1,440 minutes on one call in a hundred. service_role only. '
  '20261009110000, 20261207142000 (S10-081).';

REVOKE ALL ON FUNCTION public.check_rate_limit(text, text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_rate_limit(text, text, integer, integer) TO service_role;

-- ── self-check: the catalogue ───────────────────────────────────────────────
DO $check$
DECLARE
  v_fn oid := to_regprocedure('public.check_rate_limit(text,text,integer,integer)');
  v_n integer;
  v_src text;
  v_priv text;
BEGIN
  SELECT count(*) INTO v_n
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'check_rate_limit';
  IF v_fn IS NULL OR v_n <> 1 THEN
    RAISE EXCEPTION 'self-check: check_rate_limit has % overloads (want exactly the four-argument one)', v_n;
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_fn) THEN
    RAISE EXCEPTION 'self-check: check_rate_limit is SECURITY DEFINER, want INVOKER';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p, unnest(coalesce(p.proconfig, '{}'::text[])) c
                  WHERE p.oid = v_fn AND c = 'search_path=public') THEN
    RAISE EXCEPTION 'self-check: check_rate_limit has no fixed search_path';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE')
     OR has_function_privilege('anon', v_fn, 'EXECUTE')
     OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: check_rate_limit is executable by PUBLIC or a client role';
  END IF;
  IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: service_role cannot execute check_rate_limit';
  END IF;
  -- An INVOKER counts as its caller.
  FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
    IF NOT has_table_privilege('service_role', 'public.rate_limits', v_priv) THEN
      RAISE EXCEPTION 'self-check: service_role lacks % on rate_limits', v_priv;
    END IF;
  END LOOP;
  SELECT p.prosrc INTO v_src FROM pg_proc p WHERE p.oid = v_fn;
  IF position('ON CONFLICT' IN v_src) = 0 OR position('RETURNING' IN v_src) = 0 THEN
    RAISE EXCEPTION 'self-check: check_rate_limit does not count in one INSERT ... ON CONFLICT ... RETURNING';
  END IF;
  IF v_src ~* 'select\s+request_count' OR v_src ~* 'update\s+public\.rate_limits' THEN
    RAISE EXCEPTION 'self-check: check_rate_limit still reads the count before it writes it';
  END IF;
  IF position('INTERVAL ''1440 minutes''' IN v_src) = 0 THEN
    RAISE EXCEPTION 'self-check: check_rate_limit does not sweep by the longest window';
  END IF;
END
$check$;

-- ── self-check, exercised ───────────────────────────────────────────────────
-- A limit of three on a key no caller uses, inside a block that always ends
-- by raising RB000, so nothing it counts survives: three admitted, the
-- fourth refused and not counted, one slot given back opens one call, and a
-- window that has passed starts again at one.
DO $exercise$
DECLARE
  v_key constant text := 'rb-self-check-' || substr(md5(random()::text || clock_timestamp()::text), 1, 20);
  v_fn constant text := 'db-guards-self-check';
  v_got boolean[] := '{}';
  v_count integer;
  i integer;
BEGIN
  BEGIN
    FOR i IN 1..4 LOOP
      v_got := v_got || public.check_rate_limit(v_key, v_fn, 3, 60);
    END LOOP;
    IF v_got IS DISTINCT FROM ARRAY[true, true, true, false] THEN
      RAISE EXCEPTION 'self-check: a limit of 3 answered % (want three admitted, then a refusal)', v_got;
    END IF;
    SELECT request_count INTO v_count FROM public.rate_limits WHERE ip_address = v_key AND function_name = v_fn;
    IF v_count IS DISTINCT FROM 3 THEN
      RAISE EXCEPTION 'self-check: after a refused call the count is % (want 3: a refusal is not counted)', v_count;
    END IF;

    UPDATE public.rate_limits SET request_count = request_count - 1 WHERE ip_address = v_key AND function_name = v_fn;
    IF NOT public.check_rate_limit(v_key, v_fn, 3, 60) OR public.check_rate_limit(v_key, v_fn, 3, 60) THEN
      RAISE EXCEPTION 'self-check: one slot given back did not open exactly one call';
    END IF;

    UPDATE public.rate_limits SET window_start = now() - interval '61 minutes' WHERE ip_address = v_key AND function_name = v_fn;
    IF NOT public.check_rate_limit(v_key, v_fn, 3, 60) THEN
      RAISE EXCEPTION 'self-check: a window that had passed still refused';
    END IF;
    SELECT request_count INTO v_count FROM public.rate_limits WHERE ip_address = v_key AND function_name = v_fn;
    IF v_count IS DISTINCT FROM 1 THEN
      RAISE EXCEPTION 'self-check: a window that had passed restarted at % (want 1)', v_count;
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'RB000', MESSAGE = 'self-check passed; its rows are undone';
  EXCEPTION WHEN SQLSTATE 'RB000' THEN
    NULL;
  END;
END
$exercise$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-11-21, bug round of 2026-11-19, lane db-guards, S10-128).
--
-- THE WEBHOOK HEALTH TOTALS COUNT EACH EVENT ONCE (bug round of 2026-11-19,
-- lane db-guards: S10-128).
--
-- WHAT WAS WRONG. get_webhook_health (20251223224123, its only definition)
-- joined every webhook_events row in the window to a LATERAL subquery that
-- grouped the same window by event type, so each event was counted once per
-- event type: with three types in a day, total_received, the processed and
-- the failed counts all read three times the truth. Its recent_failures
-- subquery put LIMIT 5 after jsonb_agg, where it limits the one aggregated
-- row, so every failure in the window came back. /health-check shows both,
-- and check-alerts reads processing_failed / total_received as the payment
-- webhook failure rate the owner is mailed about (the rate itself survived
-- the multiplication; the counts on the page did not).
--
-- WHAT THIS CHANGES. The totals, the success rate and the average time are
-- counted over the window's webhook_events rows alone; events_by_type is
-- grouped in a subquery of its own; recent_failures takes the five newest
-- failures in a subquery before it aggregates them, newest first. Same
-- signature, same columns, same answer for an empty window (zero counts, a
-- success rate of 100, an empty object and an empty list), so the page and
-- check-alerts read it unchanged.
--
-- SECURITY INVOKER with a fixed search_path: its callers are the service
-- role (admin-ops for /health-check, check-alerts), which reads
-- webhook_events itself (20261112102000). CREATE OR REPLACE keeps the
-- function's grants, so today's grantees stay as the catalogue holds them;
-- it is revoked from PUBLIC, anon and authenticated by name, as the census
-- (20261004110000) closed it, and granted to the service role.
--
-- Depends on: webhook_events (20251223224123). Safe to re-run.
-- Verify: src/test/webhook-health-counts-an-event-once-and-lists-five-failures.test.ts
-- (pglite); the DO block below checks the catalogue and compares the totals
-- with a direct count over seeded rows inside a block it undoes.

CREATE OR REPLACE FUNCTION public.get_webhook_health(p_hours_back INTEGER DEFAULT 24)
RETURNS TABLE (
  total_received BIGINT,
  processed_successfully BIGINT,
  processing_failed BIGINT,
  success_rate NUMERIC,
  avg_processing_time_ms NUMERIC,
  events_by_type JSONB,
  recent_failures JSONB
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_since timestamptz := now() - (p_hours_back || ' hours')::interval;
BEGIN
  RETURN QUERY
  SELECT
    t.n,
    t.ok,
    t.failed,
    ROUND(CASE WHEN t.n > 0 THEN (t.ok::NUMERIC / t.n::NUMERIC) * 100 ELSE 100 END, 1),
    t.avg_ms,
    COALESCE(
      (SELECT jsonb_object_agg(b.event_type, b.cnt)
         FROM (SELECT w.event_type, COUNT(*) AS cnt
                 FROM public.webhook_events w
                WHERE w.created_at > v_since
                GROUP BY w.event_type) b),
      '{}'::jsonb
    ),
    COALESCE(
      (SELECT jsonb_agg(jsonb_build_object(
                'event_type', f.event_type,
                'error', f.processing_error,
                'created_at', f.created_at
              ) ORDER BY f.created_at DESC)
         FROM (SELECT w.event_type, w.processing_error, w.created_at
                 FROM public.webhook_events w
                WHERE w.processing_error IS NOT NULL
                  AND w.created_at > v_since
                ORDER BY w.created_at DESC
                LIMIT 5) f),
      '[]'::jsonb
    )
  FROM (
    SELECT
      COUNT(*)::BIGINT AS n,
      COUNT(*) FILTER (WHERE w.processed = true AND w.processing_error IS NULL)::BIGINT AS ok,
      COUNT(*) FILTER (WHERE w.processing_error IS NOT NULL)::BIGINT AS failed,
      ROUND(AVG(w.processing_time_ms)::NUMERIC, 0) AS avg_ms
    FROM public.webhook_events w
    WHERE w.created_at > v_since
  ) t;
END;
$$;

COMMENT ON FUNCTION public.get_webhook_health(integer) IS
  'Stripe webhook events in the last p_hours_back hours: each event counted once (received, processed without '
  'an error, failed), the success rate, the average processing time, the count per event type, and the five newest '
  'failures, newest first. Read by admin-ops for /health-check and by check-alerts. service_role only. '
  '20251223224123, 20261121144000 (S10-128).';

REVOKE ALL ON FUNCTION public.get_webhook_health(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_webhook_health(integer) TO service_role;

-- ── self-check: the catalogue ───────────────────────────────────────────────
DO $check$
DECLARE
  v_fn oid := to_regprocedure('public.get_webhook_health(integer)');
  v_n integer;
BEGIN
  SELECT count(*) INTO v_n
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'get_webhook_health';
  IF v_fn IS NULL OR v_n <> 1 THEN
    RAISE EXCEPTION 'self-check: get_webhook_health has % overloads (want exactly the one-argument one)', v_n;
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_fn) THEN
    RAISE EXCEPTION 'self-check: get_webhook_health is SECURITY DEFINER, want INVOKER';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p, unnest(coalesce(p.proconfig, '{}'::text[])) c
                  WHERE p.oid = v_fn AND c = 'search_path=public') THEN
    RAISE EXCEPTION 'self-check: get_webhook_health has no fixed search_path';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE')
     OR has_function_privilege('anon', v_fn, 'EXECUTE')
     OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: get_webhook_health is executable by PUBLIC or a client role';
  END IF;
  IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: service_role cannot execute get_webhook_health';
  END IF;
  -- An INVOKER reads as its caller.
  IF NOT has_table_privilege('service_role', 'public.webhook_events', 'SELECT') THEN
    RAISE EXCEPTION 'self-check: service_role cannot read webhook_events';
  END IF;
END
$check$;

-- ── self-check, exercised ───────────────────────────────────────────────────
-- Inside a block that always ends by raising RB000, so nothing it writes
-- survives: ten events of three types in the last minutes, seven of them
-- failed, and the answer for the last hour compared with a direct count
-- over the same window (which holds whatever real events it holds too).
DO $exercise$
DECLARE
  v_tag constant text := 'evt_self_check_health_' || replace(gen_random_uuid()::text, '-', '');
  r record;
  v_total bigint;
  v_ok bigint;
  v_failed bigint;
  v_types bigint;
  v_by_type_sum numeric;
  i integer;
BEGIN
  BEGIN
    FOR i IN 1..10 LOOP
      INSERT INTO public.webhook_events (event_type, event_id, processed, processing_error, processing_time_ms, created_at)
      VALUES (
        CASE WHEN i <= 2 THEN 'checkout.session.completed' WHEN i = 3 THEN 'charge.refunded' ELSE 'invoice.payment_failed' END,
        v_tag || '_' || i,
        i <= 3,
        CASE WHEN i > 3 THEN 'self-check failure ' || i ELSE NULL END,
        10 * i,
        now() - make_interval(secs => i));
    END LOOP;

    SELECT * INTO r FROM public.get_webhook_health(1);
    SELECT count(*),
           count(*) FILTER (WHERE processed = true AND processing_error IS NULL),
           count(*) FILTER (WHERE processing_error IS NOT NULL),
           count(DISTINCT event_type)
      INTO v_total, v_ok, v_failed, v_types
      FROM public.webhook_events
     WHERE created_at > now() - interval '1 hour';
    IF r.total_received IS DISTINCT FROM v_total OR r.processed_successfully IS DISTINCT FROM v_ok
       OR r.processing_failed IS DISTINCT FROM v_failed THEN
      RAISE EXCEPTION 'self-check: get_webhook_health answers % received, % processed, % failed; a direct count says %, %, %',
        r.total_received, r.processed_successfully, r.processing_failed, v_total, v_ok, v_failed;
    END IF;
    SELECT coalesce(sum(value::numeric), 0) INTO v_by_type_sum FROM jsonb_each_text(r.events_by_type);
    IF v_by_type_sum <> v_total OR (SELECT count(*) FROM jsonb_object_keys(r.events_by_type)) <> v_types THEN
      RAISE EXCEPTION 'self-check: events_by_type sums to % over % types (want % over %)',
        v_by_type_sum, (SELECT count(*) FROM jsonb_object_keys(r.events_by_type)), v_total, v_types;
    END IF;
    IF jsonb_array_length(r.recent_failures) <> LEAST(5, v_failed) THEN
      RAISE EXCEPTION 'self-check: recent_failures lists % (want at most five, of % failures)', jsonb_array_length(r.recent_failures), v_failed;
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'RB000', MESSAGE = 'self-check passed; its rows are undone';
  EXCEPTION WHEN SQLSTATE 'RB000' THEN
    NULL;
  END;
END
$exercise$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-11-21, bug round of 2026-11-19, lane payments-webhook, S11-080).
--
-- A 'RECEIVED' WRITE THAT LANDS LATE CANNOT UNPROCESS A WEBHOOK EVENT (bug
-- round of 2026-11-19, payments-webhook lane: S11-080).
--
-- WHAT WAS WRONG. stripe-webhook writes two rows per event through
-- log_webhook_event (20251223224123): 'received' (processed false, with the
-- event's payload) when it starts, and 'completed' (processed true, with the
-- error and the time, no payload) when it ends. The received write was sent
-- in the background, so the two raced, and the conflict arm on event_id
-- overwrote processed with whatever landed last and never wrote the payload:
--   * received landing second set processed back to false on an event the
--     handler had finished, so the event read as never handled;
--   * completed landing first inserted the row with no payload, and the
--     received write that followed could not add it.
-- A redelivery (Stripe's retry after a 500, or a duplicate send) does the
-- same whatever the webhook awaits: its received write lands on a row an
-- earlier delivery already completed.
--
-- WHAT THIS CHANGES. The conflict arm keeps what is already true:
--   processed  = the row's OR the write's (a finished event stays finished);
--   payload    = the row's, else the write's (the first payload is kept);
--   the error and the time are taken only from a write that says processed.
-- stripe-webhook 2026-11-21.1 also awaits the received write, so within one
-- delivery it always lands first.
--
-- Same single signature (an overload would answer PGRST203). It becomes
-- SECURITY INVOKER with a fixed search_path: service_role, its only caller,
-- writes webhook_events itself (the table's RLS answers service_role only).
-- Closed to PUBLIC, anon and authenticated by name; granted to service_role.
-- The table's résumé-stripping trigger (20261004150000) runs on the payload
-- either way. Apply BEFORE stripe-webhook 2026-11-21.1. Safe to re-run.

CREATE OR REPLACE FUNCTION public.log_webhook_event(
  p_event_type TEXT,
  p_event_id TEXT,
  p_payload JSONB DEFAULT NULL,
  p_processed BOOLEAN DEFAULT false,
  p_error TEXT DEFAULT NULL,
  p_time_ms INTEGER DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_id UUID;
BEGIN
  INSERT INTO public.webhook_events (event_type, event_id, payload, processed, processing_error, processing_time_ms)
  VALUES (p_event_type, p_event_id, p_payload, coalesce(p_processed, false), p_error, p_time_ms)
  ON CONFLICT (event_id) DO UPDATE SET
    processed = coalesce(webhook_events.processed, false) OR EXCLUDED.processed,
    payload = COALESCE(webhook_events.payload, EXCLUDED.payload),
    processing_error = CASE WHEN EXCLUDED.processed THEN EXCLUDED.processing_error ELSE webhook_events.processing_error END,
    processing_time_ms = CASE WHEN EXCLUDED.processed THEN EXCLUDED.processing_time_ms ELSE webhook_events.processing_time_ms END
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.log_webhook_event(text, text, jsonb, boolean, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.log_webhook_event(text, text, jsonb, boolean, text, integer) TO service_role;

COMMENT ON FUNCTION public.log_webhook_event(text, text, jsonb, boolean, text, integer) IS
  'Records one Stripe event by its id: a received write (processed false, with the payload) and a completion write '
  '(processed true, with the error and the time). Whatever order they land in, a processed event stays processed and '
  'the first payload is kept. Called by stripe-webhook. service_role only. 20251223224123, 20261121121000.';

-- ── self-check: the catalogue ───────────────────────────────────────────────
DO $$
DECLARE
  v_fn oid := to_regprocedure('public.log_webhook_event(text,text,jsonb,boolean,text,integer)');
  v_n integer;
  v_priv text;
BEGIN
  SELECT count(*) INTO v_n
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'log_webhook_event';
  IF v_fn IS NULL OR v_n <> 1 THEN
    RAISE EXCEPTION 'self-check: log_webhook_event has % overloads (want exactly the one six-argument signature)', v_n;
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_fn) THEN
    RAISE EXCEPTION 'self-check: log_webhook_event is SECURITY DEFINER, want INVOKER';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p, unnest(coalesce(p.proconfig, '{}'::text[])) c
                  WHERE p.oid = v_fn AND c = 'search_path=public') THEN
    RAISE EXCEPTION 'self-check: log_webhook_event has no fixed search_path';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: PUBLIC can execute log_webhook_event';
  END IF;
  IF has_function_privilege('anon', v_fn, 'EXECUTE') OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: log_webhook_event is executable by a client role';
  END IF;
  IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: service_role cannot execute log_webhook_event';
  END IF;
  -- An INVOKER writes as its caller.
  FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE'] LOOP
    IF NOT has_table_privilege('service_role', 'public.webhook_events', v_priv) THEN
      RAISE EXCEPTION 'self-check: service_role lacks % on webhook_events', v_priv;
    END IF;
  END LOOP;
  -- The payload trigger calls the stripper as the same caller.
  IF to_regprocedure('public.strip_resume_keys(jsonb)') IS NOT NULL
     AND NOT has_function_privilege('service_role', to_regprocedure('public.strip_resume_keys(jsonb)'), 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: service_role cannot execute strip_resume_keys, which the webhook_events trigger runs as the caller';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_proc p
     WHERE p.oid = v_fn AND p.prosrc LIKE '%OR EXCLUDED.processed%' AND p.prosrc LIKE '%COALESCE(webhook_events.payload, EXCLUDED.payload)%'
  ) THEN
    RAISE EXCEPTION 'self-check: log_webhook_event''s conflict arm does not keep processed and the payload';
  END IF;
END $$;

-- ── self-check, exercised ───────────────────────────────────────────────────
-- Inside a block that always ends by raising RB000, so nothing it writes
-- survives: a completion lands first, then the received write; then a second
-- event's received write lands on its own completion.
DO $$
DECLARE
  v_evt constant text := 'evt_self_check_late_received_' || replace(gen_random_uuid()::text, '-', '');
  v_evt2 constant text := v_evt || '_b';
  r record;
BEGIN
  BEGIN
    PERFORM public.log_webhook_event('charge.refunded', v_evt, NULL, true, NULL, 42);
    PERFORM public.log_webhook_event('charge.refunded', v_evt, '{"id":"ch_self_check"}'::jsonb, false, NULL, NULL);
    SELECT processed, payload, processing_time_ms INTO r FROM public.webhook_events WHERE event_id = v_evt;
    IF r.processed IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'self-check: a received write landing after the completion set processed to %', r.processed;
    END IF;
    IF r.payload IS NULL OR r.payload->>'id' IS DISTINCT FROM 'ch_self_check' THEN
      RAISE EXCEPTION 'self-check: the late received write''s payload was not kept';
    END IF;
    IF r.processing_time_ms IS DISTINCT FROM 42 THEN
      RAISE EXCEPTION 'self-check: the late received write overwrote the completion''s time (%)', r.processing_time_ms;
    END IF;

    PERFORM public.log_webhook_event('invoice.paid', v_evt2, '{"id":"in_first"}'::jsonb, false, NULL, NULL);
    PERFORM public.log_webhook_event('invoice.paid', v_evt2, NULL, true, 'boom', 7);
    PERFORM public.log_webhook_event('invoice.paid', v_evt2, '{"id":"in_second"}'::jsonb, false, NULL, NULL);
    SELECT processed, payload, processing_error INTO r FROM public.webhook_events WHERE event_id = v_evt2;
    IF r.processed IS DISTINCT FROM true OR r.payload->>'id' IS DISTINCT FROM 'in_first' OR r.processing_error IS DISTINCT FROM 'boom' THEN
      RAISE EXCEPTION 'self-check: a redelivery''s received write changed a completed event (processed %, payload %, error %)',
        r.processed, r.payload->>'id', r.processing_error;
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'RB000', MESSAGE = 'self-check passed; its rows are rolled back';
  EXCEPTION WHEN SQLSTATE 'RB000' THEN
    NULL;
  END;
END $$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2027-01-01, fix/0101-debug-d8-database, full debug round D8).
--
-- A REVOKED KEY IS TOLD IT IS REVOKED, NOT TO WAIT A MINUTE (full debug round
-- D8, 2027-01-01; finding D6-08, handed on by round D6).
--
-- WHAT WAS WRONG. public.api_key_check (last defined in 20261103110000)
-- counted the key's minute bucket first and checked revoked_at second. A
-- revoked key that kept calling past its per-minute limit (an agent loop, a
-- leaked key being abused) was answered 'rate_limited'. public-api and
-- agent-mcp turn that into 429 with Retry-After 60, which tells the caller to
-- wait and try again, not that the key is dead ('revoked', 403, mint a new
-- key). It also kept writing api_rate rows for a key that can do nothing.
--
-- WHAT THIS CHANGES. The revoked check moves to straight after the key
-- lookup, before the pass overlay and both buckets, so a revoked key writes
-- nothing and is always answered 'revoked'. Its row states the key's own
-- tier and per-minute limit with 0 used and quota_used 0: the pair the
-- callers already print for a revoked refusal. Everything else is
-- 20261103110000's body verbatim: the same signature and OUT columns, the
-- overlay, the two buckets, the lazy close and the activation rule.
--
-- ABSENT-TOLERANT. No edge function changes. Until this file applies, a
-- revoked key over its minute still reads 429, as before.
--
-- CREATE OR REPLACE: the return type is unchanged, so grants survive; they
-- are restated. Safe to re-run. Touches nothing window-90 W3
-- (20270101100000, 20270101101000) touches, so it applies before or after
-- them. Verify:
-- src/test/debug-d8-0101/a-revoked-key-is-told-it-is-revoked-whatever-its-minute.test.ts
-- runs this definition in pglite from Supabase's default grants; the DO block
-- at the end checks the catalogue and the order in the body.

CREATE OR REPLACE FUNCTION public.api_key_check(
  p_key_hash text,
  p_endpoint text
)
RETURNS TABLE (
  is_allowed boolean,
  deny_reason text,
  api_key_id uuid,
  key_tier text,
  rate_limit integer,
  rate_used integer,
  quota_limit integer,
  quota_used integer,
  pass_ends_at timestamptz,
  pass_apps_left integer
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '5s'
AS $$
DECLARE
  k RECORD;
  v_minute timestamptz := date_trunc('minute', now());
  v_day date := (now() AT TIME ZONE 'utc')::date;
  v_rate integer;
  v_day_used integer;
  v_mcp boolean;
  v_pass_id uuid;
  v_pass_ends timestamptz;
  v_pass_left integer;
  v_pass_rate integer;
  v_pass_quota integer;
  v_started timestamptz;
  v_rate_limit integer;
  v_quota_limit integer;
  v_tier text;
BEGIN
  SELECT ak.id, ak.tier, ak.rate_per_min, ak.daily_quota, ak.revoked_at, ak.user_id
    INTO k
  FROM public.api_keys ak
  WHERE ak.key_hash = p_key_hash;

  IF k.id IS NULL THEN
    RETURN QUERY SELECT false, 'unknown_key', NULL::uuid, NULL::text, 0, 0, 0, 0, NULL::timestamptz, NULL::integer; RETURN;
  END IF;

  -- A REVOKED KEY IS TOLD IT IS REVOKED, whatever its minute (full debug D8,
  -- 2027-01-01; D6-08). This check ran after the minute bucket, so a revoked
  -- key calling more than its per-minute limit was answered rate_limited
  -- (429 with Retry-After 60: wait and try again) instead of revoked (403:
  -- mint a new key), and every refused call still wrote an api_rate row.
  -- Now it is the first answer after the lookup: nothing is written for a
  -- revoked key (no minute, no day, no pass close), and the pair it states is
  -- the key's own per-minute limit with 0 used.
  IF k.revoked_at IS NOT NULL THEN
    RETURN QUERY SELECT false, 'revoked', k.id, k.tier, k.rate_per_min, 0, k.daily_quota, 0, NULL::timestamptz, NULL::integer; RETURN;
  END IF;

  -- THE OVERLAY, READS ONLY. An account-linked key on an /mcp/ endpoint
  -- looks for its user's open pass after closing any that has run out.
  v_mcp := p_endpoint LIKE '/mcp/%';
  IF k.user_id IS NOT NULL AND v_mcp THEN
    UPDATE public.agent_passes ap
       SET closed_at = now(),
           close_reason = CASE WHEN ap.activated_at IS NULL THEN 'shelf_expired' ELSE 'session_ended' END
     WHERE ap.user_id = k.user_id
       AND ap.closed_at IS NULL
       AND coalesce(ap.expires_at, ap.shelf_expires_at) <= now();

    SELECT ap.id, ap.expires_at, ap.applications_total - ap.applications_used, ap.rate_per_min, ap.daily_quota
      INTO v_pass_id, v_pass_ends, v_pass_left, v_pass_rate, v_pass_quota
      FROM public.agent_passes ap
     WHERE ap.user_id = k.user_id
       AND ap.closed_at IS NULL
       AND (ap.activated_at IS NULL OR ap.expires_at > now());
  END IF;
  v_rate_limit  := CASE WHEN v_pass_id IS NOT NULL THEN v_pass_rate  ELSE k.rate_per_min END;
  v_quota_limit := CASE WHEN v_pass_id IS NOT NULL THEN v_pass_quota ELSE k.daily_quota  END;
  v_tier        := CASE WHEN v_pass_id IS NOT NULL THEN 'pass'       ELSE k.tier         END;

  -- THE MINUTE BUCKET IS COUNTED BEFORE THE RATE AND QUOTA REFUSALS.
  -- Counted and then refused, which is the stance the day bucket already
  -- takes: hammering past a limit must not buy a cheaper minute.
  INSERT INTO public.api_rate AS r (key_id, minute, calls) VALUES (k.id, v_minute, 1)
  ON CONFLICT (key_id, minute) DO UPDATE SET calls = r.calls + 1
  RETURNING r.calls INTO v_rate;

  IF v_rate > v_rate_limit THEN
    RETURN QUERY SELECT false, 'rate_limited', k.id, v_tier, v_rate_limit, v_rate, v_quota_limit, 0, v_pass_ends, v_pass_left; RETURN;
  END IF;

  -- The increment IS the read, for the day exactly as for the minute.
  INSERT INTO public.api_quota AS q (key_id, day, calls) VALUES (k.id, v_day, 1)
  ON CONFLICT (key_id, day) DO UPDATE SET calls = q.calls + 1
  RETURNING q.calls INTO v_day_used;

  IF v_day_used > v_quota_limit THEN
    RETURN QUERY SELECT false, 'quota_exceeded', k.id, v_tier, v_rate_limit, v_rate, v_quota_limit, v_day_used, v_pass_ends, v_pass_left; RETURN;
  END IF;

  -- Per-endpoint metering, unchanged. This is what an invoice is built from;
  -- it is not what the limit is enforced with.
  INSERT INTO public.api_usage AS u (key_id, day, endpoint, calls) VALUES (k.id, v_day, p_endpoint, 1)
  ON CONFLICT (key_id, day, endpoint) DO UPDATE SET calls = u.calls + 1;

  UPDATE public.api_keys ak SET last_used_at = now() WHERE ak.id = k.id;

  -- ACTIVATION: one statement, on the allowed path, beside the last_used_at
  -- stamp. The clock length is the row's own session_hours. A pass already
  -- activated matches no row and v_started stays NULL. Only the call the
  -- pass was sold for starts it: a search, a job read, a fit, the key's
  -- status and a resource read are all looking, and looking must not start
  -- a paid clock (20261103110000; that tool is retired, so nothing does).
  IF v_pass_id IS NOT NULL AND p_endpoint <> '/mcp/key_status'
     AND p_endpoint NOT LIKE '/mcp/resource/%'
     AND p_endpoint = '/mcp/request_application' THEN
    UPDATE public.agent_passes ap
       SET activated_at = now(),
           expires_at = now() + make_interval(hours => ap.session_hours)
     WHERE ap.id = v_pass_id AND ap.activated_at IS NULL
    RETURNING ap.expires_at INTO v_started;
    IF v_started IS NOT NULL THEN
      v_pass_ends := v_started;
    END IF;
  END IF;

  DELETE FROM public.api_rate r WHERE r.minute < now() - interval '10 minutes';

  RETURN QUERY SELECT true, 'ok', k.id, v_tier, v_rate_limit, v_rate, v_quota_limit, v_day_used, v_pass_ends, v_pass_left;
END;
$$;

-- SERVICE ROLE ONLY, restated.
REVOKE ALL ON FUNCTION public.api_key_check(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.api_key_check(text, text) TO service_role;

-- The end state: one function of this name, a definer with a fixed
-- search_path, closed to the client roles, whose revoked answer comes before
-- its first write, and whose activation still names the pass's own tool.
DO $$
DECLARE
  n integer;
  f text := 'public.api_key_check(text,text)';
  v_def boolean;
  v_cfg text[];
  v_src text;
  v_revoked integer;
BEGIN
  SELECT count(*) INTO n FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'api_key_check';
  IF n <> 1 THEN RAISE EXCEPTION 'api_key_check must be exactly one function, found %', n; END IF;
  SELECT p.prosecdef, p.proconfig, p.prosrc INTO v_def, v_cfg, v_src FROM pg_proc p WHERE p.oid = f::regprocedure;
  IF NOT coalesce(v_def, false) OR v_cfg IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(v_cfg) c WHERE c LIKE 'search_path=%') THEN
    RAISE EXCEPTION '% is not a definer with a fixed search_path', f;
  END IF;
  IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE') THEN
    RAISE EXCEPTION '% is executable by a client role', f;
  END IF;
  v_revoked := position('IF k.revoked_at IS NOT NULL THEN' IN v_src);
  IF v_revoked = 0
     OR v_revoked > position('UPDATE public.agent_passes' IN v_src)
     OR v_revoked > position('INSERT INTO public.api_rate' IN v_src)
     OR v_revoked > position('INSERT INTO public.api_quota' IN v_src) THEN
    RAISE EXCEPTION 'api_key_check does not answer a revoked key before its first write';
  END IF;
  IF position('p_endpoint = ''/mcp/request_application''' IN v_src) = 0 THEN
    RAISE EXCEPTION 'api_key_check starts a pass on calls other than the tool it was sold for';
  END IF;
END $$;

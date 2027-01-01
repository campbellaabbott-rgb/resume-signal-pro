-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-12-27, fix/1227-admin-lockout).
--
-- THE ADMIN LOCKOUT (owner yes 2026-12-27, fix/1227-admin-lockout).
--
-- The owner's dashboards open with a short password (ADMIN_DASHBOARD_PASSWORD)
-- or the long ADMIN_API_KEY, and nothing limited wrong guesses. Now 5 wrong
-- tries from one address within 15 minutes refuse that address for 15 minutes,
-- the right password included. The edge functions ask through
-- _shared/admin-key.ts adminKeyRefusal, with the service role only.
--
-- One row per address, keyed by a sha-256 hash of a prefixed address (never
-- the raw address). Rows age out on write: any call deletes rows whose window
-- and lock both ended more than a day ago.

CREATE TABLE IF NOT EXISTS public.admin_key_attempts (
  address_hash text PRIMARY KEY CHECK (address_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz NOT NULL DEFAULT now(),
  failures integer NOT NULL DEFAULT 0,
  locked_until timestamptz
);

ALTER TABLE public.admin_key_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_key_attempts FROM PUBLIC;
REVOKE ALL ON TABLE public.admin_key_attempts FROM anon;
REVOKE ALL ON TABLE public.admin_key_attempts FROM authenticated;

-- Records one try and answers whether the address is refused (true = locked).
-- p_ok = the right password: refused while locked, otherwise the count clears.
-- p_ok = false: counted; the 5th failure in the window locks for 15 minutes.
CREATE OR REPLACE FUNCTION public.admin_key_attempt(p_address_hash text, p_ok boolean)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row public.admin_key_attempts;
BEGIN
  IF p_address_hash IS NULL OR p_address_hash !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'admin_key_attempt: not an address hash';
  END IF;

  DELETE FROM public.admin_key_attempts
   WHERE window_start < now() - interval '1 day'
     AND (locked_until IS NULL OR locked_until < now() - interval '1 day');

  SELECT * INTO v_row FROM public.admin_key_attempts
   WHERE address_hash = p_address_hash FOR UPDATE;
  IF FOUND AND v_row.locked_until > now() THEN
    RETURN true;
  END IF;

  IF p_ok THEN
    DELETE FROM public.admin_key_attempts WHERE address_hash = p_address_hash;
    RETURN false;
  END IF;

  INSERT INTO public.admin_key_attempts AS a (address_hash, window_start, failures, locked_until)
  VALUES (p_address_hash, now(), 1, NULL)
  ON CONFLICT (address_hash) DO UPDATE SET
    failures = CASE
      WHEN a.locked_until IS NOT NULL OR a.window_start < now() - interval '15 minutes' THEN 1
      ELSE a.failures + 1 END,
    window_start = CASE
      WHEN a.locked_until IS NOT NULL OR a.window_start < now() - interval '15 minutes' THEN now()
      ELSE a.window_start END,
    locked_until = NULL
  RETURNING * INTO v_row;

  IF v_row.failures >= 5 THEN
    UPDATE public.admin_key_attempts
       SET locked_until = now() + interval '15 minutes'
     WHERE address_hash = p_address_hash;
    RETURN true;
  END IF;
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_key_attempt(text, boolean) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_key_attempt(text, boolean) FROM anon;
REVOKE ALL ON FUNCTION public.admin_key_attempt(text, boolean) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.admin_key_attempt(text, boolean) TO service_role;

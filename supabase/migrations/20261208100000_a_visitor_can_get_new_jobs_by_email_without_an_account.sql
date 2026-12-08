-- A VISITOR CAN GET NEW JOBS BY EMAIL WITHOUT AN ACCOUNT (owner, 2026-12-06:
-- "we need to have a really good plg motion").
--
-- The weekly saved-search digest (send-search-digest) reaches only signed-in
-- users who saved a search. A person who lands on /jobs, a field page or a
-- company page from search had no way to hear about new openings without
-- making an account first, so almost all of them left for good. A job alert
-- is that watch with an email address in place of an account:
--
--   * written only by the job-alerts function (service role), never by a
--     browser: RLS on, every grant revoked from anon and authenticated;
--   * pending until the address confirms it (double opt-in): a pending row is
--     never mailed anything but its one confirmation;
--   * at most one live alert per address and search (alert_key);
--   * the visitor's IP is kept only as a keyed hash (ip_hash), to rate-limit
--     sign-ups, as the affiliate click log does;
--   * job_alert_sent remembers the postings an alert already mailed, 30 days,
--     so a re-dated posting is not mailed twice (search_digest_sent's rule);
--   * job_alert_claim_batch hands the sender due alerts already stamped,
--     FOR UPDATE SKIP LOCKED, so two runs never mail one alert twice.

CREATE TABLE IF NOT EXISTS public.job_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(email) AND email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' AND length(email) <= 254),
  params jsonb NOT NULL DEFAULT '{}'::jsonb,
  alert_key text NOT NULL CHECK (length(alert_key) BETWEEN 1 AND 600),
  label text NOT NULL CHECK (length(label) BETWEEN 1 AND 120),
  page text CHECK (page IS NULL OR length(page) <= 300),
  locale text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
  confirm_token_hash text,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  confirm_sent_at timestamptz,
  confirmed_at timestamptz,
  unsubscribed_at timestamptz,
  last_sent_at timestamptz,
  last_attempted_at timestamptz
);

-- One live alert per address and search; an unsubscribed one can be renewed.
CREATE UNIQUE INDEX IF NOT EXISTS job_alerts_one_live_per_search
  ON public.job_alerts (email, alert_key) WHERE status <> 'unsubscribed';
CREATE INDEX IF NOT EXISTS job_alerts_due ON public.job_alerts (last_sent_at NULLS FIRST) WHERE status = 'confirmed';
CREATE INDEX IF NOT EXISTS job_alerts_ip_recent ON public.job_alerts (ip_hash, created_at);

ALTER TABLE public.job_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.job_alerts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.job_alerts TO service_role;

CREATE TABLE IF NOT EXISTS public.job_alert_sent (
  alert_id uuid NOT NULL REFERENCES public.job_alerts(id) ON DELETE CASCADE,
  posting_id text NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (alert_id, posting_id)
);
ALTER TABLE public.job_alert_sent ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.job_alert_sent FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.job_alert_sent TO service_role;

-- The sender's claim: confirmed alerts not mailed in six and a half days and
-- not attempted in the last six hours, oldest first, stamped in the statement
-- that chooses them. It returns the stamps they had, so a failed send can give
-- the claim back with its "new since" window intact.
CREATE OR REPLACE FUNCTION public.job_alert_claim_batch(p_limit integer)
RETURNS TABLE (ja_id uuid, ja_email text, ja_params jsonb, ja_label text, ja_locale text, ja_prev_sent_at timestamptz, ja_confirmed_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH due AS (
    SELECT a.id, a.last_sent_at AS prev
      FROM public.job_alerts a
     WHERE a.status = 'confirmed'
       AND (a.last_sent_at IS NULL OR a.last_sent_at < now() - interval '6 days 12 hours')
       AND (a.last_attempted_at IS NULL OR a.last_attempted_at < now() - interval '6 hours')
     ORDER BY a.last_sent_at NULLS FIRST, a.created_at
     LIMIT greatest(0, least(coalesce(p_limit, 0), 100))
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.job_alerts a
     SET last_attempted_at = now(), last_sent_at = now()
    FROM due
   WHERE a.id = due.id
  RETURNING a.id, a.email, a.params, a.label, a.locale, due.prev, a.confirmed_at;
END;
$$;
REVOKE ALL ON FUNCTION public.job_alert_claim_batch(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.job_alert_claim_batch(integer) TO service_role;

-- Sent records older than 30 days are of no further use.
CREATE OR REPLACE FUNCTION public.job_alert_prune_sent()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH gone AS (DELETE FROM public.job_alert_sent WHERE sent_at < now() - interval '30 days' RETURNING 1)
  SELECT count(*)::integer FROM gone;
$$;
REVOKE ALL ON FUNCTION public.job_alert_prune_sent() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.job_alert_prune_sent() TO service_role;

COMMENT ON TABLE public.job_alerts IS 'Email-only job alerts (no account): double opt-in, written only by the job-alerts function. The IP is kept only as a keyed hash, to rate-limit sign-ups.';

-- The weekly send, on the same vault-held cron key as the saved-search digest,
-- an hour after it. Pending alerts are never mailed by it.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    RAISE NOTICE 'pg_cron is not installed here; job alerts were not scheduled';
    RETURN;
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'job-alerts') THEN
    PERFORM cron.unschedule('job-alerts');
  END IF;
  PERFORM cron.schedule('job-alerts', '23 15 * * *', format($job$
    SELECT net.http_post(
      url := %L,
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-email-cron', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'email_cron_key' LIMIT 1)
      ),
      body := '{"action":"send"}'::jsonb
    )
    WHERE EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'email_cron_key');
    $job$, 'https://bwhdazbotpblihdxcmho.supabase.co/functions/v1/job-alerts'));
END $$;

-- lovable-cron-fallback-reviewed: no cron; this file creates or changes no cron schedule, the job-alerts send keeps the scheduler entry of 20261208100100 (reviewed 2026-12-13).
--
-- JOB ALERTS COME ON ANY DAY NEW ROLES MATCH (owner, 2026-12-12: "send them
-- email notifications to their emails once we add roles like they identified").
--
-- 20261208100000 claimed a confirmed alert once six and a half days had passed
-- since its last mail: a weekly alert. The scheduler already runs the send once
-- a day (20261208100100, 15:23 UTC), and the send already mails nothing when
-- no new posting matches, so an alert is now due twenty hours after its last
-- claim: one email on a day the board added matching roles, none on a day it
-- did not. The other conditions are unchanged: confirmed only, not attempted
-- in the last six hours, oldest first, stamped in the statement that chooses
-- them, and the prior stamp returned so a failed send can hand the claim back.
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
       AND (a.last_sent_at IS NULL OR a.last_sent_at < now() - interval '20 hours')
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

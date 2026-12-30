-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none. It re-issues the two mail claims the existing schedules already call (reviewed 2026-12-30, feat/1230-accounts-r4, accounts and tools round 4).
--
-- A SAVED SEARCH AND AN EMAIL ALERT CAN PAUSE AND CHOOSE THEIR RHYTHM
-- (accounts-tools round 4; audit F5 and F6; owner 2026-12-29: "keep upgrading
-- our accounts and our existing tools ... add new features").
--
-- WHAT WAS MISSING.
--   * A saved search's email could only be on or off. People who are busy for
--     two weeks switch it off and forget it, and the loop that brings them
--     back is gone. There was no pause that ends by itself.
--   * An email-only job alert (job_alerts, 20261208100000) mails on any day new
--     roles match (20261212100000). It had no weekly rhythm and no pause, and
--     its owner could only stop it from a link in one of its mails. The account
--     page now lists the alerts under the member's PROVEN address
--     (account-settings, which writes them with the service role) with pause,
--     daily or weekly, rename and stop.
--   * A resent confirmation overwrote the first mail's token, so a person who
--     pressed the first link (the second went to spam) was told the link was
--     not valid (audit M8). The previous token's hash is kept beside the new
--     one, so either link confirms; both are cleared on confirm and stop.
--
-- WHAT THIS CHANGES.
--   1. public.user_job_searches gains digest_paused_until (timestamptz,
--      nullable). authenticated may INSERT and UPDATE it, beside the eight
--      columns of 20261112162000 (it is the member's own choice about their
--      own row; the owner policy "user_job_searches_own" scopes every write).
--      The digest's bookkeeping columns stay unwritable.
--   2. public.job_alerts gains paused_until (timestamptz, nullable), cadence
--      (text, 'daily' or 'weekly', default 'daily': every existing alert keeps
--      the rhythm 20261212100000 gave it) and confirm_token_hash_prev. The
--      table stays service-role only (RLS on, nothing granted to anon or
--      authenticated; the revoke is repeated here).
--   3. search_digest_claim_batch, re-issued from its newest definition
--      (20261009144000) with ONE added condition: a search whose pause has not
--      ended is not due. Same signature, same order, same stamps, same
--      service-role grant.
--   4. job_alert_claim_batch, re-issued from its newest definition
--      (20261212100000) with two changes: a paused alert is not due, and a
--      weekly alert is due six and a half days after its last claim (the
--      rhythm 20261208100000 first gave every alert). Same signature, same
--      grant.
--
-- MAIL. Both claims can only hand out FEWER rows than before (a paused row or
-- a weekly row inside its week is skipped); no row becomes due that was not.
-- No function, no trigger, no cron and no backfill is added. When a pause
-- ends, the next run's "new since" window starts at the last mail, as it
-- would after any quiet spell.
--
-- Safe to re-run. The DO block at the end raises if any of it did not take.

SET LOCAL statement_timeout = '2min';

-- 1. Saved searches
ALTER TABLE public.user_job_searches ADD COLUMN IF NOT EXISTS digest_paused_until timestamptz;
COMMENT ON COLUMN public.user_job_searches.digest_paused_until IS
  'The member paused this search''s email until then (accounts round 4). search_digest_claim_batch skips it until the moment passes; NULL means not paused.';
GRANT INSERT (digest_paused_until) ON public.user_job_searches TO authenticated;
GRANT UPDATE (digest_paused_until) ON public.user_job_searches TO authenticated;
REVOKE INSERT, UPDATE ON public.user_job_searches FROM PUBLIC, anon;

-- 2. Email-only job alerts
ALTER TABLE public.job_alerts ADD COLUMN IF NOT EXISTS paused_until timestamptz;
ALTER TABLE public.job_alerts ADD COLUMN IF NOT EXISTS cadence text NOT NULL DEFAULT 'daily';
ALTER TABLE public.job_alerts ADD COLUMN IF NOT EXISTS confirm_token_hash_prev text;
DO $c$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'job_alerts_cadence_known' AND conrelid = 'public.job_alerts'::regclass) THEN
    ALTER TABLE public.job_alerts ADD CONSTRAINT job_alerts_cadence_known CHECK (cadence IN ('daily', 'weekly'));
  END IF;
END
$c$;
COMMENT ON COLUMN public.job_alerts.paused_until IS
  'Paused by its owner from the account page until then (accounts round 4); job_alert_claim_batch skips it until the moment passes.';
COMMENT ON COLUMN public.job_alerts.cadence IS
  'daily (due 20 hours after its last claim, 20261212100000) or weekly (six and a half days). Set from the account page.';
COMMENT ON COLUMN public.job_alerts.confirm_token_hash_prev IS
  'The hash of the confirmation token mailed before the newest one, so the first mail''s link still confirms after a resend (audit M8). Cleared on confirm and on stop.';
ALTER TABLE public.job_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.job_alerts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.job_alerts TO service_role;

-- 3. The saved-search claim (20261009144000, plus the pause)
CREATE OR REPLACE FUNCTION public.search_digest_claim_batch(p_limit integer)
RETURNS TABLE (
  sd_id uuid,
  sd_user_id uuid,
  sd_name text,
  sd_params jsonb,
  sd_prev_sent_at timestamptz,
  sd_fit_threshold integer,
  sd_cadence text,
  sd_prev_attempted_at timestamptz
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '30s'
AS $$
  WITH due AS (
    SELECT s.id AS d_id, s.digest_last_sent_at AS d_prev, s.digest_attempted_at AS d_prev_attempted
      FROM public.user_job_searches s
     WHERE s.digest_opt_in = true
       AND (s.digest_paused_until IS NULL OR s.digest_paused_until <= now())
       AND (s.digest_last_sent_at IS NULL
            OR s.digest_last_sent_at < now() - CASE WHEN s.digest_cadence = 'daily'
                                                    THEN interval '20 hours' ELSE interval '6 days' END)
     ORDER BY s.digest_attempted_at ASC NULLS FIRST, s.digest_last_sent_at ASC NULLS FIRST, s.id
     LIMIT least(greatest(coalesce(p_limit, 0), 1), 400)
     FOR UPDATE OF s SKIP LOCKED
  )
  , claimed AS (
    UPDATE public.user_job_searches m
       SET digest_last_sent_at = now(),
           digest_attempted_at = now()
      FROM due
     WHERE m.id = due.d_id
    RETURNING m.id, m.user_id, m.name, m.params, due.d_prev, m.fit_threshold, m.digest_cadence, due.d_prev_attempted
  )
  -- In the order they were chosen: the digest works its rows in the order it
  -- receives them, and an UPDATE returns them in whatever order it wrote them.
  SELECT c.id, c.user_id, c.name, c.params, c.d_prev, c.fit_threshold, c.digest_cadence, c.d_prev_attempted
    FROM claimed c
   ORDER BY c.d_prev_attempted ASC NULLS FIRST, c.d_prev ASC NULLS FIRST, c.id;
$$;
COMMENT ON FUNCTION public.search_digest_claim_batch(integer) IS
  'Claims up to p_limit due saved-search digests (never-attempted first, then the longest since attempted, then the oldest window), skipping a search its owner paused, stamping the window and the attempt in the same statement; returns the previous stamps for a give-back. service_role only.';
REVOKE ALL ON FUNCTION public.search_digest_claim_batch(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_digest_claim_batch(integer) TO service_role;

-- 4. The email-alert claim (20261212100000, plus the pause and the weekly rhythm)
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
       AND (a.paused_until IS NULL OR a.paused_until <= now())
       AND (a.last_sent_at IS NULL
            OR a.last_sent_at < now() - CASE WHEN a.cadence = 'weekly'
                                             THEN interval '6 days 12 hours' ELSE interval '20 hours' END)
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

NOTIFY pgrst, 'reload schema';

DO $verify$
DECLARE
  v_bad text[] := ARRAY[]::text[];
  v_search regprocedure := to_regprocedure('public.search_digest_claim_batch(integer)');
  v_alert regprocedure := to_regprocedure('public.job_alert_claim_batch(integer)');
  v_fn regprocedure;
  v_col text;
BEGIN
  IF v_search IS NULL OR v_alert IS NULL THEN
    RAISE EXCEPTION 'a mail claim does not exist after this file';
  END IF;
  FOREACH v_col IN ARRAY ARRAY['user_id', 'name', 'params', 'digest_opt_in', 'fit_threshold', 'digest_cadence', 'locale', 'last_seen_at', 'digest_paused_until'] LOOP
    IF NOT has_column_privilege('authenticated', 'public.user_job_searches', v_col, 'UPDATE') THEN
      v_bad := v_bad || ('authenticated cannot write ' || v_col);
    END IF;
  END LOOP;
  FOREACH v_col IN ARRAY ARRAY['id', 'created_at', 'digest_last_sent_at', 'digest_attempted_at'] LOOP
    IF has_column_privilege('authenticated', 'public.user_job_searches', v_col, 'UPDATE')
       OR has_column_privilege('authenticated', 'public.user_job_searches', v_col, 'INSERT') THEN
      v_bad := v_bad || ('authenticated can write ' || v_col);
    END IF;
  END LOOP;
  IF has_table_privilege('authenticated', 'public.user_job_searches', 'UPDATE')
     OR has_column_privilege('anon', 'public.user_job_searches', 'digest_paused_until', 'UPDATE') THEN
    v_bad := v_bad || 'a whole-row or anon write is open on user_job_searches'::text;
  END IF;
  IF has_table_privilege('anon', 'public.job_alerts', 'SELECT') OR has_table_privilege('authenticated', 'public.job_alerts', 'SELECT')
     OR has_table_privilege('anon', 'public.job_alerts', 'UPDATE') OR has_table_privilege('authenticated', 'public.job_alerts', 'UPDATE') THEN
    v_bad := v_bad || 'job_alerts is open to a client role'::text;
  END IF;
  FOREACH v_fn IN ARRAY ARRAY[v_search, v_alert] LOOP
    IF has_function_privilege('anon', v_fn, 'EXECUTE')
       OR has_function_privilege('authenticated', v_fn, 'EXECUTE')
       OR NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
      v_bad := v_bad || format('%s is not service-role only', v_fn);
    END IF;
  END LOOP;
  IF position('digest_paused_until' in pg_get_functiondef(v_search)) = 0
     OR position('ORDER BY s.digest_attempted_at ASC NULLS FIRST' in pg_get_functiondef(v_search)) = 0 THEN
    v_bad := v_bad || 'the saved-search claim does not skip a paused search or lost its order'::text;
  END IF;
  IF position('paused_until' in pg_get_functiondef(v_alert)) = 0 OR position('weekly' in pg_get_functiondef(v_alert)) = 0 THEN
    v_bad := v_bad || 'the email-alert claim does not skip a paused alert or keep the weekly rhythm'::text;
  END IF;
  IF cardinality(v_bad) > 0 THEN
    RAISE EXCEPTION 'round 4 pause self-check failed: %', array_to_string(v_bad, ' | ');
  END IF;
  RAISE NOTICE 'a saved search and an email alert can pause, and an email alert can be weekly';
END
$verify$;

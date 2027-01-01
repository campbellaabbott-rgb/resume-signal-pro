-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-12-31, fix/1231-debug-d3-accounts, full debug round D3).
--
-- A DELETED ACCOUNT TAKES THE JOB ALERTS ITS PROVEN ADDRESS SET UP (full
-- debug round D3, 2026-12-31).
--
-- WHAT WAS WRONG. The Privacy page says an account's "saved searches and
-- alerts" are kept until the account is deleted and that deleting it "erases
-- them all". An alert by email (job_alerts, 20261208100000) is keyed by the
-- address, not the user id, so it has no foreign key to auth.users, and
-- account_erase_personal_data (newest body 20261229100000) never named the
-- table. Deleting an account left every alert its address had set up, the
-- address and the searches with it, for good. The do-not-mail entry the
-- eraser adds stopped the mail, so nothing told anyone the rows were there.
-- get-account-data already exports these rows for a proven address, as
-- "what deleting the account removes".
--
-- WHAT THIS CHANGES. account_erase_personal_data (same signature, still a
-- definer with an empty search_path, still service_role only, still one
-- transaction, every earlier step unchanged and in its place) also deletes,
-- only when the address is proven (the same rule as every other step by
-- address: anyone can sign up as someone else's address), every job_alerts
-- row of that address, whatever its status or kind; job_alert_sent goes with
-- them by its ON DELETE CASCADE. It answers one more count,
-- job_alerts_deleted. The table is read with to_regclass at call time, so the
-- eraser still applies and runs where it is absent.
--
-- ORDER. After 20261229100000, whose body it re-issues, and 20261208100000,
-- which creates job_alerts (absent, the step is skipped). delete-account is
-- unchanged; either order against every function and the frontend. Safe to
-- re-run.
--
-- In its own file because every pglite test of the eraser applies each
-- migration that defines it, in order. Verify:
-- src/test/a-deleted-account-takes-the-job-alerts-its-proven-address-set-up.test.ts,
-- and the rolled-back probe at the end of this file.

SET LOCAL statement_timeout = '2min';

CREATE OR REPLACE FUNCTION public.account_erase_personal_data(p_user_id uuid, p_email text, p_email_proven boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_by_address boolean;
  v_keys integer := 0;
  v_requests integer := 0;
  v_pulse integer := 0;
  v_leads integer := 0;
  v_tokens integer := 0;
  v_suppressed integer := 0;
  v_job_alerts integer := 0;
  v_documents integer := 0;
  v_grants integer := 0;
  v_analyses integer := 0;
  v_cache integer := 0;
  v_events integer := 0;
  v_visitor_rows integer := 0;
  v_actor_days integer := 0;
  v_lifecycle integer := 0;
  v_mints_deleted integer := 0;
  v_mints_unlinked integer := 0;
  v_hours timestamptz[] := '{}'::timestamptz[];
  v_n integer := 0;
  v_valid boolean;
  v_doc_ids uuid[];
  v_shares text[];
BEGIN
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'account_erase_personal_data: no account named';
  END IF;
  v_valid := v_email ~ '^[^@[:space:]]+@[^@[:space:]]+$';
  v_by_address := coalesce(p_email_proven, false) AND v_valid;

  UPDATE public.api_keys k
     SET revoked_at = coalesce(k.revoked_at, now()),
         owner_email = NULL
   WHERE k.user_id = p_user_id
      OR (v_by_address AND lower(btrim(coalesce(k.owner_email, ''))) = v_email);
  GET DIAGNOSTICS v_keys = ROW_COUNT;

  -- The documents made for the account's purchases, before the grants they
  -- are found through. A Full Analysis is stored in resume_analyses (it
  -- quotes the résumé and its share link reads it for 90 days); its
  -- purchased_content row holds only the pointer {"shareId": ...}, so the
  -- analysis each pointer names goes first, then the pointers.
  IF to_regclass('public.purchased_content') IS NOT NULL AND to_regclass('public.checkout_buyers') IS NOT NULL
     AND to_regclass('public.pro_grants') IS NOT NULL THEN
    SELECT coalesce(array_agg(c.id), '{}'::uuid[]),
           coalesce(array_agg(c.generated_content ->> 'shareId') FILTER (WHERE nullif(btrim(c.generated_content ->> 'shareId'), '') IS NOT NULL), '{}'::text[])
      INTO v_doc_ids, v_shares
      FROM public.purchased_content c
     WHERE c.stripe_session_id IN (SELECT b.stripe_session_id FROM public.checkout_buyers b WHERE b.user_id = p_user_id)
        OR c.stripe_session_id IN (SELECT 'pro_' || g.id::text FROM public.pro_grants g
                                    WHERE g.user_id = p_user_id
                                       OR (v_by_address AND lower(btrim(coalesce(g.email, ''))) = v_email))
        OR (v_by_address AND lower(btrim(coalesce(c.customer_email, ''))) = v_email);

    IF to_regclass('public.resume_analyses') IS NOT NULL AND cardinality(v_shares) > 0 THEN
      DELETE FROM public.resume_analyses a WHERE a.share_id = ANY (v_shares);
      GET DIAGNOSTICS v_analyses = ROW_COUNT;
    END IF;

    DELETE FROM public.purchased_content c WHERE c.id = ANY (v_doc_ids);
    GET DIAGNOSTICS v_documents = ROW_COUNT;
  END IF;

  IF to_regclass('public.pro_grants') IS NOT NULL THEN
    DELETE FROM public.pro_grants g
     WHERE g.user_id = p_user_id
        OR (v_by_address AND lower(btrim(coalesce(g.email, ''))) = v_email);
    GET DIAGNOSTICS v_grants = ROW_COUNT;
  END IF;

  -- Plan rows with no Stripe customer: check-subscription's five-minute
  -- "not subscribed" answer (status 'inactive', written for every signed-in
  -- visitor) and plans granted by hand. The account's own rows go; an
  -- address's row goes when it is not live, which is only ever that cache, or
  -- with a proven mailbox whatever its status. A row that carries a Stripe
  -- customer is a payment record and stays.
  IF to_regclass('public.pro_subscribers') IS NOT NULL THEN
    DELETE FROM public.pro_subscribers s
     WHERE s.stripe_customer_id IS NULL
       AND (s.user_id = p_user_id
            OR (v_valid AND lower(btrim(coalesce(s.email, ''))) = v_email
                AND (v_by_address OR s.status NOT IN ('active', 'trialing', 'past_due'))));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_cache := v_cache + v_n;
  END IF;
  IF to_regclass('public.agent_subscribers') IS NOT NULL THEN
    DELETE FROM public.agent_subscribers s
     WHERE s.stripe_customer_id IS NULL
       AND (s.user_id = p_user_id
            OR (v_valid AND lower(btrim(coalesce(s.email, ''))) = v_email
                AND (v_by_address OR s.status NOT IN ('active', 'trialing', 'past_due'))));
    GET DIAGNOSTICS v_n = ROW_COUNT;
    v_cache := v_cache + v_n;
  END IF;

  -- The activity record (20261227100000): every event joined to the account,
  -- by user_id ONLY. A browser is often a shared computer (a library, a job
  -- centre, a family laptop): its signed-out rows may be anyone's, so none is
  -- read or erased for the account by way of the browser (round 3, R4-04).
  -- The member's own signed-out start of a visit is theirs already: the
  -- analytics stitch (20261228100000, round 4) puts the same visit's
  -- signed-out rows on the member who signs in. Then the per-actor daily
  -- rollup rows naming the account (20261228100000, when applied). A browser
  -- row (analytics_visitors) describes the browser, not the person: a row
  -- naming the account is unlinked (user_id NULL), never deleted, so another
  -- person's history of that browser is not erased with this account.
  -- analytics_daily holds totals with no actor in it and stays.
  IF to_regclass('public.analytics_events') IS NOT NULL THEN
    -- The days these events fall on are marked changed first (20261228100000's
    -- analytics_mark_days, when it is applied), so the rollup rebuilds them
    -- from what is left and its self-check does not read the erase as a
    -- rollup that disagrees with the raw rows. One instant per hour is
    -- enough to name every day. Absent function: skipped.
    IF to_regproc('public.analytics_mark_days') IS NOT NULL THEN
      SELECT coalesce(array_agg(DISTINCT date_trunc('hour', e.at)), '{}'::timestamptz[]) INTO v_hours
        FROM public.analytics_events e
       WHERE e.user_id = p_user_id;
      IF cardinality(v_hours) > 0 THEN
        PERFORM public.analytics_mark_days(v_hours);
      END IF;
    END IF;
    DELETE FROM public.analytics_events e WHERE e.user_id = p_user_id;
    GET DIAGNOSTICS v_events = ROW_COUNT;
  END IF;
  IF to_regclass('public.analytics_daily_actors') IS NOT NULL THEN
    DELETE FROM public.analytics_daily_actors d WHERE d.user_id = p_user_id;
    GET DIAGNOSTICS v_actor_days = ROW_COUNT;
  END IF;
  IF to_regclass('public.analytics_visitors') IS NOT NULL THEN
    UPDATE public.analytics_visitors v SET user_id = NULL WHERE v.user_id = p_user_id;
    GET DIAGNOSTICS v_visitor_rows = ROW_COUNT;
  END IF;

  -- The posting ids the tracker's closure read answered for the account
  -- (20261009131000, its daily allowance).
  IF to_regclass('public.lifecycle_reads') IS NOT NULL THEN
    DELETE FROM public.lifecycle_reads r WHERE r.user_id = p_user_id;
    GET DIAGNOSTICS v_lifecycle = ROW_COUNT;
  END IF;

  -- The account's agent-key mints (20261005130000). A mint older than a day
  -- counts toward no limit and goes. A mint of the last 24 hours still counts
  -- toward its network's and the day's limits, so deleting it would let a new
  -- account on the same network mint again at once; it is unlinked instead:
  -- its user id becomes the nil id, which names nobody, and its network hash
  -- and time stay for the limit.
  IF to_regclass('public.api_key_agent_mints') IS NOT NULL THEN
    DELETE FROM public.api_key_agent_mints m
     WHERE m.user_id = p_user_id AND m.created_at <= now() - interval '24 hours';
    GET DIAGNOSTICS v_mints_deleted = ROW_COUNT;
    UPDATE public.api_key_agent_mints m
       SET user_id = '00000000-0000-0000-0000-000000000000'::uuid
     WHERE m.user_id = p_user_id;
    GET DIAGNOSTICS v_mints_unlinked = ROW_COUNT;
    -- Round 2 review: an unlinked mint is kept only while it counts toward a
    -- limit. Nothing else ever deletes these rows, so each erase also takes
    -- every earlier deleted account's unlinked mint that has passed its day
    -- (api_key_agent_mints_user_idx: the nil id, then created_at).
    DELETE FROM public.api_key_agent_mints m
     WHERE m.user_id = '00000000-0000-0000-0000-000000000000'::uuid
       AND m.created_at <= now() - interval '24 hours';
  END IF;

  IF v_by_address THEN
    DELETE FROM public.api_key_requests r WHERE lower(btrim(r.email)) = v_email;
    GET DIAGNOSTICS v_requests = ROW_COUNT;
    DELETE FROM public.market_pulse_subscribers m WHERE lower(btrim(m.email)) = v_email;
    GET DIAGNOSTICS v_pulse = ROW_COUNT;
    DELETE FROM public.free_scan_leads l WHERE lower(btrim(l.email)) = v_email;
    GET DIAGNOSTICS v_leads = ROW_COUNT;
    DELETE FROM public.email_unsubscribe_tokens t WHERE lower(btrim(t.email)) = v_email;
    GET DIAGNOSTICS v_tokens = ROW_COUNT;
    INSERT INTO public.suppressed_emails (email, reason, metadata)
    VALUES (v_email, 'unsubscribe', jsonb_build_object('source', 'account_deleted', 'at', now()))
    ON CONFLICT (email) DO NOTHING;
    GET DIAGNOSTICS v_suppressed = ROW_COUNT;
    IF to_regclass('public.job_alerts') IS NOT NULL THEN
      DELETE FROM public.job_alerts a WHERE a.email = v_email;
      GET DIAGNOSTICS v_job_alerts = ROW_COUNT;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'keys_revoked', v_keys,
    'by_address', v_by_address,
    'key_requests_deleted', v_requests,
    'pulse_rows_deleted', v_pulse,
    'lead_rows_deleted', v_leads,
    'unsubscribe_tokens_deleted', v_tokens,
    'documents_deleted', v_documents,
    'analyses_deleted', v_analyses,
    'pro_grants_deleted', v_grants,
    'pro_cache_rows_deleted', v_cache,
    'analytics_events_deleted', v_events,
    'analytics_visitors_unlinked', v_visitor_rows,
    'analytics_actor_days_deleted', v_actor_days,
    'lifecycle_reads_deleted', v_lifecycle,
    'agent_mints_deleted', v_mints_deleted,
    'agent_mints_unlinked', v_mints_unlinked,
    'job_alerts_deleted', v_job_alerts,
    'do_not_mail_added', v_suppressed > 0
  );
END;
$$;

REVOKE ALL ON FUNCTION public.account_erase_personal_data(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.account_erase_personal_data(uuid, text, boolean) TO service_role;

COMMENT ON FUNCTION public.account_erase_personal_data(uuid, text, boolean) IS
  'delete-account only, before the auth user goes (S12-153, CP-048, D9, S14X-231, accounts-tools H1/M1, debug D3): revokes the account''s API and connector keys '
  'and blanks their owner_email; deletes the documents made for the account''s bound purchases and Pro grants (a Full '
  'Analysis in resume_analyses through its purchased_content pointer, then the pointer), and the grants; deletes the '
  'account''s pro_subscribers and agent_subscribers rows with no Stripe customer and its address''s not-live ones (the '
  'check-subscription cache); deletes its activity record by user id only (analytics_events of the account, '
  'analytics_daily_actors naming it, and unlinks it from its analytics_visitors rows; never a browser''s signed-out rows), its lifecycle_reads, and its '
  'api_key_agent_mints older than a day (newer ones are unlinked to the nil id for the mint limits); with p_email_proven, '
  'also the address''s documents, analyses, grants, keys, key requests, market-pulse row, lead rows, unsubscribe token, '
  'job alerts (and the record of what each listed) and every no-customer plan row, and adds a do-not-mail entry so queued mail is dropped. Payment records are untouched. '
  'service_role only. 20261011170000, 20261011210000, 20261011212000, 20261112101000, 20261229100000, 20261231140000.';

-- Self-verifying: still a definer with a fixed search_path, closed to the
-- client roles and open to service_role; it still names every table the
-- earlier bodies erased, and now job_alerts; and where job_alerts exists, an
-- unproven erase keeps a probe address's alert, a proven one deletes it and
-- keeps another address's. The probe runs inside a block that always rolls
-- back.
DO $$
DECLARE
  f text := 'public.account_erase_personal_data(uuid,text,boolean)';
  v_cfg text[];
  v_def boolean;
  v_src text;
  v_probe uuid := '00000000-0000-4000-8000-00000000d301';
  v_addr text := 'erase-alert-probe@example.invalid';
  v_other text := 'erase-alert-other@example.invalid';
  v_out jsonb;
BEGIN
  SELECT p.prosecdef, p.proconfig, p.prosrc INTO v_def, v_cfg, v_src FROM pg_proc p WHERE p.oid = f::regprocedure;
  IF NOT coalesce(v_def, false) THEN RAISE EXCEPTION '% is not a security definer', f; END IF;
  IF v_cfg IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(v_cfg) c WHERE c LIKE 'search_path=%') THEN
    RAISE EXCEPTION '% has no fixed search_path', f;
  END IF;
  IF has_function_privilege('anon', f, 'EXECUTE') OR has_function_privilege('authenticated', f, 'EXECUTE') THEN
    RAISE EXCEPTION '% is executable by a client role', f;
  END IF;
  IF NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
    RAISE EXCEPTION '% is not executable by service_role', f;
  END IF;
  IF position('public.resume_analyses' in v_src) = 0 OR position('public.purchased_content' in v_src) = 0
     OR position('public.pro_grants' in v_src) = 0 OR position('public.api_keys' in v_src) = 0
     OR position('public.suppressed_emails' in v_src) = 0 OR position('public.pro_subscribers' in v_src) = 0
     OR position('public.agent_subscribers' in v_src) = 0 OR position('public.analytics_events' in v_src) = 0
     OR position('public.analytics_visitors' in v_src) = 0 OR position('public.analytics_daily_actors' in v_src) = 0
     OR position('public.lifecycle_reads' in v_src) = 0 OR position('public.api_key_agent_mints' in v_src) = 0
     OR position('public.job_alerts' in v_src) = 0 THEN
    RAISE EXCEPTION '% lost a table it erases', f;
  END IF;

  IF to_regclass('public.job_alerts') IS NULL THEN
    RAISE NOTICE 'account_erase_personal_data: job_alerts is absent here; the alert probe is skipped';
    RETURN;
  END IF;

  BEGIN
    BEGIN
      INSERT INTO public.job_alerts (email, alert_key, label) VALUES
        (v_addr, 'd3-probe-a', 'D3 probe'), (v_other, 'd3-probe-a', 'D3 probe');
    EXCEPTION WHEN OTHERS THEN
      RAISE NOTICE 'account_erase_personal_data: the probe alerts could not be written (%); the alert probe is skipped', SQLERRM;
      RETURN;
    END;
    v_out := public.account_erase_personal_data(v_probe, v_addr, false);
    IF NOT EXISTS (SELECT 1 FROM public.job_alerts WHERE email = v_addr AND alert_key = 'd3-probe-a') THEN
      RAISE EXCEPTION 'an unproven address''s alert was deleted (anyone can sign up as that address)';
    END IF;
    v_out := public.account_erase_personal_data(v_probe, v_addr, true);
    IF EXISTS (SELECT 1 FROM public.job_alerts WHERE email = v_addr AND alert_key = 'd3-probe-a') THEN
      RAISE EXCEPTION 'the proven address''s alert was kept';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.job_alerts WHERE email = v_other AND alert_key = 'd3-probe-a') THEN
      RAISE EXCEPTION 'another address''s alert was deleted';
    END IF;
    IF coalesce((v_out ->> 'job_alerts_deleted')::int, -1) <> 1 THEN
      RAISE EXCEPTION 'the counts are %', v_out;
    END IF;
    RAISE EXCEPTION 'erase-alerts-selfcheck-rollback';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'erase-alerts-selfcheck-rollback' THEN RAISE; END IF;
  END;
END $$;

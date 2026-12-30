-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it re-issues three analytics readers and the rollup's day marker and adds three service-role-only functions (reviewed 2026-12-30, feat/1230-analytics-r6).
-- ANALYTICS ROUND 6: OUTCOMES CHECKED AGAINST THEIR OWN TABLES (owner
-- 2026-12-27: "make sure it's accurate"; plan
-- ~/.config/resumebooster/analytics-10-rounds-2026-12-27.md, round 6:
-- "dashboard == source tables").
--
-- Applies after 20261228100000_analytics_v2_every_number_checked.sql, which it
-- never edits. Every statement is CREATE OR REPLACE, so the file is safe to
-- run again. No field, view or argument is removed or renamed.
--
-- WHAT CHANGES.
--   * R6-01: "Check fit" means one thing everywhere. analytics_searches (the
--     search terms table), analytics_insights (conversion and time to value)
--     and analytics_conversion counted every check_fit_* event; a refused,
--     failed or unscored check is not a Check fit. Now check_fit_scored, the
--     rule the Check fits card and the trend already used.
--   * R6-03: analytics_mark_days stamped each row with clock_timestamp()
--     before making the days distinct, so a batch with several events on one
--     day could insert the same day twice and fail the writer ("ON CONFLICT DO
--     UPDATE command cannot affect row a second time"). The days are made
--     distinct first now.
--   * New: analytics_outcomes_reconcile(p_from, p_to). Per outcome the
--     dashboard shows (sign-ups, checkouts, purchases, Pro upgrades, Check
--     fits, apply clicks, tracker rows, saves, email alerts, saved searches):
--     the dashboard's number, read from the dashboard's own readers, against a
--     recount from the outcome's own table (auth.users, checkout_starts,
--     webhook_events, job_board_search_clicks, user_applications, job_alerts,
--     user_job_searches), the difference, and what each side counts. Counts
--     only: no address, payment detail or account id is returned.
--     analytics_outcome_row and analytics_outcome_failed build its rows.
--
-- WHO CAN CALL. The service role only (the analytics-dashboard function, behind
-- the owner's admin key). PUBLIC, anon and authenticated are revoked on each
-- function by name below, and none is on the client-callable list.
--
-- UNDO: re-run 20261228100000's three readers (analytics_searches,
-- analytics_insights, analytics_conversion) and analytics_mark_days; DROP FUNCTION
-- analytics_outcomes_reconcile, analytics_outcome_row, analytics_outcome_failed.

-- ── R6-01: a Check fit is a score that came back ─────────────────────────────
-- The three readers below are v2's (20261228100000) word for word, but for the
-- one rule: a Check fit is check_fit_scored, as the Check fits card and the
-- trend count it. v2 counted every check_fit_* event here, so a check the
-- allowance refused (check_fit_limited), one that failed or one that found
-- nothing to score (check_fit_unscored) was a Check fit in the search terms
-- table, the conversion table, the insights and time to value.

CREATE OR REPLACE FUNCTION public.analytics_searches(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  v_board jsonb := '{}'::jsonb;
  v_site jsonb;
  v_dym jsonb := '{}'::jsonb;
BEGIN
  -- The board's suggestion for a term, as the page recorded it (board_search
  -- props.did_you_mean, from round 3 on): the latest one per term in range.
  SELECT coalesce(jsonb_object_agg(q, dym), '{}'::jsonb) INTO v_dym FROM (
    SELECT DISTINCT ON (lower(btrim(e.props->>'q'))) lower(btrim(e.props->>'q')) AS q, e.props->>'did_you_mean' AS dym
      FROM public.analytics_events e
     WHERE e.name = 'board_search' AND e.at >= p_from AND e.at < p_to
       AND nullif(btrim(e.props->>'did_you_mean'), '') IS NOT NULL AND nullif(btrim(e.props->>'q'), '') IS NOT NULL
     ORDER BY lower(btrim(e.props->>'q')), e.at DESC) d;

  IF to_regclass('public.job_board_search_events') IS NOT NULL THEN
    EXECUTE format($q$
      WITH a AS (SELECT lower(btrim(q)) AS q, lower(btrim(location)) AS location, results, total,
                        coalesce(offset_n, 0) = 0 AS first_page, public.analytics_search_class(caller) AS cls,
                        public.analytics_search_counted(caller, $3) AS counted, at
                   FROM public.job_board_search_events WHERE at >= $1 AND at < $2),
           s AS (SELECT * FROM a WHERE counted AND first_page)
      SELECT jsonb_build_object(
        'scope', CASE WHEN coalesce($3->>'search_callers', '') = 'all' THEN 'all' ELSE 'people' END,
        'total', (SELECT count(*) FROM s),
        'zero', (SELECT count(*) FROM s WHERE results = 0),
        'requests', (SELECT count(*) FROM a WHERE counted),
        'all_calls', (SELECT count(*) FROM a),
        'own_checks', (SELECT count(*) FROM a WHERE cls = 'own_checks'),
        'not_counted', (SELECT count(*) FROM a WHERE NOT counted),
        'by_class', (SELECT coalesce(jsonb_agg(t ORDER BY t.calls DESC, t.class), '[]'::jsonb) FROM (
                        SELECT cls AS class, bool_and(counted) AS counted, count(*) AS calls,
                               count(*) FILTER (WHERE first_page) AS searches, count(*) FILTER (WHERE first_page AND results = 0) AS zero
                          FROM a GROUP BY 1) t),
        'own_check_terms', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.q), '[]'::jsonb) FROM (SELECT q, count(*) AS n, count(*) FILTER (WHERE results = 0) AS zero
                        FROM a WHERE cls = 'own_checks' AND q <> '' GROUP BY q ORDER BY 2 DESC, 1 LIMIT 20) t),
        'top_terms', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.q), '[]'::jsonb) FROM (SELECT q, count(*) AS n, count(*) FILTER (WHERE results = 0) AS zero,
                               count(*) FILTER (WHERE cls = 'site') AS site, count(*) FILTER (WHERE cls = 'mcp') AS mcp, count(*) FILTER (WHERE cls = 'api') AS api,
                               count(*) FILTER (WHERE cls NOT IN ('site', 'mcp', 'api')) AS other,
                               percentile_disc(0.5) WITHIN GROUP (ORDER BY coalesce(total, results)) AS supply
                        FROM s WHERE q <> '' GROUP BY q ORDER BY 2 DESC, 1 LIMIT %1$s) t),
        'zero_terms', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.q NULLS LAST, t.location NULLS LAST), '[]'::jsonb) FROM (
                        SELECT q, location, count(*) AS n, count(*) FILTER (WHERE cls = 'site') AS site, count(*) FILTER (WHERE cls = 'mcp') AS mcp,
                               count(*) FILTER (WHERE cls = 'api') AS api, max(at) AS last_at, $4->>q AS did_you_mean
                        FROM s WHERE results = 0 GROUP BY 1, 2 ORDER BY 3 DESC, 1 NULLS LAST, 2 NULLS LAST LIMIT %1$s) t),
        'places', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.location), '[]'::jsonb) FROM (SELECT location, count(*) AS n
                        FROM s WHERE location <> '' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT %1$s) t),
        'callers', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.caller), '[]'::jsonb) FROM (SELECT cls AS caller, count(*) AS n
                        FROM s GROUP BY 1) t),
        'agent_terms', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.caller, t.q NULLS LAST, t.location NULLS LAST), '[]'::jsonb) FROM (SELECT cls AS caller, q, location, count(*) AS n
                        FROM s WHERE cls IN ('mcp', 'api') GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1, 2 NULLS LAST, 3 NULLS LAST LIMIT %1$s) t),
        'trend', (SELECT coalesce(jsonb_agg(t ORDER BY t.day), '[]'::jsonb) FROM (SELECT (at AT TIME ZONE %2$L)::date AS day,
                        count(*) AS n, count(*) FILTER (WHERE results = 0) AS zero FROM s GROUP BY 1) t))$q$, v_lim, public.analytics_tz(p_filter))
      INTO v_board USING p_from, p_to, coalesce(p_filter, '{}'::jsonb), v_dym;
  END IF;

  WITH srch AS (
    SELECT search_id, max(props->>'q') AS q, max(props->>'location') AS location, max(CASE WHEN props->>'results' ~ '^[0-9]{1,9}$' THEN (props->>'results')::int END) AS results,
           count(*) AS n_events
      FROM public.analytics_scope(p_from, p_to, p_filter)
     WHERE public.analytics_is_search(name, props, p_filter) AND search_id IS NOT NULL GROUP BY search_id
  ), nxt AS (
    SELECT e.search_id,
           count(*) FILTER (WHERE e.name = 'result_click') AS clicks,
           count(*) FILTER (WHERE e.name = 'check_fit_scored') AS fits,
           count(*) FILTER (WHERE e.name = 'job_saved') AS saves,
           count(*) FILTER (WHERE e.name = 'apply_click') AS applies,
           min(e.position) FILTER (WHERE e.name = 'result_click') AS best_position
      FROM public.analytics_scope(p_from, p_to, p_filter) e
     WHERE e.search_id IN (SELECT search_id FROM srch) AND e.name <> 'board_search'
     GROUP BY e.search_id
  )
  SELECT jsonb_build_object(
    'searches', (SELECT count(*) FROM srch),
    'search_events', (SELECT count(*) FROM public.analytics_scope(p_from, p_to, p_filter) x WHERE public.analytics_is_search(x.name, x.props, p_filter)),
    'with_click', (SELECT count(*) FROM nxt WHERE clicks > 0),
    'with_apply', (SELECT count(*) FROM nxt WHERE applies > 0),
    'terms', (SELECT coalesce(jsonb_agg(t ORDER BY t.searches DESC, t.q), '[]'::jsonb) FROM (
        SELECT lower(coalesce(s.q, '')) AS q, count(*) AS searches, coalesce(sum(n.clicks), 0) AS clicks,
               coalesce(sum(n.fits), 0) AS fits, coalesce(sum(n.saves), 0) AS saves, coalesce(sum(n.applies), 0) AS applies,
               count(*) FILTER (WHERE s.results = 0) AS zero
          FROM srch s LEFT JOIN nxt n USING (search_id)
         GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT v_lim) t),
    'positions', (SELECT coalesce(jsonb_agg(t ORDER BY t.position), '[]'::jsonb) FROM (
        SELECT position, count(*) AS clicks FROM public.analytics_scope(p_from, p_to, p_filter)
         WHERE name = 'result_click' AND position IS NOT NULL AND position <= 50 GROUP BY 1) t),
    'suggestions', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.suggestion), '[]'::jsonb) FROM (
        SELECT coalesce(element, name) AS suggestion, count(*) AS n FROM public.analytics_scope(p_from, p_to, p_filter)
         WHERE name IN ('search_suggestion', 'filter_removed', 'filter_set') GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT v_lim) t))
    INTO v_site;

  RETURN jsonb_build_object('board', v_board, 'site', v_site);
END;
$$;

CREATE OR REPLACE FUNCTION public.analytics_insights(p_from timestamptz, p_to timestamptz, p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_demand jsonb := '[]'::jsonb;
  v_conv jsonb;
  v_ttv jsonb;
  v_life jsonb;
BEGIN
  IF to_regclass('public.job_board_search_events') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.demand_per_job DESC, t.searches DESC, t.q), '[]'::jsonb) FROM (
      SELECT lower(btrim(q)) AS q, count(*) AS searches,
             percentile_disc(0.5) WITHIN GROUP (ORDER BY coalesce(total, results)) AS supply,
             count(*) FILTER (WHERE results = 0) AS zero,
             round(count(*)::numeric / greatest(percentile_disc(0.5) WITHIN GROUP (ORDER BY coalesce(total, results)), 1), 3) AS demand_per_job
        FROM public.job_board_search_events
       WHERE at >= $1 AND at < $2 AND btrim(q) <> '' AND coalesce(offset_n, 0) = 0
         AND public.analytics_search_counted(caller, $3)
       GROUP BY 1 HAVING count(*) >= 2 ORDER BY 5 DESC, 2 DESC, 1 LIMIT 100) t$q$ INTO v_demand USING p_from, p_to, coalesce(p_filter, '{}'::jsonb);
  END IF;

  WITH s AS (SELECT public.analytics_actor(user_id, visitor_id) AS actor, * FROM public.analytics_scope(p_from, p_to, p_filter)
              WHERE public.analytics_actor(user_id, visitor_id) IS NOT NULL),
  ft AS (
    SELECT DISTINCT ON (actor) actor, source_class AS source, country FROM s ORDER BY actor, at, coalesce(seq, 0), event_id),
  per AS (
    SELECT s.actor, f.source, f.country,
           bool_or(public.analytics_is_search(name, props, p_filter)) AS searched, bool_or(name = 'apply_click') AS applied,
           bool_or(name = 'check_fit_scored') AS fitted, bool_or(name = 'job_saved') AS saved
      FROM s JOIN ft f USING (actor) GROUP BY 1, 2, 3)
  SELECT jsonb_build_object(
    'by_source', (SELECT coalesce(jsonb_agg(t ORDER BY t.actors DESC, t.key), '[]'::jsonb) FROM (
        SELECT coalesce(source, '(none)') AS key, count(*) AS actors, count(*) FILTER (WHERE searched) AS searched,
               count(*) FILTER (WHERE fitted) AS fitted, count(*) FILTER (WHERE saved) AS saved, count(*) FILTER (WHERE applied) AS applied
          FROM per GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 50) t),
    'by_country', (SELECT coalesce(jsonb_agg(t ORDER BY t.actors DESC, t.key), '[]'::jsonb) FROM (
        SELECT coalesce(country, '(none)') AS key, count(*) AS actors, count(*) FILTER (WHERE searched) AS searched,
               count(*) FILTER (WHERE fitted) AS fitted, count(*) FILTER (WHERE saved) AS saved, count(*) FILTER (WHERE applied) AS applied
          FROM per GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 100) t))
    INTO v_conv;

  WITH s AS (SELECT * FROM public.analytics_scope(p_from, p_to, p_filter)),
  firsts AS (
    SELECT public.analytics_actor(user_id, visitor_id) AS actor, min(at) AS first_at,
           min(at) FILTER (WHERE name IN ('check_fit_scored', 'job_saved', 'apply_click')) AS value_at
      FROM s WHERE public.analytics_actor(user_id, visitor_id) IS NOT NULL GROUP BY 1)
  SELECT jsonb_build_object(
    'actors', count(*), 'reached', count(value_at),
    'median_minutes', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM value_at - first_at)) / 60)::numeric, 1),
    'p90_minutes', round((percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM value_at - first_at)) / 60)::numeric, 1))
    INTO v_ttv FROM firsts;

  WITH m AS (
    SELECT user_id, min(at) AS first_at, max(at) AS last_at FROM public.analytics_events
     WHERE user_id IS NOT NULL GROUP BY user_id)
  SELECT jsonb_build_object(
    'members', count(*),
    'new', count(*) FILTER (WHERE first_at >= p_from AND first_at < p_to),
    'active', count(*) FILTER (WHERE last_at >= p_to - interval '7 days'),
    'quiet', count(*) FILTER (WHERE last_at < p_to - interval '7 days' AND last_at >= p_to - interval '14 days'),
    'at_risk', count(*) FILTER (WHERE last_at < p_to - interval '14 days' AND last_at >= p_to - interval '30 days'),
    'churned', count(*) FILTER (WHERE last_at < p_to - interval '30 days'))
    INTO v_life FROM m;

  RETURN jsonb_build_object('demand', v_demand, 'conversion', v_conv, 'time_to_value', v_ttv, 'lifecycle', v_life);
END;
$$;

CREATE OR REPLACE FUNCTION public.analytics_conversion(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_dim text DEFAULT 'source_class', p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
DECLARE
  v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  v jsonb;
BEGIN
  IF p_dim NOT IN ('source_class', 'country', 'device', 'landing', 'utm_source', 'utm_medium', 'utm_campaign', 'referrer', 'browser', 'os', 'language') THEN
    RAISE EXCEPTION 'not a conversion dimension: %', p_dim;
  END IF;
  WITH s AS (
    SELECT public.analytics_actor(user_id, visitor_id) AS actor, * FROM public.analytics_scope(p_from, p_to, p_filter)
     WHERE public.analytics_actor(user_id, visitor_id) IS NOT NULL
  ), ft AS (
    SELECT DISTINCT ON (actor) actor,
           CASE p_dim WHEN 'source_class' THEN source_class WHEN 'country' THEN country WHEN 'device' THEN device
                      WHEN 'landing' THEN route WHEN 'utm_source' THEN utm_source WHEN 'utm_medium' THEN utm_medium
                      WHEN 'utm_campaign' THEN utm_campaign WHEN 'referrer' THEN referrer WHEN 'browser' THEN browser
                      WHEN 'os' THEN os WHEN 'language' THEN language END AS key
      FROM s ORDER BY actor, at, coalesce(seq, 0), event_id
  ), per AS (
    SELECT actor, bool_or(public.analytics_is_search(name, props, p_filter)) AS searched,
           bool_or(name IN ('result_click', 'job_detail_view')) AS opened, bool_or(name = 'check_fit_scored') AS fitted,
           bool_or(name = 'job_saved') AS saved, bool_or(name = 'apply_click') AS applied, bool_or(name = 'sign_up') AS signed_up
      FROM s GROUP BY 1
  )
  SELECT jsonb_build_object('dim', p_dim, 'rows', coalesce(jsonb_agg(t ORDER BY t.actors DESC, t.key), '[]'::jsonb)) INTO v FROM (
    SELECT coalesce(f.key, '(none)') AS key, count(*) AS actors, count(*) FILTER (WHERE searched) AS searched,
           count(*) FILTER (WHERE opened) AS opened, count(*) FILTER (WHERE fitted) AS fitted,
           count(*) FILTER (WHERE saved) AS saved, count(*) FILTER (WHERE applied) AS applied,
           count(*) FILTER (WHERE signed_up) AS signed_up,
           round(count(*) FILTER (WHERE applied)::numeric / count(*), 4) AS apply_rate,
           round(count(*) FILTER (WHERE signed_up)::numeric / count(*), 4) AS sign_up_rate
      FROM ft f JOIN per USING (actor) GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT v_lim) t;
  RETURN v;
END;
$$;

-- ── R6-03: a batch with several events on one day is marked once ────────────
-- v2's analytics_mark_days took SELECT DISTINCT over (day, 1, clock_timestamp()).
-- clock_timestamp() is read per row, so two instants of one day that were read
-- a microsecond apart were two "distinct" rows for the same day, and the
-- INSERT ... ON CONFLICT (day) DO UPDATE then failed with "ON CONFLICT DO UPDATE
-- command cannot affect row a second time". The writer calls it for every
-- batch, so a batch of a busy visit failed now and then: track-event answered
-- 500 and the page sent it again (found by this round's test, one run in about
-- seven). Now the days are made distinct first and stamped after.
CREATE OR REPLACE FUNCTION public.analytics_mark_days(p_at timestamptz[])
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.analytics_rollup_days AS d (day, dirty_n, dirty_at)
  SELECT x.day, 1, clock_timestamp()
    FROM (SELECT DISTINCT (t AT TIME ZONE public.analytics_owner_tz())::date AS day FROM unnest(p_at) AS t WHERE t IS NOT NULL) x
  ON CONFLICT (day) DO UPDATE SET dirty_n = d.dirty_n + 1, dirty_at = excluded.dirty_at
$$;

-- ── the outcomes, each against its own table (round 6) ──────────────────────
-- One row of the answer: what the dashboard counts, what the outcome's own
-- table holds, the difference (dashboard − source, never hidden) and a status:
--   match      the two are equal;
--   differ     they are not (the basis says what each side counts);
--   no_source  there is no table to recount from (the basis says why);
--   failed     a side could not be read (its message).
-- kind 'card': a card's number recounted from its own table by a separate
-- query: any difference is a fault in the reader. kind 'events': what visitors'
-- browsers recorded against what the server's own table holds: a difference is
-- explained by the two bases (consent, robots, a resend, a closed tab).
CREATE OR REPLACE FUNCTION public.analytics_outcome_row(p_key text, p_label text, p_kind text, p_dashboard bigint, p_source bigint,
  p_dashboard_basis text, p_source_basis text, p_extra jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'key', p_key, 'label', p_label, 'kind', p_kind,
    'dashboard_n', p_dashboard, 'source_n', p_source,
    'diff', CASE WHEN p_dashboard IS NULL OR p_source IS NULL THEN NULL ELSE p_dashboard - p_source END,
    'status', CASE WHEN p_source IS NULL THEN 'no_source' WHEN p_dashboard IS NULL THEN 'failed'
                   WHEN p_dashboard = p_source THEN 'match' ELSE 'differ' END,
    'error', CASE WHEN p_source IS NOT NULL AND p_dashboard IS NULL THEN 'the dashboard sent no number for this' END,
    'basis', jsonb_build_object('dashboard', p_dashboard_basis, 'source', p_source_basis),
    'extra', coalesce(p_extra, '{}'::jsonb))
$$;

CREATE OR REPLACE FUNCTION public.analytics_outcome_failed(p_key text, p_label text, p_kind text, p_error text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object('key', p_key, 'label', p_label, 'kind', p_kind, 'dashboard_n', NULL, 'source_n', NULL, 'diff', NULL,
                            'status', 'failed', 'error', left(coalesce(p_error, 'failed'), 300),
                            'basis', jsonb_build_object('dashboard', NULL, 'source', NULL), 'extra', '{}'::jsonb)
$$;

-- p_from, p_to: the dashboard's range. The dashboard side is the dashboard's
-- own readers (analytics_overview with no filter, so Humans only, and
-- analytics_existing), so a fault in a reader shows here as a difference.
-- Counts only: no address, no payment detail and no account id leaves here.
CREATE OR REPLACE FUNCTION public.analytics_outcomes_reconcile(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
DECLARE
  out jsonb := '[]'::jsonb;
  v_ov jsonb;
  v_ex jsonb;
  v_ov_err text;
  v_ex_err text;
  v_ev record;
  v_ev_err text;
  s bigint;
  x1 bigint;
  v_has_users boolean := to_regclass('auth.users') IS NOT NULL;
  v_has_hooks boolean := to_regclass('public.webhook_events') IS NOT NULL;
  pay_live bigint;
  pay_test bigint;
  pay_one_time bigint;
  pay_pro bigint;
  pay_refunded bigint;
  v_pay_err text;
  ab_buy bigint;
  ab_buy_test bigint;
  ab_pro bigint;
  ab_pro_test bigint;
  NO_TABLE constant text := 'the table is not in this database';
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_to <= p_from THEN RAISE EXCEPTION 'from must be before to'; END IF;

  BEGIN v_ov := public.analytics_overview(p_from, p_to, '{}'::jsonb); EXCEPTION WHEN OTHERS THEN v_ov_err := SQLERRM; END;
  BEGIN v_ex := public.analytics_existing(p_from, p_to); EXCEPTION WHEN OTHERS THEN v_ex_err := SQLERRM; END;
  -- The visitor events the dashboard's event lists and funnels count, in one pass, Humans only like the cards.
  BEGIN
    SELECT count(DISTINCT e.user_id) FILTER (WHERE e.name = 'sign_up') AS sign_up_members,
           count(*) FILTER (WHERE e.name = 'sign_up') AS sign_up_events,
           count(*) FILTER (WHERE e.name = 'sign_up' AND e.user_id IS NULL) AS sign_up_no_member,
           count(*) FILTER (WHERE e.name = 'job_saved') AS saved,
           count(*) FILTER (WHERE e.name = 'applied_marked') AS applied_marked,
           count(DISTINCT coalesce(nullif(e.props->>'stripeSessionId', ''), e.event_id::text)) FILTER (WHERE e.name = 'funnel:conversion_funnel.purchase_completed') AS purchases_seen,
           count(*) FILTER (WHERE e.name = 'funnel:conversion_funnel.purchase_completed') AS purchase_events,
           count(DISTINCT e.props->>'stripeSessionId') FILTER (WHERE e.name = 'funnel:conversion_funnel.purchase_completed' AND e.props->>'stripeSessionId' LIKE 'cs\_test\_%') AS purchase_test_sessions,
           count(*) FILTER (WHERE e.name LIKE 'funnel:job\_board.alert\_sent\_%') AS alerts_sent,
           count(*) FILTER (WHERE e.name = 'funnel:job_board.alert_confirmed') AS alerts_confirmed,
           count(*) FILTER (WHERE e.name = 'saved_search_created') AS saved_searches
      INTO v_ev
      FROM public.analytics_scope(p_from, p_to, '{}'::jsonb) e
     WHERE e.name IN ('sign_up', 'job_saved', 'applied_marked', 'funnel:conversion_funnel.purchase_completed',
                      'funnel:job_board.alert_confirmed', 'saved_search_created')
        OR e.name LIKE 'funnel:job\_board.alert\_sent\_%';
  EXCEPTION WHEN OTHERS THEN v_ev_err := SQLERRM;
  END;
  -- Paid checkouts as Stripe told us (webhook_events): one per session, at the
  -- first paid event it sent; test-mode sessions (livemode false) left out and counted.
  IF v_has_hooks THEN
    BEGIN
      EXECUTE format($q$
        WITH paid AS (
          SELECT w.payload->>'id' AS sid, min(w.created_at) AS first_at,
                 bool_and(coalesce((w.payload->>'livemode')::boolean, true)) AS live,
                 max(w.payload->>'mode') AS mode, max(w.payload->'metadata'->>'product_type') AS meta_type
            FROM public.webhook_events w
           WHERE w.event_type IN ('checkout.session.completed', 'checkout.session.async_payment_succeeded')
             AND w.payload->>'payment_status' = 'paid' AND nullif(w.payload->>'id', '') IS NOT NULL
           GROUP BY 1
        ), r AS (
          SELECT p.*, %s AS product_type FROM paid p %s WHERE p.first_at >= $1 AND p.first_at < $2)
        SELECT count(*) FILTER (WHERE live) AS live, count(*) FILTER (WHERE NOT live) AS test,
               count(*) FILTER (WHERE live AND mode = 'payment') AS one_time,
               count(*) FILTER (WHERE live AND product_type = 'pro_subscription') AS pro,
               %s AS refunded
          FROM r$q$,
        CASE WHEN to_regclass('public.checkout_starts') IS NOT NULL THEN 'coalesce(cs.product_type, p.meta_type)' ELSE 'p.meta_type' END,
        CASE WHEN to_regclass('public.checkout_starts') IS NOT NULL THEN 'LEFT JOIN public.checkout_starts cs ON cs.stripe_session_id = p.sid' ELSE '' END,
        CASE WHEN to_regclass('public.payment_revocations') IS NOT NULL
             THEN '(SELECT count(*) FROM public.payment_revocations pr WHERE pr.stripe_session_id IN (SELECT sid FROM r WHERE live))'
             ELSE 'NULL::bigint' END)
        INTO pay_live, pay_test, pay_one_time, pay_pro, pay_refunded USING p_from, p_to;
    EXCEPTION WHEN OTHERS THEN v_pay_err := SQLERRM;
    END;
  END IF;

  -- ── sign-ups ──
  BEGIN
    IF v_ex_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('sign_ups_card', 'Sign-ups card', 'card', 'analytics_existing: ' || v_ex_err),
                                      public.analytics_outcome_failed('sign_ups_days', 'Sign-ups sparkline, its days summed', 'card', 'analytics_existing: ' || v_ex_err));
    ELSE
      IF v_has_users THEN EXECUTE 'SELECT count(*) FROM auth.users u WHERE u.created_at >= $1 AND u.created_at < $2' INTO s USING p_from, p_to; END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('sign_ups_card', 'Sign-ups card', 'card',
        (v_ex->'sign_ups'->>'in_range')::bigint, s,
        'the Sign-ups card: accounts created in the range (analytics_existing.sign_ups.in_range)',
        CASE WHEN v_has_users THEN 'auth.users rows whose created_at is in the range, counted again here' ELSE 'auth.users: ' || NO_TABLE END),
        public.analytics_outcome_row('sign_ups_days', 'Sign-ups sparkline, its days summed', 'card',
        CASE WHEN v_ex ? 'sign_ups' THEN (SELECT coalesce(sum((x->>'n')::bigint), 0)::bigint FROM jsonb_array_elements(coalesce(v_ex->'sign_ups'->'daily', '[]'::jsonb)) x) END, s,
        'the Sign-ups sparkline: accounts per owner''s day (America/New_York), summed over the range',
        CASE WHEN v_has_users THEN 'auth.users rows whose created_at is in the range' ELSE 'auth.users: ' || NO_TABLE END));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('sign_ups_card', 'Sign-ups card', 'card', SQLERRM),
                                    public.analytics_outcome_failed('sign_ups_days', 'Sign-ups sparkline, its days summed', 'card', SQLERRM));
  END;
  BEGIN
    IF v_ev_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('sign_up_events', 'Sign-ups the site recorded', 'events', 'analytics_events: ' || v_ev_err));
    ELSE
      s := NULL; x1 := NULL;
      IF v_has_users THEN
        EXECUTE $q$SELECT count(*), count(*) FILTER (WHERE EXISTS (SELECT 1 FROM public.analytics_events e WHERE e.user_id = u.id AND e.name = 'sign_up'))
                     FROM auth.users u WHERE u.created_at >= $1 AND u.created_at < $2$q$ INTO s, x1 USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('sign_up_events', 'Sign-ups the site recorded', 'events',
        v_ev.sign_up_members, s,
        'members with a sign_up event in the range, each once, Humans only (a sign_up event with no member, which the conversion table counts by browser, is in events without member)',
        CASE WHEN v_has_users THEN 'auth.users rows created in the range: an account made where the site was not recording (analytics declined, another app, the API) has no event' ELSE 'auth.users: ' || NO_TABLE END,
        jsonb_build_object('events', v_ev.sign_up_events, 'events_without_member', v_ev.sign_up_no_member,
                           'accounts_with_an_event', x1, 'accounts_without_an_event', s - x1)));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('sign_up_events', 'Sign-ups the site recorded', 'events', SQLERRM));
  END;

  -- ── upgrades and purchases (counted, never detailed) ──
  BEGIN
    IF v_ex_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('checkouts_card', 'Checkouts started card', 'card', 'analytics_existing: ' || v_ex_err));
    ELSE
      s := NULL;
      IF to_regclass('public.checkout_starts') IS NOT NULL THEN
        EXECUTE 'SELECT count(*) FROM public.checkout_starts c WHERE c.created_at >= $1 AND c.created_at < $2' INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('checkouts_card', 'Checkouts started card', 'card',
        CASE WHEN v_ex ? 'checkout_starts' THEN (SELECT coalesce(sum((x->>'starts')::bigint), 0)::bigint FROM jsonb_array_elements(v_ex->'checkout_starts') x) END, s,
        'the Checkouts started table: its Starts column summed (it lists at most 200 product and page rows)',
        CASE WHEN s IS NOT NULL THEN 'checkout_starts rows created in the range' ELSE 'checkout_starts: ' || NO_TABLE END,
        jsonb_build_object('list_cap', 200)));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('checkouts_card', 'Checkouts started card', 'card', SQLERRM));
  END;
  -- Purchases and Pro upgrades: the funnel table's rows counted from ab_test_events itself (the
  -- Funnel events list shows them only among its 500 largest groups, where a few purchases sort last).
  BEGIN
    IF v_pay_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('purchases', 'Purchases (funnel events)', 'events', 'webhook_events: ' || v_pay_err),
                                      public.analytics_outcome_failed('upgrades', 'Pro upgrades', 'events', 'webhook_events: ' || v_pay_err));
    ELSE
      ab_buy := NULL; ab_buy_test := NULL; ab_pro := NULL; ab_pro_test := NULL;
      IF to_regclass('public.ab_test_events') IS NOT NULL THEN
        EXECUTE $q$SELECT count(*) FILTER (WHERE test_name = 'conversion_funnel' AND variant = 'purchase_completed'),
                          count(*) FILTER (WHERE test_name = 'conversion_funnel' AND variant = 'purchase_completed' AND metadata->>'stripeSessionId' LIKE 'cs\_test\_%'),
                          count(*) FILTER (WHERE test_name = 'product_conversion' AND variant = 'pro'),
                          count(*) FILTER (WHERE test_name = 'product_conversion' AND variant = 'pro' AND metadata->>'stripeSessionId' LIKE 'cs\_test\_%')
                     FROM public.ab_test_events
                    WHERE created_at >= $1 AND created_at < $2
                      AND ((test_name = 'conversion_funnel' AND variant = 'purchase_completed') OR (test_name = 'product_conversion' AND variant = 'pro'))$q$
          INTO ab_buy, ab_buy_test, ab_pro, ab_pro_test USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('purchases', 'Purchases (funnel events)', 'events',
        ab_buy, pay_live,
        'conversion_funnel purchase_completed rows in ab_test_events in the range (the Funnel events table; the payment webhook and the success page write one per paid session), test-session rows included',
        CASE WHEN v_has_hooks THEN 'paid Stripe checkout sessions in webhook_events (checkout.session.completed or async_payment_succeeded, payment_status paid), one per session at its first paid event; test-mode sessions left out'
             ELSE 'webhook_events: ' || NO_TABLE END,
        jsonb_build_object('test_session_rows', ab_buy_test,
          'shown_in_funnel_table', CASE WHEN v_ex ? 'ab_events' THEN (SELECT sum((x->>'events')::bigint) FROM jsonb_array_elements(v_ex->'ab_events') x
                                       WHERE x->>'test_name' = 'conversion_funnel' AND x->>'variant' = 'purchase_completed') END)
          || CASE WHEN v_has_hooks THEN jsonb_build_object('test_mode_left_out', pay_test, 'refunded_or_disputed_later', pay_refunded, 'one_time', pay_one_time) ELSE '{}'::jsonb END),
        public.analytics_outcome_row('upgrades', 'Pro upgrades', 'events',
        ab_pro, pay_pro,
        'product_conversion pro rows in ab_test_events in the range (the payment webhook writes one per paid Pro session), test-session rows included',
        CASE WHEN v_has_hooks THEN 'paid Stripe sessions in webhook_events whose product is pro_subscription (checkout_starts, else the session''s own metadata); test mode left out'
             ELSE 'webhook_events: ' || NO_TABLE END,
        jsonb_build_object('test_session_rows', ab_pro_test)));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('purchases', 'Purchases (funnel events)', 'events', SQLERRM),
                                    public.analytics_outcome_failed('upgrades', 'Pro upgrades', 'events', SQLERRM));
  END;
  BEGIN
    IF v_ev_err IS NOT NULL OR v_pay_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('purchases_in_visits', 'Purchases the site recorded', 'events', coalesce('analytics_events: ' || v_ev_err, 'webhook_events: ' || v_pay_err)));
    ELSE
      out := out || jsonb_build_array(public.analytics_outcome_row('purchases_in_visits', 'Purchases the site recorded', 'events',
        v_ev.purchases_seen, pay_one_time,
        'funnel:conversion_funnel.purchase_completed visitor events, one per Stripe session they name (the last step of Scan → checkout → purchase), Humans only, test sessions included: only a buyer whose success page loaded and who allows analytics',
        CASE WHEN v_has_hooks THEN 'paid one-time Stripe sessions (mode payment) in webhook_events, test mode left out' ELSE 'webhook_events: ' || NO_TABLE END,
        jsonb_build_object('events', v_ev.purchase_events, 'test_sessions', v_ev.purchase_test_sessions)));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('purchases_in_visits', 'Purchases the site recorded', 'events', SQLERRM));
  END;

  -- ── Check fits ──
  BEGIN
    out := out || jsonb_build_array(CASE WHEN v_ov_err IS NOT NULL
      THEN public.analytics_outcome_failed('fits', 'Check fits card', 'events', 'analytics_overview: ' || v_ov_err)
      ELSE public.analytics_outcome_row('fits', 'Check fits card', 'events', (v_ov->>'fits')::bigint, NULL,
        'the Check fits card: check_fit_scored events (a score came back), Humans only',
        'none: job-fit keeps no row per score. Its only trace is the allowance counter in rate_limits (job-board-fit), restarted each window and swept after 24 hours, so the scores cannot be recounted from a table') END);
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('fits', 'Check fits card', 'events', SQLERRM));
  END;

  -- ── applies and the tracker ──
  BEGIN
    IF v_ov_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('applies', 'Apply clicks card', 'events', 'analytics_overview: ' || v_ov_err));
    ELSE
      s := NULL;
      IF to_regclass('public.job_board_search_clicks') IS NOT NULL THEN
        EXECUTE $q$SELECT count(*) FROM public.job_board_search_clicks c WHERE c.kind = 'apply' AND c.at >= $1 AND c.at < $2$q$ INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('applies', 'Apply clicks card', 'events', (v_ov->>'applies')::bigint, s,
        'the Apply clicks card: apply_click events, Humans only, from visitors who allow analytics or are counted cookieless',
        CASE WHEN s IS NOT NULL THEN 'job_board_search_clicks rows of kind apply in the range: the board writes one per apply click it is told of, robots included, within one address''s hourly allowance'
             ELSE 'job_board_search_clicks: ' || NO_TABLE END));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('applies', 'Apply clicks card', 'events', SQLERRM));
  END;
  BEGIN
    IF v_ex_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('tracker_card', 'Tracker rows added', 'card', 'analytics_existing: ' || v_ex_err));
    ELSE
      s := NULL;
      IF to_regclass('public.user_applications') IS NOT NULL THEN
        EXECUTE 'SELECT count(*) FROM public.user_applications a WHERE a.created_at >= $1 AND a.created_at < $2' INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('tracker_card', 'Tracker rows added', 'card',
        CASE WHEN v_ex ? 'tracker' THEN (SELECT coalesce(sum((x->>'added_in_range')::bigint), 0)::bigint FROM jsonb_array_elements(v_ex->'tracker') x) END, s,
        'the Tracker stages table: Added in range summed over the stages',
        CASE WHEN s IS NOT NULL THEN 'user_applications rows created in the range (a row deleted since is gone from both)' ELSE 'user_applications: ' || NO_TABLE END));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('tracker_card', 'Tracker rows added', 'card', SQLERRM));
  END;
  BEGIN
    IF v_ev_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('tracker_from_postings', 'Jobs saved from a posting', 'events', 'analytics_events: ' || v_ev_err));
    ELSE
      s := NULL;
      IF to_regclass('public.user_applications') IS NOT NULL THEN
        EXECUTE 'SELECT count(*) FROM public.user_applications a WHERE a.job_id IS NOT NULL AND a.created_at >= $1 AND a.created_at < $2' INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('tracker_from_postings', 'Jobs saved from a posting', 'events',
        v_ev.saved + v_ev.applied_marked, s,
        'job_saved events (the Jobs saved card) plus applied_marked events (a posting marked Applied as it is saved), Humans only',
        CASE WHEN s IS NOT NULL THEN 'user_applications rows created in the range that name a board posting (job_id), at any stage now; a row deleted since is gone' ELSE 'user_applications: ' || NO_TABLE END,
        jsonb_build_object('jobs_saved_card', (v_ov->>'saves')::bigint, 'job_saved', v_ev.saved, 'applied_marked', v_ev.applied_marked)));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('tracker_from_postings', 'Jobs saved from a posting', 'events', SQLERRM));
  END;

  -- ── alerts and saved searches ──
  BEGIN
    IF v_ex_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('email_alerts_card', 'Email alerts created', 'card', 'analytics_existing: ' || v_ex_err));
    ELSE
      s := NULL;
      IF to_regclass('public.job_alerts') IS NOT NULL THEN
        EXECUTE 'SELECT count(*) FROM public.job_alerts a WHERE a.created_at >= $1 AND a.created_at < $2' INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('email_alerts_card', 'Email alerts created', 'card',
        CASE WHEN v_ex ? 'email_alerts' THEN (SELECT coalesce(sum((x->>'created_in_range')::bigint), 0)::bigint FROM jsonb_array_elements(v_ex->'email_alerts') x) END, s,
        'the job alerts table: Created in range summed over the statuses',
        CASE WHEN s IS NOT NULL THEN 'job_alerts rows created in the range' ELSE 'job_alerts: ' || NO_TABLE END));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('email_alerts_card', 'Email alerts created', 'card', SQLERRM));
  END;
  BEGIN
    IF v_ev_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('alert_requests', 'Alert sign-ups the site recorded', 'events', 'analytics_events: ' || v_ev_err));
    ELSE
      s := NULL;
      IF to_regclass('public.job_alerts') IS NOT NULL THEN
        EXECUTE 'SELECT count(*) FROM public.job_alerts a WHERE a.created_at >= $1 AND a.created_at < $2' INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('alert_requests', 'Alert sign-ups the site recorded', 'events',
        v_ev.alerts_sent, s,
        'funnel:job_board.alert_sent_* events (the server accepted an email alert sign-up), Humans only',
        CASE WHEN s IS NOT NULL THEN 'job_alerts rows created in the range: the same address asking again for the same search updates its row, so events can pass rows' ELSE 'job_alerts: ' || NO_TABLE END));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('alert_requests', 'Alert sign-ups the site recorded', 'events', SQLERRM));
  END;
  BEGIN
    IF v_ev_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('alert_confirmations', 'Alert confirmations the site recorded', 'events', 'analytics_events: ' || v_ev_err));
    ELSE
      s := NULL;
      IF to_regclass('public.job_alerts') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'job_alerts' AND column_name = 'confirmed_at') THEN
        EXECUTE 'SELECT count(*) FROM public.job_alerts a WHERE a.confirmed_at >= $1 AND a.confirmed_at < $2' INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('alert_confirmations', 'Alert confirmations the site recorded', 'events',
        v_ev.alerts_confirmed, s,
        'funnel:job_board.alert_confirmed events (the confirm page said the alert is on), Humans only',
        CASE WHEN s IS NOT NULL THEN 'job_alerts rows whose confirmed_at is in the range' ELSE 'job_alerts.confirmed_at: ' || NO_TABLE END));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('alert_confirmations', 'Alert confirmations the site recorded', 'events', SQLERRM));
  END;
  BEGIN
    IF v_ex_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('saved_searches_card', 'Saved searches created', 'card', 'analytics_existing: ' || v_ex_err));
    ELSE
      s := NULL;
      IF to_regclass('public.user_job_searches') IS NOT NULL THEN
        EXECUTE 'SELECT count(*) FROM public.user_job_searches j WHERE j.created_at >= $1 AND j.created_at < $2' INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('saved_searches_card', 'Saved searches created', 'card',
        (v_ex->'saved_searches'->>'created')::bigint, s,
        'the Saved searches line: created in the range',
        CASE WHEN s IS NOT NULL THEN 'user_job_searches rows created in the range' ELSE 'user_job_searches: ' || NO_TABLE END));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('saved_searches_card', 'Saved searches created', 'card', SQLERRM));
  END;
  BEGIN
    IF v_ev_err IS NOT NULL THEN
      out := out || jsonb_build_array(public.analytics_outcome_failed('saved_search_events', 'Saved searches the site recorded', 'events', 'analytics_events: ' || v_ev_err));
    ELSE
      s := NULL;
      IF to_regclass('public.user_job_searches') IS NOT NULL THEN
        EXECUTE 'SELECT count(*) FROM public.user_job_searches j WHERE j.created_at >= $1 AND j.created_at < $2' INTO s USING p_from, p_to;
      END IF;
      out := out || jsonb_build_array(public.analytics_outcome_row('saved_search_events', 'Saved searches the site recorded', 'events',
        v_ev.saved_searches, s,
        'saved_search_created events (a member saved a search with its alert on), Humans only',
        CASE WHEN s IS NOT NULL THEN 'user_job_searches rows created in the range (any other way a search is saved has no event)' ELSE 'user_job_searches: ' || NO_TABLE END));
    END IF;
  EXCEPTION WHEN OTHERS THEN
    out := out || jsonb_build_array(public.analytics_outcome_failed('saved_search_events', 'Saved searches the site recorded', 'events', SQLERRM));
  END;

  RETURN jsonb_build_object(
    'from', p_from, 'to', p_to, 'as_of', now(),
    'outcomes', out,
    'summary', (SELECT jsonb_build_object(
        'checked', count(*),
        'match', count(*) FILTER (WHERE o->>'status' = 'match'),
        'differ', count(*) FILTER (WHERE o->>'status' = 'differ'),
        'card_differ', count(*) FILTER (WHERE o->>'status' = 'differ' AND o->>'kind' = 'card'),
        'no_source', count(*) FILTER (WHERE o->>'status' = 'no_source'),
        'failed', count(*) FILTER (WHERE o->>'status' = 'failed'))
      FROM jsonb_array_elements(out) o));
END;
$$;

-- ── grants: the service role only ───────────────────────────────────────────
REVOKE ALL ON FUNCTION public.analytics_outcome_row(text,text,text,bigint,bigint,text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_outcome_row(text,text,text,bigint,bigint,text,text,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_outcome_failed(text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_outcome_failed(text,text,text,text) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_outcomes_reconcile(timestamp with time zone,timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_outcomes_reconcile(timestamp with time zone,timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_searches(timestamp with time zone,timestamp with time zone,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_searches(timestamp with time zone,timestamp with time zone,jsonb,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_insights(timestamp with time zone,timestamp with time zone,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_insights(timestamp with time zone,timestamp with time zone,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_conversion(timestamp with time zone,timestamp with time zone,jsonb,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_conversion(timestamp with time zone,timestamp with time zone,jsonb,text,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_mark_days(timestamp with time zone[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_mark_days(timestamp with time zone[]) TO service_role;
DO $grants$
DECLARE
  f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'analytics\_%' LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END
$grants$;

-- ── self-check ──────────────────────────────────────────────────────────────
DO $check$
DECLARE
  f regprocedure;
  r jsonb;
  i integer;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'analytics\_%' LOOP
    IF has_function_privilege('anon', f::oid, 'EXECUTE') OR has_function_privilege('authenticated', f::oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'self-check: a client role can call %', f;
    END IF;
  END LOOP;
  -- R6-01: no reader counts a refused, failed or unscored check as a Check fit.
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
              WHERE n.nspname = 'public' AND p.proname IN ('analytics_searches', 'analytics_insights', 'analytics_conversion')
                AND p.prosrc LIKE '%LIKE ''check\_fit\%''%') THEN
    RAISE EXCEPTION 'self-check: a reader still counts every check_fit_* event as a Check fit';
  END IF;
  -- R6-03: many instants of one day, read on a moving clock, mark that day once (written and undone here).
  BEGIN
    FOR i IN 1 .. 20 LOOP
      PERFORM public.analytics_mark_days(ARRAY(SELECT '1990-01-01 12:00:00+00'::timestamptz + g * interval '1 second' FROM generate_series(1, 500) g));
    END LOOP;
    IF (SELECT dirty_n FROM public.analytics_rollup_days WHERE day = '1990-01-01') <> 20 THEN
      RAISE EXCEPTION 'self-check: analytics_mark_days did not mark the day once per call';
    END IF;
    RAISE EXCEPTION 'r6-mark-days-selfcheck-rollback';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'r6-mark-days-selfcheck-rollback' THEN RAISE; END IF;
  END;
  -- The reconciler answers every outcome for the last hour, and none fails.
  r := public.analytics_outcomes_reconcile(now() - interval '1 hour', now());
  IF jsonb_array_length(r->'outcomes') <> 16 THEN
    RAISE EXCEPTION 'self-check: the reconciler answered % outcomes, not 16', jsonb_array_length(r->'outcomes');
  END IF;
  IF (r->'summary'->>'failed')::int <> 0 THEN
    RAISE EXCEPTION 'self-check: an outcome could not be read: %', (SELECT string_agg(o->>'key' || ': ' || coalesce(o->>'error', ''), '; ')
      FROM jsonb_array_elements(r->'outcomes') o WHERE o->>'status' = 'failed');
  END IF;
END
$check$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it adds one service-role-only reader and three pure helpers for the owner dashboard (reviewed 2026-12-31, feat/1230-get-found-r41).
-- GET FOUND ROUND 41: WHERE VISITORS COME FROM AND WHAT THEY DO (plan
-- ~/.config/resumebooster/get-found-50-rounds-2026-12-30.md, rounds 41-43:
-- "referrer + landing-page funnel in owner dashboard, per-lander
-- visits/sign-ups, weekly report").
--
-- Applies after 20261227100000 (analytics_events, analytics_scope,
-- analytics_actor, analytics_is_search) and 20261228100000. Reads only what is
-- already recorded; adds no table, column, index or event, and edits no
-- earlier function. Every statement is CREATE OR REPLACE: safe to run again.
--
-- WHAT IT ADDS.
--   analytics_landing_family(path)   the kind of page a visit landed on:
--       home, board (/jobs), posting, company, field, field_city, city
--       (/jobs/in/<city>), hub (remote, entry-level, part-time,
--       second-chance, no-degree), study (ghost index, entry-level index,
--       hiring trends, pay transparency, /research/*), alert_pages, other,
--       unknown (no path recorded).
--   analytics_referrer_group(class, utm_source, utm_medium)   where the visit
--       came from: partner (a job-widget link, utm_medium=widget), shared_link
--       (utm_source=share: our Copy link / Share / Email it), then the
--       browser's own source class: search, ai, social, email, paid,
--       other_site (referral), direct; unknown when none was recorded.
--   analytics_referrer_host(referrer)   the referring host, lower case, no www.
--   analytics_get_found(p_from, p_to, p_filter, p_limit)   the owner's reader.
--
-- THE UNIT IS A VISIT (session_id), counted once. A visit belongs to the range
-- when its FIRST session_start is in it (a reload in the same visit sends
-- session_start again: only the first one names the landing page and the
-- source, and a visit begun before p_from is not a visit of this range). Each
-- stage is a visit in which it happened at least once in the range: so a stage
-- can never be swallowed by another (the 2026-09-27 funnel lesson) and nothing
-- is counted twice. The stages:
--   searched        a board search the visitor ran (analytics_is_search)
--   alert_signups   the server accepted a job-alert sign-up
--                   (funnel:job_board.alert_sent_<surface>)
--   alert_confirmed of those visits, the ones whose sign-up a confirmation
--                   (funnel:job_board.alert_confirmed, same browser, in the
--                   range) followed; each confirmation goes to the latest
--                   sign-up before it, so one confirmation is never two
--                   visits'. A confirmation in another browser, or from a
--                   visitor recorded cookieless, cannot be joined: it is
--                   counted in unattributed.confirmations, and the alerts
--                   table's own count (alerts_table) is beside it.
--   shared          posting_share or page_share (Copy link, Share, Email it)
--   applied         an apply_click out to the employer
--   signed_up       an account sign_up
-- Bots are left out unless p_filter.humans_only is false. The dashboard's
-- other filters (source, country, device, signed in) are read on the visit's
-- first session_start, not on each event (see the reader).
--   shared is recorded on postings (posting_share); other pages record
--   page_share only once their share control is published: shares_recorded
--   says whether the window holds one, and the panel says so once.
--
-- WHO CAN CALL. The service role only (the analytics-dashboard function,
-- behind the owner's admin key). PUBLIC, anon and authenticated are revoked on
-- each function by name below, and none is on the client-callable list.
--
-- UNDO: DROP FUNCTION analytics_get_found(timestamptz, timestamptz, jsonb,
-- integer), analytics_landing_family(text), analytics_referrer_group(text,
-- text, text), analytics_referrer_host(text).

-- ── helpers ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.analytics_landing_family(p_path text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH p AS (
    SELECT CASE WHEN nullif(btrim(coalesce(p_path, '')), '') IS NULL THEN NULL
                ELSE lower(rtrim(split_part(split_part(btrim(p_path), '?', 1), '#', 1), '/')) END AS x
  )
  SELECT CASE
    WHEN x IS NULL THEN 'unknown'
    WHEN x = '' THEN 'home'
    WHEN x = '/jobs' THEN 'board'
    WHEN x LIKE '/jobs/posting/%' THEN 'posting'
    WHEN x LIKE '/jobs/company/%' OR x = '/companies' OR x LIKE '/companies/%' THEN 'company'
    WHEN x ~ '^/jobs/field/[^/]+/[^/]+$' THEN 'field_city'
    WHEN x ~ '^/jobs/field/[^/]+$' THEN 'field'
    WHEN x ~ '^/jobs/in/[^/]+$' THEN 'city'
    WHEN x IN ('/jobs/remote', '/jobs/entry-level', '/jobs/part-time', '/jobs/second-chance', '/jobs/no-degree') THEN 'hub'
    WHEN x IN ('/ghost-job-index', '/entry-level-index', '/hiring-trends', '/pay-transparency') OR x LIKE '/research/%' THEN 'study'
    WHEN x IN ('/job-alerts', '/alerts/confirm', '/email/unsubscribe') THEN 'alert_pages'
    ELSE 'other' END
  FROM p
$$;

CREATE OR REPLACE FUNCTION public.analytics_referrer_group(p_source_class text, p_utm_source text, p_utm_medium text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE
    WHEN lower(btrim(coalesce(p_utm_medium, ''))) = 'widget' THEN 'partner'
    WHEN lower(btrim(coalesce(p_utm_source, ''))) = 'share' THEN 'shared_link'
    WHEN p_source_class = 'organic' THEN 'search'
    WHEN p_source_class = 'ai' THEN 'ai'
    WHEN p_source_class = 'social' THEN 'social'
    WHEN p_source_class = 'email' THEN 'email'
    WHEN p_source_class = 'paid' THEN 'paid'
    WHEN p_source_class = 'referral' THEN 'other_site'
    WHEN p_source_class = 'direct' THEN 'direct'
    ELSE 'unknown' END
$$;

CREATE OR REPLACE FUNCTION public.analytics_referrer_host(p_referrer text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT nullif(regexp_replace(lower(substring(btrim(coalesce(p_referrer, '')) FROM '^[A-Za-z][A-Za-z0-9+.-]*://([^/:?#@]+)')), '^www\.', ''), '')
$$;

-- ── the reader ──────────────────────────────────────────────────────────────
-- The dashboard's filters (source, country, device, signed in) are applied to
-- the VISIT, by its first session_start, never event by event: a confirmation
-- is made in another visit (the mail's link: an email visit), and a reload
-- restamps the rest of a visit with its own source, so an event-by-event
-- filter would drop them. Bots (humans_only) are left out event by event, as
-- everywhere. Only session_start and the stage events (each named) are read,
-- with the columns used.
CREATE OR REPLACE FUNCTION public.analytics_get_found(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  v_filter jsonb := coalesce(p_filter, '{}'::jsonb);
  v_humans boolean := coalesce((coalesce(p_filter, '{}'::jsonb)->>'humans_only')::boolean, true);
  v_segmented boolean := nullif(coalesce(p_filter, '{}'::jsonb)->>'source', '') IS NOT NULL OR nullif(coalesce(p_filter, '{}'::jsonb)->>'country', '') IS NOT NULL
                         OR nullif(coalesce(p_filter, '{}'::jsonb)->>'device', '') IS NOT NULL OR nullif(coalesce(p_filter, '{}'::jsonb)->>'signed_in', '') IS NOT NULL;
  v jsonb;
  v_alerts jsonb := jsonb_build_object('available', false, 'reason', 'public.job_alerts does not exist');
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_from >= p_to THEN
    RAISE EXCEPTION 'analytics_get_found: p_from must be before p_to';
  END IF;

  WITH ev AS MATERIALIZED (
    SELECT e.event_id, e.at, e.seq, e.name, e.session_id, e.visitor_id, e.user_id, e.route, e.country, e.device,
           coalesce(e.source_class, e.props->'touch'->>'source_class') AS cls,
           coalesce(e.utm_source, e.props->'touch'->>'utm_source') AS us,
           coalesce(e.utm_medium, e.props->'touch'->>'utm_medium') AS um,
           coalesce(e.referrer, e.props->'touch'->>'referrer') AS ref,
           e.props->'touch'->>'landing' AS landing,
           public.analytics_is_search(e.name, jsonb_build_object('kind', e.props->>'kind'), v_filter) AS is_search,
           e.name LIKE 'funnel:job\_board.alert\_sent\_%' AS is_alert,
           e.name IN ('funnel:job_board.posting_share', 'funnel:job_board.page_share') AS is_share
      FROM public.analytics_events e
     WHERE e.at >= p_from AND e.at < p_to
       AND (NOT v_humans OR NOT e.is_bot)
       -- Every name listed, so each arm can use the (name, at) index; the alert
       -- surfaces are JobAlertSignup's (board, scan, page, posting, dialog) and
       -- round 32's lander. A new surface is added here.
       AND e.name IN ('session_start', 'board_search', 'apply_click', 'sign_up', 'funnel:job_board.posting_share',
                      'funnel:job_board.page_share', 'funnel:job_board.alert_confirmed',
                      'funnel:job_board.alert_sent_board', 'funnel:job_board.alert_sent_scan', 'funnel:job_board.alert_sent_page',
                      'funnel:job_board.alert_sent_posting', 'funnel:job_board.alert_sent_dialog', 'funnel:job_board.alert_sent_lander')
  ), firsts AS (
    SELECT DISTINCT ON (e.session_id) e.*
      FROM ev e
     WHERE e.name = 'session_start' AND e.session_id IS NOT NULL
     ORDER BY e.session_id, e.at, coalesce(e.seq, 0), e.event_id
  ), starts AS (
    -- A visit begun before the range (its first session_start earlier) is not
    -- this range's, even if a reload sent session_start again inside it.
    -- kept: the visit passes the dashboard's filters, read on its first row.
    SELECT f.session_id, f.at AS started_at, f.visitor_id,
           public.analytics_actor(f.user_id, f.visitor_id) AS actor,
           public.analytics_landing_family(coalesce(f.route, f.landing)) AS family,
           public.analytics_referrer_group(f.cls, f.us, f.um) AS grp,
           CASE WHEN public.analytics_referrer_group(f.cls, f.us, f.um) = 'partner'
                THEN coalesce(nullif(lower(btrim(f.us)), ''), '(none)')
                ELSE coalesce(public.analytics_referrer_host(f.ref), '(none)') END AS host,
           ((nullif(v_filter->>'source', '') IS NULL OR f.cls = v_filter->>'source')
            AND (nullif(v_filter->>'country', '') IS NULL OR f.country = upper(v_filter->>'country'))
            AND (nullif(v_filter->>'device', '') IS NULL OR f.device = v_filter->>'device')
            AND (nullif(v_filter->>'signed_in', '') IS NULL OR ((v_filter->>'signed_in') = 'yes') = (f.user_id IS NOT NULL))) AS kept
      FROM firsts f
     WHERE NOT EXISTS (SELECT 1 FROM public.analytics_events x
                        WHERE x.session_id = f.session_id AND x.name = 'session_start' AND x.at < p_from)
  ), per AS (
    SELECT s.session_id, bool_or(e.is_search) AS searched, bool_or(e.is_alert) AS alerted, bool_or(e.is_share) AS shared,
           bool_or(e.name = 'apply_click') AS applied, bool_or(e.name = 'sign_up') AS signed_up
      FROM starts s JOIN ev e ON e.session_id = s.session_id
     GROUP BY 1
  ), signups AS (
    -- Every visit of the range, filtered or not: a confirmation goes to the
    -- latest sign-up before it in that browser, whichever visit that was.
    SELECT e.session_id, e.visitor_id, e.at
      FROM ev e JOIN starts s ON s.session_id = e.session_id
     WHERE e.is_alert AND e.visitor_id IS NOT NULL
  ), conf_to AS (
    SELECT c.event_id, c.session_id AS own_session, c.cls, c.country, c.device, c.user_id, x.session_id
      FROM ev c
      LEFT JOIN LATERAL (SELECT su.session_id FROM signups su
                          WHERE su.visitor_id = c.visitor_id AND su.at <= c.at
                          ORDER BY su.at DESC, su.session_id LIMIT 1) x ON true
     WHERE c.name = 'funnel:job_board.alert_confirmed'
  ), vis AS (
    SELECT s.session_id, s.actor, s.family, s.grp, s.host,
           coalesce(p.searched, false) AS searched, coalesce(p.alerted, false) AS alerted,
           EXISTS (SELECT 1 FROM conf_to c WHERE c.session_id = s.session_id) AS confirmed,
           coalesce(p.shared, false) AS shared, coalesce(p.applied, false) AS applied, coalesce(p.signed_up, false) AS signed_up
      FROM starts s LEFT JOIN per p USING (session_id)
     WHERE s.kept
  ), lone AS (
    -- Stage events of the range that belong to no visit begun in it; they have
    -- no visit to filter by, so the filters are read on their own row.
    SELECT e.* FROM ev e
     WHERE e.name <> 'session_start' AND e.name <> 'funnel:job_board.alert_confirmed'
       AND (e.session_id IS NULL OR NOT EXISTS (SELECT 1 FROM starts s WHERE s.session_id = e.session_id))
       AND (nullif(v_filter->>'source', '') IS NULL OR e.cls = v_filter->>'source')
       AND (nullif(v_filter->>'country', '') IS NULL OR e.country = upper(v_filter->>'country'))
       AND (nullif(v_filter->>'device', '') IS NULL OR e.device = v_filter->>'device')
       AND (nullif(v_filter->>'signed_in', '') IS NULL OR ((v_filter->>'signed_in') = 'yes') = (e.user_id IS NOT NULL))
  ), unjoined AS (
    SELECT c.* FROM conf_to c
     WHERE c.session_id IS NULL
       AND (nullif(v_filter->>'source', '') IS NULL OR c.cls = v_filter->>'source')
       AND (nullif(v_filter->>'country', '') IS NULL OR c.country = upper(v_filter->>'country'))
       AND (nullif(v_filter->>'device', '') IS NULL OR c.device = v_filter->>'device')
       AND (nullif(v_filter->>'signed_in', '') IS NULL OR ((v_filter->>'signed_in') = 'yes') = (c.user_id IS NOT NULL))
  ), groups(key, label, ord) AS (
    VALUES ('search', 'Search engines', 1), ('ai', 'AI assistants', 2), ('social', 'Social', 3),
           ('partner', 'Partner sites (job widget links)', 4), ('shared_link', 'Shared links (Copy link, Share, Email it)', 5),
           ('email', 'Email (alerts, digests)', 6), ('paid', 'Paid', 7), ('other_site', 'Other sites', 8),
           ('direct', 'Direct (no referrer)', 9), ('unknown', 'Source not recorded', 10)
  ), families(key, label, ord) AS (
    VALUES ('home', 'Home', 1), ('board', 'Job board (/jobs)', 2), ('posting', 'Postings', 3), ('company', 'Company pages', 4),
           ('field', 'Field pages', 5), ('field_city', 'Field × city pages', 6), ('city', 'City pages (/jobs/in/<city>, once routed)', 7),
           ('hub', 'Hubs (remote, entry-level, part-time, second-chance, no-degree)', 8), ('study', 'Studies', 9),
           ('alert_pages', 'Alert pages (sign-up, confirm, unsubscribe)', 10), ('other', 'Other pages', 11),
           ('unknown', 'Landing page not recorded', 12)
  ), page_shares AS (
    SELECT EXISTS (SELECT 1 FROM ev WHERE name = 'funnel:job_board.page_share') AS seen
  )
  SELECT jsonb_build_object(
    'totals', (SELECT jsonb_build_object(
        'visits', count(*), 'people', count(DISTINCT actor), 'searched', count(*) FILTER (WHERE searched),
        'alert_signups', count(*) FILTER (WHERE alerted), 'alert_confirmed', count(*) FILTER (WHERE confirmed),
        'shared', count(*) FILTER (WHERE shared), 'applied', count(*) FILTER (WHERE applied),
        'signed_up', count(*) FILTER (WHERE signed_up)) FROM vis),
    'by_group', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'key', g.key, 'label', g.label, 'visits', coalesce(a.visits, 0), 'people', coalesce(a.people, 0),
        'searched', coalesce(a.searched, 0), 'alert_signups', coalesce(a.alerted, 0), 'alert_confirmed', coalesce(a.confirmed, 0),
        'shared', coalesce(a.shared, 0), 'applied', coalesce(a.applied, 0), 'signed_up', coalesce(a.signed_up, 0)) ORDER BY g.ord), '[]'::jsonb)
        FROM groups g LEFT JOIN (
          SELECT grp, count(*) AS visits, count(DISTINCT actor) AS people, count(*) FILTER (WHERE searched) AS searched,
                 count(*) FILTER (WHERE alerted) AS alerted, count(*) FILTER (WHERE confirmed) AS confirmed,
                 count(*) FILTER (WHERE shared) AS shared, count(*) FILTER (WHERE applied) AS applied,
                 count(*) FILTER (WHERE signed_up) AS signed_up
            FROM vis GROUP BY grp) a ON a.grp = g.key),
    -- Shared is per visit, whatever page the share was made on: a posting
    -- records its share (posting_share), other pages only once their share
    -- control sends page_share (shares_recorded.page_share says whether this
    -- window holds one). The gap is the same for every row, so it is said once.
    'by_family', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'key', f.key, 'label', f.label, 'visits', coalesce(a.visits, 0), 'people', coalesce(a.people, 0),
        'searched', coalesce(a.searched, 0), 'alert_signups', coalesce(a.alerted, 0), 'alert_confirmed', coalesce(a.confirmed, 0),
        'shared', coalesce(a.shared, 0),
        'applied', coalesce(a.applied, 0), 'signed_up', coalesce(a.signed_up, 0)) ORDER BY f.ord), '[]'::jsonb)
        FROM families f LEFT JOIN (
          SELECT family, count(*) AS visits, count(DISTINCT actor) AS people, count(*) FILTER (WHERE searched) AS searched,
                 count(*) FILTER (WHERE alerted) AS alerted, count(*) FILTER (WHERE confirmed) AS confirmed,
                 count(*) FILTER (WHERE shared) AS shared, count(*) FILTER (WHERE applied) AS applied,
                 count(*) FILTER (WHERE signed_up) AS signed_up
            FROM vis GROUP BY family) a ON a.family = f.key),
    'shares_recorded', jsonb_build_object('posting_share', true, 'page_share', (SELECT seen FROM page_shares)),
    'by_host', (SELECT coalesce(jsonb_agg(t ORDER BY t.visits DESC, t.grp_ord, t.host), '[]'::jsonb) FROM (
        SELECT v.grp AS "group", g.label AS group_label, g.ord AS grp_ord, v.host, count(*) AS visits, count(DISTINCT v.actor) AS people,
               count(*) FILTER (WHERE v.alerted) AS alert_signups, count(*) FILTER (WHERE v.confirmed) AS alert_confirmed,
               count(*) FILTER (WHERE v.shared) AS shared, count(*) FILTER (WHERE v.applied) AS applied
          FROM vis v JOIN groups g ON g.key = v.grp
         GROUP BY v.grp, g.label, g.ord, v.host
         ORDER BY count(*) DESC, g.ord, v.host LIMIT v_lim) t),
    'hosts', (SELECT count(*) FROM (SELECT DISTINCT grp, host FROM vis) h),
    'family_by_group', (SELECT coalesce(jsonb_agg(jsonb_build_object('family', t.family, 'group', t.grp, 'visits', t.visits)
        ORDER BY t.family, t.grp), '[]'::jsonb)
        FROM (SELECT family, grp, count(*) AS visits FROM vis GROUP BY 1, 2) t),
    'alert_surfaces', (SELECT coalesce(jsonb_agg(jsonb_build_object('surface', t.surface, 'visits', t.visits) ORDER BY t.visits DESC, t.surface), '[]'::jsonb)
        FROM (SELECT substring(e.name FROM 'alert\_sent\_(.*)$') AS surface, count(DISTINCT e.session_id) AS visits
                FROM ev e JOIN vis v ON v.session_id = e.session_id WHERE e.is_alert GROUP BY 1) t),
    'unattributed', jsonb_build_object(
        'searched', (SELECT count(*) FROM lone WHERE is_search),
        'alert_signups', (SELECT count(*) FROM lone WHERE is_alert),
        'shared', (SELECT count(*) FROM lone WHERE is_share),
        'applied', (SELECT count(*) FROM lone WHERE name = 'apply_click'),
        'signed_up', (SELECT count(*) FROM lone WHERE name = 'sign_up'),
        'confirmations', (SELECT count(*) FROM unjoined),
        'confirmations_joined', (SELECT count(*) FROM conf_to c JOIN vis v ON v.session_id = c.session_id),
        'unit', 'events')
  ) INTO v;

  -- The alerts table's own count, beside the visits'. The browser records a
  -- sign-up only where analytics runs, and also when the server answered ok
  -- without writing (a daily cap, a suppressed address); the table holds every
  -- row the site wrote. page is the path the sign-up was made on (the latest,
  -- when the same address asked again for the same search, which keeps its
  -- first created_at), not always the visit's landing page. Rows made through
  -- an assistant's connector (ip_hash 'agent:…') are no site visit's: counted
  -- apart. The dashboard's filters cannot be read on a table row.
  IF to_regclass('public.job_alerts') IS NOT NULL THEN
    IF (SELECT count(*) FROM information_schema.columns
         WHERE table_schema = 'public' AND table_name = 'job_alerts' AND column_name IN ('created_at', 'confirmed_at', 'page', 'ip_hash')) = 4 THEN
      EXECUTE $q$
        WITH a AS (SELECT public.analytics_landing_family(page) AS family, created_at, confirmed_at, coalesce(ip_hash LIKE 'agent:%', false) AS agent
                     FROM public.job_alerts
                    WHERE (created_at >= $1 AND created_at < $2) OR (confirmed_at >= $1 AND confirmed_at < $2)),
             c AS (SELECT * FROM a WHERE created_at >= $1 AND created_at < $2)
        SELECT jsonb_build_object('available', true, 'filters_apply', false,
          'created', (SELECT count(*) FROM c WHERE NOT agent),
          'created_then_confirmed', (SELECT count(*) FROM c WHERE NOT agent AND confirmed_at IS NOT NULL),
          'confirmed_in_range', (SELECT count(*) FROM a WHERE NOT agent AND confirmed_at >= $1 AND confirmed_at < $2),
          'agent_created', (SELECT count(*) FROM c WHERE agent),
          'by_page_family', (SELECT coalesce(jsonb_agg(jsonb_build_object('family', family, 'created', created, 'created_then_confirmed', confirmed)
                               ORDER BY created DESC, family), '[]'::jsonb)
                               FROM (SELECT family, count(*) AS created, count(*) FILTER (WHERE confirmed_at IS NOT NULL) AS confirmed
                                       FROM c WHERE NOT agent GROUP BY 1) t))
      $q$ INTO v_alerts USING p_from, p_to;
    ELSE
      v_alerts := jsonb_build_object('available', false, 'reason', 'public.job_alerts lacks created_at, confirmed_at, page or ip_hash');
    END IF;
  END IF;

  RETURN v || jsonb_build_object(
    'alerts_table', v_alerts,
    'range', jsonb_build_object('from', p_from, 'to', p_to),
    'as_of', now(),
    'filter', v_filter,
    'segmented', v_segmented,
    'basis', jsonb_build_object(
      'unit', 'a visit (session_id), counted once: its first session_start is in the range and names the landing page and the source; the dashboard''s filters are read on that first row',
      'stages', 'each stage is a visit in which it happened at least once in the range; alert_confirmed: visits whose sign-up a confirmation in the same browser followed, each confirmation to the latest sign-up before it (a sign-up late in the range may be confirmed after it)',
      'people', 'distinct member, else browser, of each visit''s first event; one person can be several visits, and a browser before and after sign-in is two',
      'humans', CASE WHEN v_humans THEN 'bots left out' ELSE 'bots included' END,
      'unattributed', 'events, not visits: the filters are read on each event''s own row',
      'alerts_table', 'job_alerts rows by created_at (and confirmed_at) in the range, written by the site (connector rows apart), by the page each was made on; the dashboard''s filters do not apply'));
END;
$$;

-- ── grants: the service role only ───────────────────────────────────────────
REVOKE ALL ON FUNCTION public.analytics_landing_family(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_landing_family(text) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_referrer_group(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_referrer_group(text, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_referrer_host(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_referrer_host(text) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_get_found(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_get_found(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;

-- ── end state ───────────────────────────────────────────────────────────────
DO $check$
DECLARE
  f text;
  r jsonb;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.analytics_landing_family(text)', 'public.analytics_referrer_group(text,text,text)',
                           'public.analytics_referrer_host(text)', 'public.analytics_get_found(timestamp with time zone,timestamp with time zone,jsonb,integer)'] LOOP
    IF to_regprocedure(f) IS NULL THEN
      RAISE EXCEPTION 'end state: % is missing', f;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(f), 'EXECUTE') OR has_function_privilege('authenticated', to_regprocedure(f), 'EXECUTE') THEN
      RAISE EXCEPTION 'end state: a client role can call %', f;
    END IF;
    IF NOT has_function_privilege('service_role', to_regprocedure(f), 'EXECUTE') THEN
      RAISE EXCEPTION 'end state: the service role cannot call %', f;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'analytics_get_found') <> 1 THEN
    RAISE EXCEPTION 'end state: analytics_get_found has more than one argument list';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = to_regprocedure('public.analytics_get_found(timestamp with time zone,timestamp with time zone,jsonb,integer)')) THEN
    RAISE EXCEPTION 'end state: analytics_get_found is not SECURITY DEFINER';
  END IF;
  -- The families, by the routes the site serves (src/App.tsx).
  IF public.analytics_landing_family('/') <> 'home' OR public.analytics_landing_family('/jobs/') <> 'board'
     OR public.analytics_landing_family('/jobs/posting/greenhouse/acme/123') <> 'posting'
     OR public.analytics_landing_family('/jobs/company/acme') <> 'company'
     OR public.analytics_landing_family('/jobs/field/healthcare') <> 'field'
     OR public.analytics_landing_family('/jobs/field/healthcare/chicago-il') <> 'field_city'
     OR public.analytics_landing_family('/jobs/in/chicago-il') <> 'city'
     OR public.analytics_landing_family('/jobs/remote') <> 'hub'
     OR public.analytics_landing_family('/ghost-job-index') <> 'study'
     OR public.analytics_landing_family('/jobs?q=nurse') <> 'board'
     OR public.analytics_landing_family(NULL) <> 'unknown' OR public.analytics_landing_family('/pricing') <> 'other' THEN
    RAISE EXCEPTION 'end state: analytics_landing_family names a route''s family wrongly';
  END IF;
  IF public.analytics_referrer_group('referral', 'example.org', 'widget') <> 'partner'
     OR public.analytics_referrer_group('direct', 'share', 'posting_link') <> 'shared_link'
     OR public.analytics_referrer_group('organic', NULL, NULL) <> 'search' OR public.analytics_referrer_group('ai', NULL, NULL) <> 'ai'
     OR public.analytics_referrer_group('referral', NULL, NULL) <> 'other_site' OR public.analytics_referrer_group(NULL, NULL, NULL) <> 'unknown' THEN
    RAISE EXCEPTION 'end state: analytics_referrer_group names a source''s group wrongly';
  END IF;
  IF public.analytics_referrer_host('https://www.Google.com/search') IS DISTINCT FROM 'google.com'
     OR public.analytics_referrer_host('not a url') IS NOT NULL THEN
    RAISE EXCEPTION 'end state: analytics_referrer_host reads a host wrongly';
  END IF;
  -- The reader answers the last hour with every part.
  r := public.analytics_get_found(now() - interval '1 hour', now(), '{}'::jsonb, 10);
  IF NOT (r ? 'totals' AND r ? 'by_group' AND r ? 'by_family' AND r ? 'by_host' AND r ? 'unattributed' AND r ? 'alerts_table' AND r ? 'basis')
     OR jsonb_array_length(r->'by_group') <> 10 OR jsonb_array_length(r->'by_family') <> 12 THEN
    RAISE EXCEPTION 'end state: analytics_get_found answered without a part: %', left(r::text, 300);
  END IF;
END
$check$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it replaces the service-role-only owner reader analytics_get_found with round 42's body plus the partner credit line's clicks and the pages showing a board, and adds nothing else (reviewed 2026-12-31, feat/1230-get-found-r28).
-- GET FOUND ROUND 28: A PARTNER CREDIT CLICK AND A PAGE SHOWING A BOARD ARE
-- COUNTED APART (plan ~/.config/resumebooster/get-found-50-rounds-2026-12-30.md,
-- rounds 26-28 "partner embeds"; owner 2026-12-31: "Carry a campaign tag").
--
-- Applies after 20261231050000 (round 42's analytics_get_found and
-- analytics_landing_path), whose reader it replaces. Reads only what is
-- already recorded; adds no table, column, index or event. Every statement is
-- CREATE OR REPLACE: safe to run again, and the reader keeps its argument list,
-- return type, SECURITY DEFINER, STABLE and grants, so analytics-dashboard
-- (2026-12-31.1) is unchanged: its get_found view passes the answer through.
--
-- WHAT CHANGES.
--   partner_credit   the visits that landed from a partner's credit line
--       ("Jobs from Resume Booster"): utm_medium=widget (so they are in
--       by_group's partner row already; this is a subset, never added to it)
--       and utm_campaign=credit (src/lib/job-widget.ts widgetCreditHref; the
--       board's own links say job_board_widget, the frame's line powered_by).
--       Every stage, on the same visit-once basis and filters as by_group;
--       by_source (the link's utm_source: widget, partner-sc, a board's own tag,
--       never a host) and by_referring_host (a general board's partner page;
--       a quiet board's credit sends no referrer). board_link_visits is the
--       partner row's other visits; builder_preview_clicks are clicks on the
--       builder page's own preview of the credit (utm_content=builder_preview),
--       not a partner's and not in visits.
--   embeds   a board's frame (/embed/jobs) on a partner's page sends its own
--       session_start (src/EmbedApp.tsx runs the analytics root): until now
--       each frame load was counted as a visit from "Other sites" landing on
--       "Other pages". It is a page showing a board, not a visit to the site,
--       so it is left out of every visit count (totals, by_group, by_family,
--       by_path, by_host) and counted here: frame_loads, browsers,
--       searches_in_frames, partner_hosts (distinct referring hosts of a
--       general board's frame read as another site: how many partner sites
--       showed a board), by_host, no_referrer_loads (quiet boards) and
--       not_partner_loads (a preview link opened from an assistant, a search
--       or a social page). One row per frame visit (a tab's visit id), not per
--       load. A floor: a frame loads only near the screen and records only
--       where analytics runs.
--
-- WHO CAN CALL. The service role only, as before.
--
-- UNDO: re-run 20261231050000 (its reader, without the new keys; frame loads
-- are visits again).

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
  -- Round 42: the landing paths listed per family; the rest of a family's
  -- visits are one row, so the paths always add up to the family.
  v_paths constant integer := 15;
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
           -- Round 28: the campaign (the credit line's utm_campaign=credit) and the builder preview's utm_content.
           coalesce(e.utm_campaign, e.props->'touch'->>'utm_campaign') AS uc,
           e.props->'touch'->>'utm_content' AS ucontent,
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
           -- Round 42: the same first row's page, normalised (never a query string, an id or a token).
           coalesce(public.analytics_landing_path(coalesce(f.route, f.landing)), '(not recorded)') AS lpath,
           public.analytics_referrer_group(f.cls, f.us, f.um) AS grp,
           CASE WHEN public.analytics_referrer_group(f.cls, f.us, f.um) = 'partner'
                THEN coalesce(nullif(lower(btrim(f.us)), ''), '(none)')
                ELSE coalesce(public.analytics_referrer_host(f.ref), '(none)') END AS host,
           -- Round 28: a board's frame (/embed/jobs) drawing itself on a partner's page sends its own
           -- session_start: a page showing a board, never a visit to the site. Counted apart (embeds).
           lower(regexp_replace(split_part(split_part(coalesce(f.route, f.landing, ''), '?', 1), '#', 1), '/+$', '')) = '/embed/jobs' AS embed,
           f.ref,
           -- Round 28: a click on a partner's credit line (utm_medium=widget, utm_campaign=credit); the
           -- builder page's own preview of the credit adds utm_content=builder_preview and is counted apart.
           (public.analytics_referrer_group(f.cls, f.us, f.um) = 'partner' AND lower(btrim(coalesce(f.uc, ''))) = 'credit') AS credit,
           lower(btrim(coalesce(f.ucontent, ''))) = 'builder_preview' AS preview,
           coalesce(nullif(lower(btrim(f.us)), ''), '(none)') AS src,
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
    SELECT s.session_id, s.actor, s.family, s.lpath, s.grp, s.host, s.credit AND NOT s.preview AS credit, s.credit AND s.preview AS credit_preview, s.src,
           coalesce(p.searched, false) AS searched, coalesce(p.alerted, false) AS alerted,
           EXISTS (SELECT 1 FROM conf_to c WHERE c.session_id = s.session_id) AS confirmed,
           coalesce(p.shared, false) AS shared, coalesce(p.applied, false) AS applied, coalesce(p.signed_up, false) AS signed_up
      FROM starts s LEFT JOIN per p USING (session_id)
     WHERE s.kept AND NOT s.embed
  ), frames AS (
    -- Round 28: pages showing a board. One row per frame visit begun in the range (the same first-row
    -- basis and filters; a visit id lasts a tab's 30 idle minutes, so reloads and a partner's further
    -- pages in the same tab are one row). Its host is the referrer the frame got: a general board's
    -- partner page (the origin only, the browser's default policy) when the browser read it as another
    -- site (source class referral). A quiet board (a list or its own tag) sends none: '(no referrer)'.
    -- A preview link opened on its own from an assistant, a search or social page is no partner page:
    -- '(not a partner page)'. A frame's own searches are counted here only.
    SELECT s.session_id, s.actor,
           CASE WHEN public.analytics_referrer_host(s.ref) IS NULL THEN '(no referrer)'
                WHEN s.grp <> 'other_site' OR public.analytics_referrer_host(s.ref) = 'resumebooster.work' THEN '(not a partner page)'
                ELSE public.analytics_referrer_host(s.ref) END AS fhost,
           coalesce(p.searched, false) AS searched
      FROM starts s LEFT JOIN per p USING (session_id)
     WHERE s.kept AND s.embed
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
  ), path_ranked AS (
    -- Round 42: each family's landing paths, from the same visits as by_family
    -- (vis), ranked by visits, then by path (byte order, so every database ranks alike).
    SELECT t.*, row_number() OVER (PARTITION BY t.family ORDER BY t.visits DESC, t.lpath COLLATE "C") AS rank
      FROM (SELECT family, lpath, count(*) AS visits, count(DISTINCT actor) AS people, count(*) FILTER (WHERE searched) AS searched,
                   count(*) FILTER (WHERE alerted) AS alerted, count(*) FILTER (WHERE confirmed) AS confirmed,
                   count(*) FILTER (WHERE shared) AS shared, count(*) FILTER (WHERE applied) AS applied,
                   count(*) FILTER (WHERE signed_up) AS signed_up
              FROM vis GROUP BY family, lpath) t
  ), path_rest AS (
    -- Every visit of a family whose path is past the cap, as one row: so the
    -- listed paths plus this row equal the family's row, stage by stage.
    SELECT v.family, count(DISTINCT v.lpath) AS paths, count(*) AS visits, count(DISTINCT v.actor) AS people,
           count(*) FILTER (WHERE v.searched) AS searched, count(*) FILTER (WHERE v.alerted) AS alerted,
           count(*) FILTER (WHERE v.confirmed) AS confirmed, count(*) FILTER (WHERE v.shared) AS shared,
           count(*) FILTER (WHERE v.applied) AS applied, count(*) FILTER (WHERE v.signed_up) AS signed_up
      FROM vis v JOIN path_ranked r ON r.family = v.family AND r.lpath = v.lpath
     WHERE r.rank > v_paths
     GROUP BY v.family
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
    -- Round 42: the drill from a family row to its landing paths. Up to
    -- paths_per_family paths per family (most visits first), then one rest row
    -- (rest: true, path null, paths: how many paths it folds) when there are
    -- more. Only families with a visit have rows.
    'by_path', (SELECT coalesce(jsonb_agg(x.j ORDER BY x.ord, x.is_rest, x.rank), '[]'::jsonb) FROM (
        SELECT f.ord, false AS is_rest, r.rank, jsonb_build_object(
                 'family', r.family, 'path', r.lpath, 'rank', r.rank, 'rest', false, 'paths', 1,
                 'visits', r.visits, 'people', r.people, 'searched', r.searched, 'alert_signups', r.alerted,
                 'alert_confirmed', r.confirmed, 'shared', r.shared, 'applied', r.applied, 'signed_up', r.signed_up) AS j
          FROM path_ranked r JOIN families f ON f.key = r.family
         WHERE r.rank <= v_paths
        UNION ALL
        SELECT f.ord, true, NULL::bigint, jsonb_build_object(
                 'family', o.family, 'path', NULL, 'rank', NULL, 'rest', true, 'paths', o.paths,
                 'visits', o.visits, 'people', o.people, 'searched', o.searched, 'alert_signups', o.alerted,
                 'alert_confirmed', o.confirmed, 'shared', o.shared, 'applied', o.applied, 'signed_up', o.signed_up)
          FROM path_rest o JOIN families f ON f.key = o.family) x),
    'paths_per_family', v_paths,
    'path_counts', (SELECT coalesce(jsonb_object_agg(t.family, t.n), '{}'::jsonb)
        FROM (SELECT family, count(DISTINCT lpath) AS n FROM vis GROUP BY family) t),
    'shares_recorded', jsonb_build_object('posting_share', true, 'page_share', (SELECT seen FROM page_shares)),
    'by_host', (SELECT coalesce(jsonb_agg(t ORDER BY t.visits DESC, t.grp_ord, t.host), '[]'::jsonb) FROM (
        SELECT v.grp AS "group", g.label AS group_label, g.ord AS grp_ord, v.host, count(*) AS visits, count(DISTINCT v.actor) AS people,
               count(*) FILTER (WHERE v.alerted) AS alert_signups, count(*) FILTER (WHERE v.confirmed) AS alert_confirmed,
               count(*) FILTER (WHERE v.shared) AS shared, count(*) FILTER (WHERE v.applied) AS applied
          FROM vis v JOIN groups g ON g.key = v.grp
         GROUP BY v.grp, g.label, g.ord, v.host
         ORDER BY count(*) DESC, g.ord, v.host LIMIT v_lim) t),
    'hosts', (SELECT count(*) FROM (SELECT DISTINCT grp, host FROM vis) h),
    -- Round 28: the credit line's clicks. A subset of the partner group's visits (by_group's partner
    -- row), never added to it: the same visit-once basis and filters, every stage; by its utm_source
    -- (widget, partner-sc, a board's own tag: never a host) and, for a general board, the referring
    -- host (a quiet board's credit sends no referrer: '(none)').
    'partner_credit', (SELECT jsonb_build_object(
        'visits', count(*) FILTER (WHERE credit), 'people', count(DISTINCT actor) FILTER (WHERE credit),
        'searched', count(*) FILTER (WHERE credit AND searched), 'alert_signups', count(*) FILTER (WHERE credit AND alerted),
        'alert_confirmed', count(*) FILTER (WHERE credit AND confirmed), 'shared', count(*) FILTER (WHERE credit AND shared),
        'applied', count(*) FILTER (WHERE credit AND applied), 'signed_up', count(*) FILTER (WHERE credit AND signed_up),
        'partner_visits', count(*) FILTER (WHERE grp = 'partner'),
        'board_link_visits', count(*) FILTER (WHERE grp = 'partner' AND NOT credit AND NOT credit_preview),
        'builder_preview_clicks', count(*) FILTER (WHERE credit_preview),
        'by_source', (SELECT coalesce(jsonb_agg(jsonb_build_object('source', t.src, 'visits', t.visits, 'alert_signups', t.alerted, 'applied', t.applied)
                        ORDER BY t.visits DESC, t.src), '[]'::jsonb)
                        FROM (SELECT src, count(*) AS visits, count(*) FILTER (WHERE alerted) AS alerted, count(*) FILTER (WHERE applied) AS applied
                                FROM vis WHERE credit GROUP BY src ORDER BY count(*) DESC, src LIMIT v_lim) t),
        'by_referring_host', (SELECT coalesce(jsonb_agg(jsonb_build_object('host', t.h, 'visits', t.visits) ORDER BY t.visits DESC, t.h), '[]'::jsonb)
                        FROM (SELECT coalesce(public.analytics_referrer_host(s.ref), '(none)') AS h, count(*) AS visits
                                FROM vis v JOIN starts s ON s.session_id = v.session_id WHERE v.credit GROUP BY 1
                                ORDER BY count(*) DESC, 1 LIMIT v_lim) t))
        FROM vis),
    -- Round 28: pages showing a board (frame loads), apart from every visit count above.
    'embeds', (SELECT jsonb_build_object(
        'frame_loads', count(*), 'browsers', count(DISTINCT actor), 'searches_in_frames', count(*) FILTER (WHERE searched),
        'partner_hosts', count(DISTINCT fhost) FILTER (WHERE fhost NOT IN ('(no referrer)', '(not a partner page)')),
        'no_referrer_loads', count(*) FILTER (WHERE fhost = '(no referrer)'),
        'not_partner_loads', count(*) FILTER (WHERE fhost = '(not a partner page)'),
        'by_host', (SELECT coalesce(jsonb_agg(jsonb_build_object('host', t.fhost, 'frame_loads', t.n) ORDER BY t.n DESC, t.fhost), '[]'::jsonb)
                      FROM (SELECT fhost, count(*) AS n FROM frames GROUP BY fhost ORDER BY count(*) DESC, fhost LIMIT v_lim) t))
        FROM frames),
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
      'partner_credit', 'visits that landed from a partner''s credit line (utm_medium=widget, utm_campaign=credit), a subset of by_group''s partner row; the builder page''s own preview (utm_content=builder_preview) is builder_preview_clicks, not a credit visit; the source is the link''s utm_source, never a host',
      'embeds', 'session_starts of a board''s frame (/embed/jobs): a page showing a board, not a visit, so left out of every visit count and counted here; partner_hosts: distinct referring hosts of a general board''s frame read as another site (a quiet board sends none: no_referrer_loads; a preview link opened from an assistant, search or social page is not_partner_loads; the builder page''s own preview is part of the builder page''s visit); one row per frame visit (a tab''s visit id), not per load; a frame loads only when near the screen and only where analytics runs, so it is a floor',
      'paths', 'by_path: each family''s landing pages from the same visits, normalised (lower case; no query string, fragment or trailing slash; a posting is /jobs/posting/:id, a company /jobs/company/:company, a referral link /r/:code; a slug that is not plain letters, digits and dashes is :other or :slug; a page the site does not route is (unrouted page)); the top paths_per_family per family, the rest as one row, so each family''s paths sum to its row',
      'alerts_table', 'job_alerts rows by created_at (and confirmed_at) in the range, written by the site (connector rows apart), by the page each was made on; the dashboard''s filters do not apply'));
END;
$$;

-- ── grants: the service role only ───────────────────────────────────────────
REVOKE ALL ON FUNCTION public.analytics_get_found(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_get_found(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;

-- ── end state ───────────────────────────────────────────────────────────────
DO $check$
DECLARE
  f text := 'public.analytics_get_found(timestamp with time zone,timestamp with time zone,jsonb,integer)';
  r jsonb;
BEGIN
  IF to_regprocedure(f) IS NULL OR to_regprocedure('public.analytics_landing_path(text)') IS NULL
     OR to_regprocedure('public.analytics_referrer_group(text,text,text)') IS NULL THEN
    RAISE EXCEPTION 'end state: analytics_get_found or a helper it reads is missing';
  END IF;
  IF has_function_privilege('anon', to_regprocedure(f), 'EXECUTE') OR has_function_privilege('authenticated', to_regprocedure(f), 'EXECUTE') THEN
    RAISE EXCEPTION 'end state: a client role can call %', f;
  END IF;
  IF NOT has_function_privilege('service_role', to_regprocedure(f), 'EXECUTE') THEN
    RAISE EXCEPTION 'end state: the service role cannot call %', f;
  END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'analytics_get_found') <> 1 THEN
    RAISE EXCEPTION 'end state: analytics_get_found has more than one argument list';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = to_regprocedure(f)) THEN
    RAISE EXCEPTION 'end state: analytics_get_found is not SECURITY DEFINER';
  END IF;
  -- The credit tag is the partner group's (utm_medium=widget), whatever its source.
  IF public.analytics_referrer_group('referral', 'widget', 'widget') <> 'partner'
     OR public.analytics_referrer_group(NULL, 'partner-sc', 'widget') <> 'partner' THEN
    RAISE EXCEPTION 'end state: the credit tag is not read as the partner group';
  END IF;
  r := public.analytics_get_found(now() - interval '1 hour', now(), '{}'::jsonb, 10);
  IF NOT (r ? 'totals' AND r ? 'by_family' AND r ? 'by_path' AND r ? 'partner_credit' AND r ? 'embeds' AND r ? 'alerts_table' AND r ? 'basis')
     OR NOT (r->'partner_credit' ? 'visits' AND r->'partner_credit' ? 'by_source' AND r->'embeds' ? 'partner_hosts')
     OR jsonb_array_length(r->'by_family') <> 12 THEN
    RAISE EXCEPTION 'end state: analytics_get_found answered without a part: %', left(r::text, 300);
  END IF;
END
$check$;

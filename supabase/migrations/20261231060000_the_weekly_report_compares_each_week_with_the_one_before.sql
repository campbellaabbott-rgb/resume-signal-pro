-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it replaces three service-role-only helpers, analytics_landing_family (the town pages /jobs/in/<metro>/<town> are city pages), analytics_landing_path (field, city and town slugs checked against the site's catalogue) and analytics_referrer_host (the host after a user part, never the user part) and adds two service-role-only readers, analytics_week_change and analytics_get_found_week (reviewed 2026-12-31, feat/1230-get-found-r43).
-- GET FOUND ROUND 43: THE WEEKLY REPORT COMPARES EACH WEEK WITH THE ONE BEFORE
-- (plan ~/.config/resumebooster/get-found-50-rounds-2026-12-30.md, rounds
-- 41-43: measurement; round 41's "next": week on week per family and per
-- source, and the referring hosts that are new this week).
--
-- Applies after 20261231050000 (analytics_landing_path, analytics_get_found
-- with by_path) and 20261231040000 under it. Reads only what is already
-- recorded; adds no table, column, index or event. Every statement is CREATE
-- OR REPLACE: safe to run again.
--
-- WHAT IT CHANGES AND ADDS.
--   analytics_landing_family(path)   round 41's helper, word for word but for
--       the city arm: round 19 (merged) routed the town pages at
--       /jobs/in/:city/:town (src/App.tsx, src/pages/TownJobs.tsx), so
--       /jobs/in/<metro>/<town> is a city page too, never 'other'.
--   analytics_landing_path(path)   round 42's helper, word for word but for the
--       field, field x city and city arms: a slug is kept only when the site's
--       catalogue names it (the board's fields, src/lib/job-board-categories.ts
--       BOARD_CATEGORY_SLUGS; the metros, src/data/city-pages.ts
--       CITY_PAGE_SLUGS, which hold every field x city metro too); anything
--       else is :other. So a typed /jobs/field/jane-doe is /jobs/field/:other,
--       never its own row (round 42 LOW a), and data_ai / people_hr /
--       hospitality_retail, whose underscore round 42's plain-slug rule
--       refused, are now their own rows. The catalogue is listed here and a
--       test (src/test/get-found-r43-week-on-week) holds it equal to the two
--       source files: a field or metro the site adds is added here, or its
--       visits read :other. analytics_get_found calls the helper by name, so
--       its by_path picks this up with no change of its own.
--       The town pages (round 19) are city pages: /jobs/in/<metro>/<town>
--       reads /jobs/in/<metro>/<town> only when the metro is in CITY_PAGE_SLUGS
--       and "<metro>/<town>" is in src/data/town-pages.ts TOWN_PAGE_SLUGS (a
--       test holds that list equal too); else each unknown slug is :other.
--   analytics_referrer_host(referrer)   round 41's helper, fixed: for
--       scheme://name@host/ it returned "name" (the user part), so a referrer
--       carrying one showed a person's name as a "referring site" in round
--       41's by_host and could hide a host from new_hosts' lookback. It now
--       returns the host after the user part (after its LAST @, as browsers
--       read it), lower case, no www.; the host must end the authority, so a
--       referrer with nothing valid after its @ (or an IPv6 literal) is NULL,
--       never its user part. Still host only, never a path or query. Every
--       caller reads it by name. This migration owns the helper from here on:
--       re-applying 20261231040000 would bring back the old body.
--   analytics_week_change(this, prev)   one compared number: this, prev, change
--       (this - prev), and pct only when prev is at least 20 (else null, and
--       small_base true): a percent on a tiny base is never given.
--   analytics_get_found_week(p_to, p_filter)
--       this week   [p_to - 7 days, p_to)
--       week before [p_to - 14 days, p_to - 7 days)
--       Each is analytics_get_found over its own window, so the basis is round
--       41's exactly: a visit counted once, in the window its first
--       session_start falls in (half-open windows that touch and never
--       overlap: a visit begun in the week before and reloaded this week is
--       the week before's only), the same filters, bots left out unless
--       humans_only is false. For the totals, every source group and every
--       landing family: each stage (visits, people, searched, alert sign-ups,
--       confirmed, shared, apply clicks, account sign-ups) as
--       analytics_week_change. People are compared, never summed.
--       new_hosts: referring hosts (the referrer's host only: lower case, no
--       www., never a path, query or user part) of this week's visits that no
--       session_start of the 28 days before this week had (bots and every
--       filter included there, so a host is new only when nothing at all came
--       from it), with this week's visits per source group; up to 50 rows, most
--       visits first, with the counts of all of them. A visit that landed on
--       /embed/jobs (the partner widget's frame, carrying the partner page as
--       its referrer) is left out of new_hosts and of its lookback alike: a
--       widget frame is not a referring site (round 28's finding).
--
-- WHO CAN CALL. The service role only: PUBLIC, anon and authenticated are
-- revoked on all three by name below.
--
-- UNDO: re-run 20261231050000 (round 42's path helper; the fixed referrer
-- helper stays, which is the safe body), re-issue round 41's
-- analytics_landing_family from 20261231040000 (that function alone), then
-- DROP FUNCTION analytics_get_found_week(timestamptz, jsonb) and
-- DROP FUNCTION analytics_week_change(bigint, bigint).

-- ── the family helper, with the town pages ──────────────────────────────────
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
    -- Round 43: a town page (/jobs/in/<metro>/<town>, round 19) is a city page.
    WHEN x ~ '^/jobs/in/[^/]+(/[^/]+)?$' THEN 'city'
    WHEN x IN ('/jobs/remote', '/jobs/entry-level', '/jobs/part-time', '/jobs/second-chance', '/jobs/no-degree') THEN 'hub'
    WHEN x IN ('/ghost-job-index', '/entry-level-index', '/hiring-trends', '/pay-transparency') OR x LIKE '/research/%' THEN 'study'
    WHEN x IN ('/job-alerts', '/alerts/confirm', '/email/unsubscribe') THEN 'alert_pages'
    ELSE 'other' END
  FROM p
$$;

-- ── the path helper, with the catalogue ─────────────────────────────────────
-- The family is read on the raw input, exactly as the reader reads it, so the
-- path never leaves its family. Every other arm is round 42's.
CREATE OR REPLACE FUNCTION public.analytics_landing_path(p_path text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH c AS (
    SELECT ARRAY[
      -- BOARD_CATEGORY_SLUGS (src/lib/job-board-categories.ts)
      'engineering', 'data_ai', 'design', 'product', 'marketing', 'sales', 'customer', 'finance', 'legal',
      'people_hr', 'operations', 'healthcare', 'science', 'education', 'hospitality_retail', 'security', 'admin'
    ]::text[] AS fields,
    ARRAY[
      -- CITY_PAGE_SLUGS (src/data/city-pages.ts; FIELD_CITY_METROS are its first twelve)
      'new-york-ny', 'los-angeles-ca', 'chicago-il', 'houston-tx', 'phoenix-az', 'dallas-tx', 'atlanta-ga',
      'boston-ma', 'seattle-wa', 'austin-tx', 'denver-co', 'san-francisco-ca', 'nashville-tn', 'charlotte-nc',
      'san-diego-ca', 'miami-fl', 'philadelphia-pa', 'pittsburgh-pa', 'san-jose-ca', 'raleigh-nc',
      'minneapolis-mn', 'detroit-mi', 'washington-dc', 'las-vegas-nv', 'san-antonio-tx', 'columbus-oh',
      'indianapolis-in', 'tampa-fl', 'cincinnati-oh', 'orlando-fl', 'louisville-ky', 'richmond-va',
      'fort-worth-tx', 'jacksonville-fl', 'portland-or', 'tucson-az', 'omaha-ne', 'salt-lake-city-ut',
      'st-louis-mo', 'memphis-tn', 'oklahoma-city-ok', 'santa-clara-ca', 'kansas-city-mo', 'albuquerque-nm',
      'milwaukee-wi', 'plano-tx', 'baltimore-md', 'boise-id', 'birmingham-al', 'sacramento-ca', 'irving-tx',
      'cleveland-oh', 'irvine-ca', 'sunnyvale-ca', 'hartford-ct', 'new-orleans-la', 'durham-nc', 'buffalo-ny'
    ]::text[] AS cities,
    ARRAY[
      -- TOWN_PAGE_SLUGS (src/data/town-pages.ts; "<metro>/<town>", round 19's town pages)
      'washington-dc/arlington-va', 'washington-dc/mclean-va', 'phoenix-az/scottsdale-az', 'boston-ma/cambridge-ma',
      'phoenix-az/tempe-az', 'washington-dc/reston-va', 'denver-co/aurora-co', 'washington-dc/bethesda-md',
      'san-jose-ca/palo-alto-ca', 'los-angeles-ca/long-beach-ca', 'phoenix-az/chandler-az', 'seattle-wa/bellevue-wa'
    ]::text[] AS towns
  ), p AS (
    SELECT CASE WHEN nullif(btrim(coalesce(p_path, '')), '') IS NULL THEN NULL
                ELSE lower(rtrim(split_part(split_part(btrim(p_path), '?', 1), '#', 1), '/')) END AS x,
           public.analytics_landing_family(p_path) AS fam
  ), q AS (
    SELECT x, fam, substring(x FROM '/([^/]*)$') AS last, split_part(x, '/', 4) AS s4, split_part(x, '/', 5) AS s5 FROM p
  )
  SELECT CASE
    WHEN x IS NULL OR fam = 'unknown' THEN NULL
    WHEN fam = 'home' THEN '/'
    WHEN fam = 'board' THEN '/jobs'
    WHEN fam = 'posting' THEN '/jobs/posting/:id'
    WHEN fam = 'company' THEN CASE WHEN x = '/companies' THEN '/companies' WHEN x LIKE '/companies/%' THEN '/companies/:slug' ELSE '/jobs/company/:company' END
    -- Round 43: a field or city slug is kept only when the catalogue names it.
    WHEN fam = 'field' THEN '/jobs/field/' || CASE WHEN s4 = ANY (c.fields) THEN s4 ELSE ':other' END
    WHEN fam = 'field_city' THEN '/jobs/field/' || CASE WHEN s4 = ANY (c.fields) THEN s4 ELSE ':other' END
                                 || '/' || CASE WHEN s5 = ANY (c.cities) THEN s5 ELSE ':other' END
    WHEN fam = 'city' THEN '/jobs/in/' || CASE WHEN s4 = ANY (c.cities) THEN s4 ELSE ':other' END
                           -- a town page: its town is kept only under its own metro
                           || CASE WHEN s5 = '' THEN '' WHEN s4 = ANY (c.cities) AND s4 || '/' || s5 = ANY (c.towns) THEN '/' || s5 ELSE '/:other' END
    WHEN fam IN ('hub', 'alert_pages') THEN x
    WHEN fam = 'study' THEN CASE WHEN x NOT LIKE '/research/%' THEN x
                                 WHEN x ~ '^/research/[a-z0-9][a-z0-9-]{0,79}$' THEN x ELSE '/research/:other' END
    WHEN x IN ('/about', '/account', '/admin/analytics', '/admin/claims', '/affiliates', '/agent', '/agents', '/agents/pass', '/analytics',
               '/ats-resume-test', '/auth', '/builder', '/changelog', '/cv-standards', '/data-api', '/dev/checkout-test', '/docs', '/docs/mcp',
               '/embed/jobs', '/errors', '/es/revisar-curriculum', '/explore', '/fix-plan/confirm', '/freelance-boost', '/guides', '/health-check',
               '/industries', '/job-board-widget', '/market-pulse/confirm', '/mcp', '/methodology', '/oauth/consent', '/payment-failed',
               '/pricing', '/privacy', '/product-success', '/resume-checker', '/resume-score', '/scan-metrics', '/shortlist', '/success',
               '/terms', '/trust', '/v1') THEN x
    WHEN x ~ '^/r/[^/]+$' THEN '/r/:code'
    WHEN x ~ '^/(ats|cv-standards|guides|industries|roles|vs|de/lebenslauf-standards|es/industrias|es/normas-cv|fr/normes-cv|nl/cv-normen|pt/padroes-cv)/[^/]+$' THEN
      left(x, length(x) - length(last)) || CASE WHEN last ~ '^[a-z0-9][a-z0-9-]{0,79}$' THEN last ELSE ':slug' END
    ELSE '(unrouted page)' END
  FROM q, c
$$;

-- ── the referrer's host, never its user part ─────────────────────────────────
CREATE OR REPLACE FUNCTION public.analytics_referrer_host(p_referrer text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT nullif(regexp_replace(lower(substring(btrim(coalesce(p_referrer, '')) FROM '^[A-Za-z][A-Za-z0-9+.-]*://(?:[^/?#]*@)?([^/:?#@\[\]]+)(?:[:/?#]|$)')), '^www\.', ''), '')
$$;

-- ── one compared number ─────────────────────────────────────────────────────
-- The base is the week before. Under 20 the change is given as a count only:
-- 3 -> 6 is "+3", never "+100%".
CREATE OR REPLACE FUNCTION public.analytics_week_change(p_this bigint, p_prev bigint)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'this', coalesce(p_this, 0),
    'prev', coalesce(p_prev, 0),
    'change', coalesce(p_this, 0) - coalesce(p_prev, 0),
    'pct', CASE WHEN coalesce(p_prev, 0) >= 20 THEN round((coalesce(p_this, 0) - p_prev) * 100.0 / p_prev, 1) END,
    'small_base', coalesce(p_prev, 0) < 20)
$$;

-- ── the week against the week before ────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.analytics_get_found_week(p_to timestamptz, p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_filter jsonb := coalesce(p_filter, '{}'::jsonb);
  v_humans boolean := coalesce((coalesce(p_filter, '{}'::jsonb)->>'humans_only')::boolean, true);
  v_mid timestamptz;
  v_from timestamptz;
  v_look timestamptz;
  v_min constant integer := 20;
  v_cap constant integer := 50;
  w jsonb;
  p jsonb;
  v jsonb;
BEGIN
  IF p_to IS NULL THEN
    RAISE EXCEPTION 'analytics_get_found_week: p_to is required';
  END IF;
  v_mid := p_to - interval '7 days';
  v_from := p_to - interval '14 days';
  v_look := p_to - interval '35 days';
  -- The same reader over each window: the same visits, the same filters.
  -- p_limit 1: the referring-site list is not compared (new_hosts below is).
  w := public.analytics_get_found(v_mid, p_to, v_filter, 1);
  p := public.analytics_get_found(v_from, v_mid, v_filter, 1);

  WITH st(k) AS (
    VALUES ('visits'), ('people'), ('searched'), ('alert_signups'), ('alert_confirmed'), ('shared'), ('applied'), ('signed_up')
  ), ev AS MATERIALIZED (
    -- This week's session_start rows, as the reader reads them.
    SELECT e.event_id, e.at, e.seq, e.session_id, e.user_id, e.country, e.device,
           coalesce(e.source_class, e.props->'touch'->>'source_class') AS cls,
           coalesce(e.utm_source, e.props->'touch'->>'utm_source') AS us,
           coalesce(e.utm_medium, e.props->'touch'->>'utm_medium') AS um,
           coalesce(e.referrer, e.props->'touch'->>'referrer') AS ref,
           coalesce(e.route, e.props->'touch'->>'landing') AS landing
      FROM public.analytics_events e
     WHERE e.name = 'session_start' AND e.at >= v_mid AND e.at < p_to
       AND (NOT v_humans OR NOT e.is_bot) AND e.session_id IS NOT NULL
  ), firsts AS (
    SELECT DISTINCT ON (e.session_id) e.*
      FROM ev e
     ORDER BY e.session_id, e.at, coalesce(e.seq, 0), e.event_id
  ), starts AS (
    -- The week's visits (begun in it, kept by the filters, read on the first
    -- row), each with its referrer's host (the helper skips a user part).
    SELECT f.session_id, public.analytics_referrer_group(f.cls, f.us, f.um) AS grp,
           public.analytics_referrer_host(f.ref) AS host
      FROM firsts f
     WHERE NOT EXISTS (SELECT 1 FROM public.analytics_events x
                        WHERE x.session_id = f.session_id AND x.name = 'session_start' AND x.at < v_mid)
       -- A partner widget's frame is not a visit from a referring site (round 28).
       AND public.analytics_landing_path(f.landing) IS DISTINCT FROM '/embed/jobs'
       AND (nullif(v_filter->>'source', '') IS NULL OR f.cls = v_filter->>'source')
       AND (nullif(v_filter->>'country', '') IS NULL OR f.country = upper(v_filter->>'country'))
       AND (nullif(v_filter->>'device', '') IS NULL OR f.device = v_filter->>'device')
       AND (nullif(v_filter->>'signed_in', '') IS NULL OR ((v_filter->>'signed_in') = 'yes') = (f.user_id IS NOT NULL))
  ), seen AS MATERIALIZED (
    -- Every host any session_start of the 28 days before this week came from:
    -- bots and every filter included, so "new" means nothing came from it;
    -- a widget frame's landing (/embed/jobs) is left out here too.
    SELECT DISTINCT public.analytics_referrer_host(coalesce(e.referrer, e.props->'touch'->>'referrer')) AS host
      FROM public.analytics_events e
     WHERE e.name = 'session_start' AND e.at >= v_look AND e.at < v_mid
       AND public.analytics_landing_path(coalesce(e.route, e.props->'touch'->>'landing')) IS DISTINCT FROM '/embed/jobs'
  ), fresh AS (
    SELECT s.host, s.grp, count(*) AS visits
      FROM starts s
     -- A host is letters, digits, dashes and dots; a bare IP address is not listed.
     WHERE s.host IS NOT NULL AND length(s.host) <= 253 AND s.host ~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' AND s.host !~ '^[0-9.]+$'
       AND NOT EXISTS (SELECT 1 FROM seen x WHERE x.host = s.host)
     GROUP BY s.host, s.grp
  ), labels AS (
    SELECT r->>'key' AS key, r->>'label' AS label, n AS ord FROM jsonb_array_elements(w->'by_group') WITH ORDINALITY x(r, n)
  )
  SELECT jsonb_build_object(
    'totals', (SELECT jsonb_object_agg(st.k, public.analytics_week_change((w->'totals'->>st.k)::bigint, (p->'totals'->>st.k)::bigint)) FROM st),
    'by_group', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', a.r->>'key', 'label', a.r->>'label')
                   || (SELECT jsonb_object_agg(st.k, public.analytics_week_change((a.r->>st.k)::bigint, (b.r->>st.k)::bigint)) FROM st)
                   ORDER BY a.n), '[]'::jsonb)
                   FROM jsonb_array_elements(w->'by_group') WITH ORDINALITY a(r, n)
                   LEFT JOIN jsonb_array_elements(p->'by_group') b(r) ON b.r->>'key' = a.r->>'key'),
    'by_family', (SELECT coalesce(jsonb_agg(jsonb_build_object('key', a.r->>'key', 'label', a.r->>'label')
                   || (SELECT jsonb_object_agg(st.k, public.analytics_week_change((a.r->>st.k)::bigint, (b.r->>st.k)::bigint)) FROM st)
                   ORDER BY a.n), '[]'::jsonb)
                   FROM jsonb_array_elements(w->'by_family') WITH ORDINALITY a(r, n)
                   LEFT JOIN jsonb_array_elements(p->'by_family') b(r) ON b.r->>'key' = a.r->>'key'),
    'new_hosts', (SELECT coalesce(jsonb_agg(jsonb_build_object('host', t.host, 'group', t.grp, 'group_label', coalesce(t.label, t.grp), 'visits', t.visits)
                   ORDER BY t.visits DESC, t.host COLLATE "C", t.ord), '[]'::jsonb)
                   FROM (SELECT f.host, f.grp, f.visits, l.label, l.ord FROM fresh f LEFT JOIN labels l ON l.key = f.grp
                          ORDER BY f.visits DESC, f.host COLLATE "C", l.ord LIMIT v_cap) t),
    'new_host_rows', (SELECT count(*) FROM fresh),
    'new_hosts_count', (SELECT count(DISTINCT host) FROM fresh),
    'new_host_visits', (SELECT coalesce(sum(visits), 0) FROM fresh),
    'new_hosts_listed_max', v_cap
  ) INTO v;

  RETURN v || jsonb_build_object(
    'this_week', jsonb_build_object('from', v_mid, 'to', p_to),
    'week_before', jsonb_build_object('from', v_from, 'to', v_mid),
    'lookback', jsonb_build_object('from', v_look, 'to', v_mid),
    'min_base', v_min,
    'shares_recorded', w->'shares_recorded',
    'segmented', w->'segmented',
    'as_of', now(),
    'filter', v_filter,
    'basis', jsonb_build_object(
      'unit', 'analytics_get_found over each window: a visit counted once, in the window its first session_start falls in; the two windows touch and never overlap; the same filters on both',
      'change', 'this - prev; pct only when prev is at least min_base, else null (small_base true): a percent on a smaller base is not given',
      'confirmed', 'a sign-up late in this week may be confirmed after it ends, so this week''s Confirmed reads low beside the week before''s',
      'people', 'compared per row, never summed; one person can be several visits',
      'humans', CASE WHEN v_humans THEN 'bots left out' ELSE 'bots included' END,
      'new_hosts', 'the referrer''s host (lower case, no www., host only, never a user part; a bare IP address is not listed) of this week''s visits that no session_start of the 28 days before this week came from (bots and every filter included there); a visit landing on /embed/jobs (a partner widget''s frame) is left out of both; per source group, this week''s visits; up to new_hosts_listed_max rows, most visits first'));
END;
$$;

-- ── grants: the service role only ───────────────────────────────────────────
REVOKE ALL ON FUNCTION public.analytics_landing_family(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_landing_family(text) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_landing_path(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_landing_path(text) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_referrer_host(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_referrer_host(text) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_week_change(bigint, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_week_change(bigint, bigint) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_get_found_week(timestamp with time zone, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_get_found_week(timestamp with time zone, jsonb) TO service_role;

-- ── end state ───────────────────────────────────────────────────────────────
DO $check$
DECLARE
  f text;
  r jsonb;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.analytics_landing_family(text)', 'public.analytics_landing_path(text)', 'public.analytics_referrer_host(text)', 'public.analytics_week_change(bigint,bigint)',
                           'public.analytics_get_found_week(timestamp with time zone,jsonb)',
                           'public.analytics_get_found(timestamp with time zone,timestamp with time zone,jsonb,integer)'] LOOP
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
       WHERE n.nspname = 'public' AND p.proname IN ('analytics_landing_path', 'analytics_week_change', 'analytics_get_found_week')) <> 3 THEN
    RAISE EXCEPTION 'end state: a helper or the week reader has more than one argument list';
  END IF;
  IF NOT (SELECT prosecdef FROM pg_proc WHERE oid = to_regprocedure('public.analytics_get_found_week(timestamp with time zone,jsonb)')) THEN
    RAISE EXCEPTION 'end state: analytics_get_found_week is not SECURITY DEFINER';
  END IF;
  -- The catalogue: a field or metro it names is kept, anything else is :other.
  IF public.analytics_landing_path('/jobs/field/Healthcare/Chicago-IL#top') <> '/jobs/field/healthcare/chicago-il'
     OR public.analytics_landing_path('/jobs/field/data_ai') <> '/jobs/field/data_ai'
     OR public.analytics_landing_path('/jobs/field/jane-doe') <> '/jobs/field/:other'
     OR public.analytics_landing_path('/jobs/field/healthcare/jane-doe') <> '/jobs/field/healthcare/:other'
     OR public.analytics_landing_path('/jobs/in/buffalo-ny') <> '/jobs/in/buffalo-ny'
     OR public.analytics_landing_path('/jobs/in/jane-doe') <> '/jobs/in/:other'
     OR public.analytics_landing_path('/jobs/in/Seattle-WA/Bellevue-WA/') <> '/jobs/in/seattle-wa/bellevue-wa'
     OR public.analytics_landing_path('/jobs/in/seattle-wa/jane-doe') <> '/jobs/in/seattle-wa/:other'
     OR public.analytics_landing_path('/jobs/in/denver-co/bellevue-wa') <> '/jobs/in/denver-co/:other'
     OR public.analytics_landing_path('/jobs/in/jane-doe/bellevue-wa') <> '/jobs/in/:other/:other'
     OR public.analytics_landing_family('/jobs/in/seattle-wa/bellevue-wa') <> 'city'
     OR public.analytics_landing_family('/jobs/in/a/b/c') <> 'other'
     OR public.analytics_landing_path('/jobs/posting/greenhouse/acme/123?utm_source=x') <> '/jobs/posting/:id'
     OR public.analytics_landing_path('/someone@example.com') <> '(unrouted page)'
     OR public.analytics_landing_path(NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'end state: analytics_landing_path normalises a path wrongly';
  END IF;
  IF public.analytics_referrer_host('https://jane.doe@example.org/x') IS DISTINCT FROM 'example.org'
     OR public.analytics_referrer_host('  https://a:b@WWW.Example.org:8080/p?q=1') IS DISTINCT FROM 'example.org'
     OR public.analytics_referrer_host('https://www.google.co.uk/search') IS DISTINCT FROM 'google.co.uk'
     OR public.analytics_referrer_host('https://jane.doe@/') IS NOT NULL
     OR public.analytics_referrer_host('https://jane.doe@:80/') IS NOT NULL
     OR public.analytics_referrer_host('https://a@b@c.example/') IS DISTINCT FROM 'c.example'
     OR public.analytics_referrer_host('https://x@jane.doe@evil.example/') IS DISTINCT FROM 'evil.example'
     OR public.analytics_referrer_host('https://[2001:db8::1]:8080/') IS NOT NULL
     OR public.analytics_referrer_host('https://@/') IS NOT NULL OR public.analytics_referrer_host(NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'end state: analytics_referrer_host returns a user part or a wrong host';
  END IF;
  IF public.analytics_week_change(6, 3) <> '{"this": 6, "prev": 3, "change": 3, "pct": null, "small_base": true}'::jsonb
     OR (public.analytics_week_change(30, 20)->>'pct')::numeric <> 50.0 THEN
    RAISE EXCEPTION 'end state: analytics_week_change gives a percent on a small base, or a wrong one';
  END IF;
  -- Its shape, on a week long before any event (the migration reads no live week).
  r := public.analytics_get_found_week('2001-01-08T00:00:00Z'::timestamptz, '{}'::jsonb);
  IF NOT (r ? 'totals' AND r ? 'by_group' AND r ? 'by_family' AND r ? 'new_hosts' AND r ? 'this_week' AND r ? 'week_before' AND r ? 'basis')
     OR jsonb_array_length(r->'by_family') <> 12 OR jsonb_array_length(r->'by_group') <> 10 OR (r->>'min_base')::int <> 20 THEN
    RAISE EXCEPTION 'end state: analytics_get_found_week answered without a part: %', left(r::text, 300);
  END IF;
END
$check$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it replaces one service-role-only helper, analytics_landing_path (same signature, IMMUTABLE, grants), so self-posting's three poster pages read as their own landing paths (reviewed 2026-12-31, feat/1231-self-post-r5).
-- SELF-POSTING R5: THE POSTER PAGES ARE LANDING PATHS
--
-- Applies after 20261231090000 (get-found round 20), whose path helper it
-- re-issues. Reads nothing, adds no table, column, index, event or function.
-- CREATE OR REPLACE only: safe to run again.
--
-- WHY. Self-posting round R5 routes /post-a-job, /employer and
-- /employer/post (src/App.tsx; src/config/self-post.ts SELF_POST_PATHS).
-- Round 20's helper did not know them, so a visit landing on one read
-- '(unrouted page)'. All three are static paths (the editor's ?kind and
-- ?edit are query strings, which the helper already strips), family 'other'.
--
-- WHAT IT CHANGES. analytics_landing_path only: the three paths join the
-- static list. analytics_landing_family is unchanged (they stay 'other'), so
-- analytics_get_found's family rows are unchanged.
--
-- WHO CAN CALL. The service role only: PUBLIC, anon and authenticated are
-- revoked by name below.
--
-- UNDO: re-issue analytics_landing_path from 20261231090000.

-- ── the path helper, with the poster pages ──────────────────────────────────
-- Round 20's word for word but for three entries in the static list:
-- '/employer', '/employer/post' and '/post-a-job'.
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
    ]::text[] AS towns,
    ARRAY[
      -- CITY_HUB_PAGE_SLUGS (src/data/city-hub-pages.ts; "<hub>/<city>", round 20's city x hub pages)
      'remote/chicago-il', 'remote/new-york-ny', 'remote/dallas-tx', 'remote/atlanta-ga',
      'remote/austin-tx', 'remote/san-francisco-ca', 'remote/washington-dc', 'remote/houston-tx',
      'remote/denver-co', 'entry-level/chicago-il', 'entry-level/new-york-ny', 'entry-level/austin-tx',
      'entry-level/houston-tx', 'entry-level/denver-co', 'entry-level/dallas-tx', 'entry-level/atlanta-ga',
      'entry-level/san-francisco-ca', 'entry-level/washington-dc', 'part-time/chicago-il', 'part-time/austin-tx',
      'second-chance/new-york-ny', 'second-chance/chicago-il', 'second-chance/houston-tx', 'second-chance/dallas-tx',
      'second-chance/austin-tx', 'second-chance/atlanta-ga'
    ]::text[] AS hub_cities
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
    -- Round 20: a city x hub page keeps its city only when the pair is a page of the site;
    -- the national hub page itself is kept as it is.
    WHEN fam = 'hub' THEN CASE WHEN s4 = '' THEN x
                               ELSE '/jobs/' || split_part(x, '/', 3) || '/' || CASE WHEN split_part(x, '/', 3) || '/' || s4 = ANY (c.hub_cities) THEN s4 ELSE ':other' END END
    WHEN fam = 'alert_pages' THEN x
    WHEN fam = 'study' THEN CASE WHEN x NOT LIKE '/research/%' THEN x
                                 WHEN x ~ '^/research/[a-z0-9][a-z0-9-]{0,79}$' THEN x ELSE '/research/:other' END
    WHEN x IN ('/about', '/account', '/admin/analytics', '/admin/claims', '/affiliates', '/agent', '/agents', '/agents/pass', '/analytics',
               '/ats-resume-test', '/auth', '/builder', '/changelog', '/cv-standards', '/data-api', '/dev/checkout-test', '/docs', '/docs/mcp',
               '/embed/jobs', '/employer', '/employer/post', '/errors', '/es/revisar-curriculum', '/explore', '/fix-plan/confirm', '/freelance-boost', '/guides', '/health-check',
               '/industries', '/job-board-widget', '/market-pulse/confirm', '/mcp', '/methodology', '/oauth/consent', '/payment-failed',
               '/post-a-job', '/pricing', '/privacy', '/product-success', '/resume-checker', '/resume-score', '/scan-metrics', '/shortlist', '/success',
               '/terms', '/trust', '/v1') THEN x
    WHEN x ~ '^/r/[^/]+$' THEN '/r/:code'
    WHEN x ~ '^/(ats|cv-standards|guides|industries|roles|vs|de/lebenslauf-standards|es/industrias|es/normas-cv|fr/normes-cv|nl/cv-normen|pt/padroes-cv)/[^/]+$' THEN
      left(x, length(x) - length(last)) || CASE WHEN last ~ '^[a-z0-9][a-z0-9-]{0,79}$' THEN last ELSE ':slug' END
    ELSE '(unrouted page)' END
  FROM q, c
$$;

REVOKE ALL ON FUNCTION public.analytics_landing_path(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_landing_path(text) TO service_role;

-- ── end state ───────────────────────────────────────────────────────────────
DO $check$
DECLARE
  f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.analytics_landing_family(text)', 'public.analytics_landing_path(text)'] LOOP
    IF to_regprocedure(f) IS NULL THEN
      RAISE EXCEPTION 'end state: % is missing', f;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(f), 'EXECUTE') OR has_function_privilege('authenticated', to_regprocedure(f), 'EXECUTE') THEN
      RAISE EXCEPTION 'end state: a client role can call %', f;
    END IF;
    IF NOT has_function_privilege('service_role', to_regprocedure(f), 'EXECUTE') THEN
      RAISE EXCEPTION 'end state: the service role cannot call %', f;
    END IF;
    IF (SELECT provolatile FROM pg_proc WHERE oid = to_regprocedure(f)) <> 'i' THEN
      RAISE EXCEPTION 'end state: % is not IMMUTABLE', f;
    END IF;
  END LOOP;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname IN ('analytics_landing_family', 'analytics_landing_path')) <> 2 THEN
    RAISE EXCEPTION 'end state: a helper has more than one argument list';
  END IF;
  -- The city x hub pairs: a pair the site has is kept, anything else is :other.
  IF public.analytics_landing_path('/jobs/Remote/Chicago-IL/?utm_source=x') <> '/jobs/remote/chicago-il'
     OR public.analytics_landing_path('/jobs/second-chance/atlanta-ga#top') <> '/jobs/second-chance/atlanta-ga'
     OR public.analytics_landing_path('/jobs/part-time/denver-co') <> '/jobs/part-time/:other'
     OR public.analytics_landing_path('/jobs/entry-level/jane@example.com') <> '/jobs/entry-level/:other'
     OR public.analytics_landing_path('/jobs/remote') <> '/jobs/remote'
     OR public.analytics_landing_path('/jobs/no-degree/chicago-il') <> '(unrouted page)'
     OR public.analytics_landing_path('/jobs/remote/chicago-il/x') <> '(unrouted page)'
     OR public.analytics_landing_family('/jobs/entry-level/new-york-ny') <> 'hub'
     OR public.analytics_landing_family('/jobs/remote/:other') <> 'hub'
     OR public.analytics_landing_family('/jobs/no-degree/chicago-il') <> 'other'
     -- round 43's arms are unchanged
     OR public.analytics_landing_path('/jobs/in/Seattle-WA/Bellevue-WA/') <> '/jobs/in/seattle-wa/bellevue-wa'
     OR public.analytics_landing_path('/jobs/field/jane-doe') <> '/jobs/field/:other'
     OR public.analytics_landing_path('/jobs/posting/greenhouse/acme/123?utm_source=x') <> '/jobs/posting/:id'
     OR public.analytics_landing_path('/job-alerts') <> '/job-alerts'
     OR public.analytics_landing_path('/someone@example.com') <> '(unrouted page)'
     OR public.analytics_landing_path(NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'end state: analytics_landing_path normalises a path wrongly';
  END IF;
END
$check$;

-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it replaces two service-role-only helpers, analytics_landing_family and analytics_landing_path (same signatures, IMMUTABLE, grants), so round 20's city x hub pages /jobs/<hub>/<city> read as hub pages with their pair kept only when the site has it (reviewed 2026-12-31, feat/1230-get-found-r20).
-- GET FOUND ROUND 20: THE CITY x HUB PAGES ARE HUB LANDING PATHS
--
-- Applies after 20261231060000 (round 43), whose two helpers it re-issues.
-- Reads nothing, adds no table, column, index, event or function. Every
-- statement is CREATE OR REPLACE: safe to run again.
--
-- WHY. Round 20 routes /jobs/remote/:city, /jobs/entry-level/:city,
-- /jobs/part-time/:city and /jobs/second-chance/:city (src/App.tsx,
-- src/pages/CityHubJobs.tsx). Round 43's helpers did not know them, so a
-- visit landing on one read family 'other' and path '(unrouted page)'.
--
-- WHAT IT CHANGES (each helper is round 43's word for word but for this):
--   analytics_landing_family(path)   /jobs/<live hub>/<one segment> is 'hub'
--       (the national hub's filter on a city page's place). No new family:
--       analytics_get_found's twelve family rows are unchanged.
--   analytics_landing_path(path)   in the hub family, /jobs/<hub> is kept as
--       it is; /jobs/<hub>/<city> keeps its city only when "<hub>/<city>" is
--       in CITY_HUB_PAGE_SLUGS (src/data/city-hub-pages.ts, listed here; a
--       test, src/test/get-found-r20-city-hub-landing-paths.test.ts, holds it
--       equal), else /jobs/<hub>/:other, so a typed address never survives
--       and a pair that has no page (the worker answers it 404) is never its
--       own row. A pair the site adds is added here, or its visits read
--       /jobs/<hub>/:other. The field, city and town catalogue is round 43's.
--   analytics_get_found and analytics_get_found_week call both by name, so
--   by_path and the week report pick this up with no change of their own.
--
-- WHO CAN CALL. The service role only: PUBLIC, anon and authenticated are
-- revoked on both by name below.
--
-- UNDO: re-issue analytics_landing_family and analytics_landing_path from
-- 20261231060000 (those two functions alone).

-- ── the family helper, with the city x hub pages ────────────────────────────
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
    -- Round 20: a city x hub page (/jobs/<live hub>/<city-st>) is a hub page.
    WHEN x ~ '^/jobs/(remote|entry-level|part-time|second-chance)/[^/]+$' THEN 'hub'
    WHEN x IN ('/ghost-job-index', '/entry-level-index', '/hiring-trends', '/pay-transparency') OR x LIKE '/research/%' THEN 'study'
    WHEN x IN ('/job-alerts', '/alerts/confirm', '/email/unsubscribe') THEN 'alert_pages'
    ELSE 'other' END
  FROM p
$$;

-- ── the path helper, with the city x hub pairs ──────────────────────────────
-- The family is read on the raw input, exactly as the reader reads it, so the
-- path never leaves its family. Every other arm is round 43's.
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

REVOKE ALL ON FUNCTION public.analytics_landing_family(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_landing_family(text) TO service_role;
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

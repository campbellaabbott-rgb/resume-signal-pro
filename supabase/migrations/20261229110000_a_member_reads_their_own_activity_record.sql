-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-12-29, feat/1229-account-erase-export, accounts and tools round 2).
--
-- A MEMBER READS THEIR OWN ACTIVITY RECORD (accounts-tools round 2, feature
-- F23 "My activity").
--
-- WHAT THIS ADDS. account_my_activity(p_limit), for the signed-in member only:
-- a summary of what 20261227100000 recorded about them, the same rows
-- account_erase_personal_data deletes (20261229100000) and the export holds:
-- the events joined to the account, and the anonymous events of the browsers
-- whose analytics_visitors row names the account. It answers
--   {available, total, first_at, last_at,
--    by_name:  [{name, n}]                       the 20 commonest kinds,
--    searches: [{at, q, location, results}]      the 20 newest board searches,
--    recent:   [{at, name, route, element, target_kind}]  the newest p_limit (1-200, default 50),
--    browsers: [{first_seen, last_seen, device, browser, os, country}]}
-- or {available: false} while the analytics tables are absent.
--
-- WHO. A definer with an empty search_path, so it reads the service-role-only
-- tables, but every row it reads is filtered by auth.uid(): a caller with no
-- session is refused (42501), and no argument names whose record is read.
-- EXECUTE is revoked from PUBLIC and anon and granted to authenticated and
-- service_role only. Nothing is written.
--
-- LOAD. The account page calls it only when the member opens the card, never
-- on page load. Each read uses the per-member and per-browser indexes
-- (analytics_events_user_at, analytics_events_visitor_at, analytics_visitors_user).
--
-- It does not touch the analytics functions or tables that 20261227100000 and
-- 20261228100000 define, and its name is not theirs (analytics_*), so either
-- order applies. Sorts after both; needs neither to apply (the tables are
-- checked with to_regclass when it runs). Safe to re-run.
-- Verify: src/test/my-activity-shows-what-we-recorded-about-you.test.tsx.

SET LOCAL statement_timeout = '1min';

CREATE OR REPLACE FUNCTION public.account_my_activity(p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v_visitors uuid[] := '{}'::uuid[];
  v_out jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'account_my_activity: sign in to read your activity' USING ERRCODE = '42501';
  END IF;
  IF to_regclass('public.analytics_events') IS NULL OR to_regclass('public.analytics_visitors') IS NULL THEN
    RETURN jsonb_build_object('available', false);
  END IF;

  SELECT coalesce(array_agg(v.visitor_id), '{}'::uuid[]) INTO v_visitors
    FROM public.analytics_visitors v WHERE v.user_id = v_uid;

  -- Round 2 review: only a search's props are read (the card shows nothing
  -- else from them), so a long record does not carry every event's props
  -- (up to 8 kB each) through the materialized set.
  WITH mine AS MATERIALIZED (
    SELECT e.at, e.name, e.route, e.element, e.target_kind, CASE WHEN e.name = 'board_search' THEN e.props END AS props
      FROM public.analytics_events e WHERE e.user_id = v_uid
    UNION ALL
    SELECT e.at, e.name, e.route, e.element, e.target_kind, CASE WHEN e.name = 'board_search' THEN e.props END AS props
      FROM public.analytics_events e
     WHERE e.user_id IS NULL AND cardinality(v_visitors) > 0 AND e.visitor_id = ANY (v_visitors)
  )
  SELECT jsonb_build_object(
    'available', true,
    'total', (SELECT count(*) FROM mine),
    'first_at', (SELECT min(m.at) FROM mine m),
    'last_at', (SELECT max(m.at) FROM mine m),
    'by_name', coalesce((
      SELECT jsonb_agg(jsonb_build_object('name', k.name, 'n', k.n) ORDER BY k.n DESC, k.name)
        FROM (SELECT m.name, count(*) AS n FROM mine m GROUP BY m.name ORDER BY count(*) DESC, m.name LIMIT 20) k), '[]'::jsonb),
    'searches', coalesce((
      SELECT jsonb_agg(jsonb_build_object('at', s.at, 'q', s.q, 'location', s.location, 'results', s.results) ORDER BY s.at DESC)
        FROM (SELECT m.at, left(coalesce(m.props ->> 'q', ''), 200) AS q, left(coalesce(m.props ->> 'location', ''), 120) AS location,
                     CASE WHEN m.props ->> 'results' ~ '^[0-9]{1,9}$' THEN (m.props ->> 'results')::int END AS results
                FROM mine m
               WHERE m.name = 'board_search' AND coalesce(m.props ->> 'kind', 'search') = 'search'
               ORDER BY m.at DESC LIMIT 20) s), '[]'::jsonb),
    'recent', coalesce((
      SELECT jsonb_agg(jsonb_build_object('at', r.at, 'name', r.name, 'route', r.route, 'element', r.element, 'target_kind', r.target_kind) ORDER BY r.at DESC)
        FROM (SELECT m.at, m.name, m.route, m.element, m.target_kind FROM mine m ORDER BY m.at DESC LIMIT v_limit) r), '[]'::jsonb),
    'browsers', coalesce((
      SELECT jsonb_agg(jsonb_build_object('first_seen', b.first_seen, 'last_seen', b.last_seen, 'device', b.device,
                                          'browser', b.browser, 'os', b.os, 'country', b.country) ORDER BY b.last_seen DESC)
        FROM public.analytics_visitors b WHERE b.user_id = v_uid), '[]'::jsonb)
  ) INTO v_out;
  RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public.account_my_activity(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.account_my_activity(integer) TO authenticated, service_role;

COMMENT ON FUNCTION public.account_my_activity(integer) IS
  'The signed-in member''s own activity record (accounts-tools round 2, F23): events joined to auth.uid() and the anonymous '
  'events of the browsers whose analytics_visitors row names it, as totals, the commonest kinds, the newest searches and '
  'events, and the browsers. Refuses a caller with no session; reads nobody else''s rows; writes nothing. 20261229110000.';

-- Self-verifying: a definer with a fixed search_path, closed to anon and open
-- to authenticated, and a caller with no session is refused.
DO $$
DECLARE
  f text := 'public.account_my_activity(integer)';
  v_cfg text[];
  v_def boolean;
BEGIN
  SELECT p.prosecdef, p.proconfig INTO v_def, v_cfg FROM pg_proc p WHERE p.oid = f::regprocedure;
  IF NOT coalesce(v_def, false) THEN RAISE EXCEPTION '% is not a security definer', f; END IF;
  IF v_cfg IS NULL OR NOT EXISTS (SELECT 1 FROM unnest(v_cfg) c WHERE c LIKE 'search_path=%') THEN
    RAISE EXCEPTION '% has no fixed search_path', f;
  END IF;
  IF has_function_privilege('anon', f, 'EXECUTE') THEN RAISE EXCEPTION '% is executable by anon', f; END IF;
  IF NOT has_function_privilege('authenticated', f, 'EXECUTE') THEN RAISE EXCEPTION '% is not executable by authenticated', f; END IF;
  BEGIN
    PERFORM public.account_my_activity(10);
    RAISE EXCEPTION '% answered a caller with no session', f;
  EXCEPTION WHEN insufficient_privilege THEN
    NULL;
  END;
  RAISE NOTICE 'self-verify 20261229110000: account_my_activity reads only the signed-in member''s record';
END $$;

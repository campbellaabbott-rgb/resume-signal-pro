-- lovable-cron-fallback-reviewed: no sub-hourly cron; this file schedules one hourly job, analytics-rollup at minute 17, that rebuilds two days of daily totals (reviewed 2026-12-27, feat/1227-user-analytics).
--
-- EVERY TOUCH THE SITE RECORDS IS ONE ROW ONLY THE OWNER READS (owner
-- 2026-12-27: "lets build out analytics so we can understand our users
-- better. I wanna know everything they touch or search for on the platform";
-- "Make number 2 really robust. I want to know everything").
--
-- WHAT THIS ADDS.
--   analytics_events   one row per thing a visitor or member did: a page view,
--                      a click on any control, a search, a Check fit, a save,
--                      an apply click-out, an error, a slow load. The browser
--                      mints each row's event_id, so a retry, a beacon and the
--                      offline queue can all send the same event and it is
--                      stored once (ON CONFLICT DO NOTHING).
--   analytics_visitors one row per browser: first and last seen, the first and
--                      the latest source (referrer, campaign, landing page),
--                      device, and the member it belongs to once they sign in.
--   analytics_daily    daily totals the dashboard's trend reads, rebuilt for
--                      today and yesterday each hour by analytics_rollup_recent.
--   analytics_rate     per-address hourly event counter (the flood bound).
--
-- WHO CAN READ AND WRITE. Nobody but the service role. RLS is on with no
-- policy; PUBLIC, anon and authenticated are revoked explicitly on every table
-- and every function (Supabase's default grants would otherwise give them all
-- of it). Rows arrive only through the track-event edge function, which calls
-- analytics_ingest with the service role; the dashboard reads only through the
-- analytics-dashboard edge function, which checks the owner's admin password
-- (adminKeyAccepted, as get-analytics does) and then calls the readers with the service role.
--
-- WHAT IS NEVER STORED. Passwords, payment details, work authorisation, and
-- anything typed into a field other than a search or filter box: the edge
-- function drops such keys before this function sees them. Addresses are kept
-- only as a keyed hash in analytics_rate, for the limit, and pruned after two days.
--
-- KEPT. Owner decision (2026-11-21, keep data longer): event rows are kept;
-- the per-address counter is pruned after two days. The Privacy page
-- states it.
--
-- SPEED AT MILLIONS OF ROWS. A BRIN index on the time column (rows arrive in
-- time order, so it stays tiny), btree indexes for the per-member, per-visitor,
-- per-search and per-name reads, and the daily rollup for trends.
--
-- UNDO: SELECT cron.unschedule('analytics-rollup'); DROP the four tables and
-- the analytics_* functions.
SET lock_timeout = '5s';

-- ── tables ──────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.analytics_events (
  event_id     uuid PRIMARY KEY,
  at           timestamptz NOT NULL DEFAULT now(),
  received_at  timestamptz NOT NULL DEFAULT now(),
  name         text NOT NULL CHECK (name ~ '^[a-z][a-z0-9_.:-]{0,63}$'),
  route        text CHECK (route IS NULL OR char_length(route) <= 200),
  element      text CHECK (element IS NULL OR char_length(element) <= 120),
  target_kind  text CHECK (target_kind IS NULL OR char_length(target_kind) <= 32),
  target_id    text CHECK (target_id IS NULL OR char_length(target_id) <= 200),
  search_id    uuid,
  position     integer CHECK (position IS NULL OR position BETWEEN 1 AND 100000),
  props        jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (pg_column_size(props) <= 8192),
  visitor_id   uuid,
  user_id      uuid,
  session_id   uuid,
  seq          integer,
  source_class text CHECK (source_class IS NULL OR char_length(source_class) <= 16),
  referrer     text CHECK (referrer IS NULL OR char_length(referrer) <= 300),
  utm_source   text CHECK (utm_source IS NULL OR char_length(utm_source) <= 100),
  utm_medium   text CHECK (utm_medium IS NULL OR char_length(utm_medium) <= 100),
  utm_campaign text CHECK (utm_campaign IS NULL OR char_length(utm_campaign) <= 100),
  country      text CHECK (country IS NULL OR country ~ '^[A-Z]{2}$'),
  language     text CHECK (language IS NULL OR char_length(language) <= 20),
  timezone     text CHECK (timezone IS NULL OR char_length(timezone) <= 64),
  device       text CHECK (device IS NULL OR device IN ('mobile', 'tablet', 'desktop', 'bot', 'other')),
  browser      text CHECK (browser IS NULL OR char_length(browser) <= 32),
  os           text CHECK (os IS NULL OR char_length(os) <= 32),
  screen       text CHECK (screen IS NULL OR char_length(screen) <= 20),
  is_bot       boolean NOT NULL DEFAULT false,
  bot_reason   text CHECK (bot_reason IS NULL OR char_length(bot_reason) <= 40),
  consent      text NOT NULL DEFAULT 'granted' CHECK (consent IN ('granted', 'automatic', 'cookieless'))
);

CREATE INDEX IF NOT EXISTS analytics_events_at_brin ON public.analytics_events USING brin (at);
CREATE INDEX IF NOT EXISTS analytics_events_name_at ON public.analytics_events (name, at DESC);
CREATE INDEX IF NOT EXISTS analytics_events_user_at ON public.analytics_events (user_id, at DESC) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_visitor_at ON public.analytics_events (visitor_id, at DESC) WHERE visitor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_session ON public.analytics_events (session_id, at) WHERE session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_events_search ON public.analytics_events (search_id) WHERE search_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.analytics_visitors (
  visitor_id  uuid PRIMARY KEY,
  user_id     uuid,
  first_seen  timestamptz NOT NULL DEFAULT now(),
  last_seen   timestamptz NOT NULL DEFAULT now(),
  first_touch jsonb,
  last_touch  jsonb,
  country     text,
  device      text,
  browser     text,
  os          text,
  language    text,
  timezone    text,
  is_bot      boolean NOT NULL DEFAULT false,
  events      bigint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS analytics_visitors_user ON public.analytics_visitors (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_visitors_first_seen ON public.analytics_visitors (first_seen);

CREATE TABLE IF NOT EXISTS public.analytics_daily (
  day          date NOT NULL,
  name         text NOT NULL,
  route        text NOT NULL DEFAULT '',
  source_class text NOT NULL DEFAULT '',
  country      text NOT NULL DEFAULT '',
  device       text NOT NULL DEFAULT '',
  signed_in    boolean NOT NULL,
  is_bot       boolean NOT NULL,
  events       bigint NOT NULL,
  visitors     bigint NOT NULL,
  members      bigint NOT NULL,
  PRIMARY KEY (day, name, route, source_class, country, device, signed_in, is_bot)
);

CREATE TABLE IF NOT EXISTS public.analytics_rate (
  bucket text NOT NULL,
  hour   timestamptz NOT NULL,
  n      integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, hour)
);

ALTER TABLE public.analytics_events   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_daily    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_rate     ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.analytics_events, public.analytics_visitors, public.analytics_daily,
  public.analytics_rate FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.analytics_events, public.analytics_visitors, public.analytics_daily,
  public.analytics_rate TO service_role;

-- ── the writer ──────────────────────────────────────────────────────────────
-- p_events: an array of rows already validated and bounded by track-event.
-- p_bucket: the keyed hash of the caller's address; p_hour_cap: its hourly
-- allowance. Returns {recorded, duplicate, limited}.
CREATE OR REPLACE FUNCTION public.analytics_ingest(p_events jsonb, p_bucket text, p_hour_cap integer DEFAULT 5000)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer;
  v_used integer;
  v_rec integer := 0;
  v_hour timestamptz := date_trunc('hour', now());
BEGIN
  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RETURN jsonb_build_object('recorded', 0, 'duplicate', 0, 'limited', 0);
  END IF;
  v_n := jsonb_array_length(p_events);
  IF v_n = 0 OR v_n > 100 THEN
    RETURN jsonb_build_object('recorded', 0, 'duplicate', 0, 'limited', v_n);
  END IF;

  INSERT INTO public.analytics_rate AS r (bucket, hour, n)
  VALUES (left(coalesce(p_bucket, 'unknown'), 64), v_hour, v_n)
  ON CONFLICT (bucket, hour) DO UPDATE SET n = r.n + excluded.n
  RETURNING r.n INTO v_used;
  IF v_used = v_n THEN
    DELETE FROM public.analytics_rate WHERE hour < now() - interval '2 days';
  END IF;
  IF v_used > greatest(coalesce(p_hour_cap, 5000), 1) THEN
    RETURN jsonb_build_object('recorded', 0, 'duplicate', 0, 'limited', v_n);
  END IF;

  WITH r AS (
    SELECT * FROM jsonb_to_recordset(p_events) AS x(
      event_id uuid, at timestamptz, name text, route text, element text, target_kind text, target_id text,
      search_id uuid, "position" integer, props jsonb, visitor_id uuid, user_id uuid, session_id uuid, seq integer,
      source_class text, referrer text, utm_source text, utm_medium text, utm_campaign text, country text,
      language text, timezone text, device text, browser text, os text, screen text, is_bot boolean,
      bot_reason text, consent text)
    WHERE x.event_id IS NOT NULL AND x.name IS NOT NULL
  ), ins AS (
    INSERT INTO public.analytics_events AS e (
      event_id, at, name, route, element, target_kind, target_id, search_id, position, props, visitor_id,
      user_id, session_id, seq, source_class, referrer, utm_source, utm_medium, utm_campaign, country,
      language, timezone, device, browser, os, screen, is_bot, bot_reason, consent)
    SELECT event_id, coalesce(at, now()), name, route, element, target_kind, target_id, search_id, "position",
           coalesce(props, '{}'::jsonb), visitor_id, user_id, session_id, seq, source_class, referrer,
           utm_source, utm_medium, utm_campaign, country, language, timezone, device, browser, os, screen,
           coalesce(is_bot, false), bot_reason, coalesce(consent, 'granted')
      FROM r
    ON CONFLICT (event_id) DO NOTHING
    RETURNING e.*
  ), v AS (
    SELECT visitor_id,
           max(user_id::text)::uuid AS user_id,
           min(at) AS first_at, max(at) AS last_at,
           (array_agg(props->'touch' ORDER BY at) FILTER (WHERE props ? 'touch'))[1] AS first_touch,
           (array_agg(props->'touch' ORDER BY at DESC) FILTER (WHERE props ? 'touch'))[1] AS last_touch,
           max(country) AS country, max(device) AS device, max(browser) AS browser, max(os) AS os,
           max(language) AS language, max(timezone) AS timezone, bool_or(is_bot) AS is_bot, count(*) AS n
      FROM ins WHERE visitor_id IS NOT NULL GROUP BY visitor_id
  ), up AS (
    INSERT INTO public.analytics_visitors AS a (visitor_id, user_id, first_seen, last_seen, first_touch, last_touch,
      country, device, browser, os, language, timezone, is_bot, events)
    SELECT visitor_id, user_id, first_at, last_at, first_touch, last_touch, country, device, browser, os, language,
           timezone, is_bot, n FROM v
    ON CONFLICT (visitor_id) DO UPDATE SET
      user_id     = coalesce(a.user_id, excluded.user_id),
      first_seen  = least(a.first_seen, excluded.first_seen),
      last_seen   = greatest(a.last_seen, excluded.last_seen),
      first_touch = coalesce(a.first_touch, excluded.first_touch),
      last_touch  = coalesce(excluded.last_touch, a.last_touch),
      country     = coalesce(excluded.country, a.country),
      device      = coalesce(excluded.device, a.device),
      browser     = coalesce(excluded.browser, a.browser),
      os          = coalesce(excluded.os, a.os),
      language    = coalesce(excluded.language, a.language),
      timezone    = coalesce(excluded.timezone, a.timezone),
      is_bot      = a.is_bot OR excluded.is_bot,
      events      = a.events + excluded.events
    RETURNING 1
  )
  SELECT (SELECT count(*) FROM ins) INTO v_rec;

  -- A yes in a browser that already held a stored id from an earlier visit:
  -- the tab's cookieless rows (props.from_visitor, the id the tab held in
  -- memory) join that stored id.
  UPDATE public.analytics_events e
     SET visitor_id = s.visitor_id
    FROM (SELECT DISTINCT (x.props->>'from_visitor')::uuid AS from_visitor, x.visitor_id
            FROM jsonb_to_recordset(p_events) AS x(name text, visitor_id uuid, props jsonb)
           WHERE x.name = 'consent_granted' AND x.visitor_id IS NOT NULL
             AND x.props->>'from_visitor' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
             AND (x.props->>'from_visitor')::uuid <> x.visitor_id) s
   WHERE e.visitor_id = s.from_visitor;
  DELETE FROM public.analytics_visitors a
   USING (SELECT (x.props->>'from_visitor')::uuid AS from_visitor, x.visitor_id
            FROM jsonb_to_recordset(p_events) AS x(name text, visitor_id uuid, props jsonb)
           WHERE x.name = 'consent_granted' AND x.visitor_id IS NOT NULL
             AND x.props->>'from_visitor' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') s
   WHERE a.visitor_id = s.from_visitor AND s.from_visitor <> s.visitor_id;

  -- Stitching: a browser that signed in hands its earlier rows to the member.
  UPDATE public.analytics_events e
     SET user_id = s.user_id
    FROM (SELECT DISTINCT x.visitor_id, x.user_id
            FROM jsonb_to_recordset(p_events) AS x(visitor_id uuid, user_id uuid, name text)
           WHERE x.visitor_id IS NOT NULL AND x.user_id IS NOT NULL) s
   WHERE e.visitor_id = s.visitor_id AND e.user_id IS NULL;
  UPDATE public.analytics_visitors a
     SET user_id = s.user_id
    FROM (SELECT DISTINCT ON (x.visitor_id) x.visitor_id, x.user_id
            FROM jsonb_to_recordset(p_events) AS x(visitor_id uuid, user_id uuid)
           WHERE x.visitor_id IS NOT NULL AND x.user_id IS NOT NULL) s
   WHERE a.visitor_id = s.visitor_id AND a.user_id IS DISTINCT FROM s.user_id;

  RETURN jsonb_build_object('recorded', v_rec, 'duplicate', v_n - v_rec, 'limited', 0);
END;
$$;

-- ── the shared scope every reader filters by ────────────────────────────────
-- p_filter: {source, country, device, signed_in: "yes"|"no", humans_only: bool (default true)}.
CREATE OR REPLACE FUNCTION public.analytics_scope(p_from timestamptz, p_to timestamptz, p_filter jsonb)
RETURNS SETOF public.analytics_events
LANGUAGE sql
STABLE
-- No SET clause and not a definer, so the planner inlines it into each reader
-- and the time and name indexes are used; every name in it is schema-qualified.
AS $$
  SELECT e.* FROM public.analytics_events e
   WHERE e.at >= p_from AND e.at < p_to
     AND (nullif(p_filter->>'source', '') IS NULL OR e.source_class = p_filter->>'source')
     AND (nullif(p_filter->>'country', '') IS NULL OR e.country = upper(p_filter->>'country'))
     AND (nullif(p_filter->>'device', '') IS NULL OR e.device = p_filter->>'device')
     AND (nullif(p_filter->>'signed_in', '') IS NULL OR ((p_filter->>'signed_in') = 'yes') = (e.user_id IS NOT NULL))
     AND (coalesce((p_filter->>'humans_only')::boolean, true) = false OR NOT e.is_bot)
$$;

-- The one name for "who did it": the member once known, else the browser.
CREATE OR REPLACE FUNCTION public.analytics_actor(p_user uuid, p_visitor uuid)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN p_user IS NOT NULL THEN 'u:' || p_user::text
              WHEN p_visitor IS NOT NULL THEN 'v:' || p_visitor::text END
$$;

-- The time zone days are counted in: p_filter.tz when it is a zone Postgres
-- knows, else the owner's, America/New_York.
CREATE OR REPLACE FUNCTION public.analytics_tz(p_filter jsonb)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT z.name FROM pg_timezone_names z WHERE z.name = nullif(p_filter->>'tz', '') LIMIT 1), 'America/New_York')
$$;

-- A search the visitor ran: a board_search whose kind is "search" (typed
-- words, a place or a filter on the board). Board loads with nothing typed
-- ("browse") and lists other pages fill by themselves ("listing") are
-- counted only when p_filter.all_searches is true.
CREATE OR REPLACE FUNCTION public.analytics_is_search(p_name text, p_props jsonb, p_filter jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_name = 'board_search'
     AND (coalesce((p_filter->>'all_searches')::boolean, false) OR coalesce(p_props->>'kind', 'search') = 'search')
$$;

-- ── readers ─────────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.analytics_overview(p_from timestamptz, p_to timestamptz, p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v jsonb;
  v_new_members bigint := 0;
  v_daily jsonb;
BEGIN
  SELECT jsonb_build_object(
           'events', count(*),
           'visitors', count(DISTINCT visitor_id),
           'members', count(DISTINCT user_id),
           'actors', count(DISTINCT public.analytics_actor(user_id, visitor_id)),
           'tz', public.analytics_tz(p_filter),
           'sessions', count(DISTINCT session_id),
           'page_views', count(*) FILTER (WHERE name = 'page_view'),
           'searches', count(*) FILTER (WHERE public.analytics_is_search(name, props, p_filter)),
           'clicks', count(*) FILTER (WHERE name = 'click'),
           'errors', count(*) FILTER (WHERE name IN ('error', 'fetch_failed')),
           'sign_ups', count(*) FILTER (WHERE name = 'sign_up'),
           'fits', count(*) FILTER (WHERE name = 'check_fit_scored'),
           'saves', count(*) FILTER (WHERE name = 'job_saved'),
           'applies', count(*) FILTER (WHERE name = 'apply_click'),
           'returning_visitors', count(DISTINCT visitor_id) FILTER (WHERE visitor_id IN (
              SELECT a.visitor_id FROM public.analytics_visitors a WHERE a.first_seen < p_from)))
    INTO v
    FROM public.analytics_scope(p_from, p_to, p_filter);

  IF to_regclass('auth.users') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM auth.users WHERE created_at >= $1 AND created_at < $2' INTO v_new_members USING p_from, p_to;
  END IF;

  SELECT coalesce(jsonb_agg(d ORDER BY d.day), '[]'::jsonb) INTO v_daily FROM (
    SELECT (at AT TIME ZONE public.analytics_tz(p_filter))::date AS day, count(*) AS events, count(DISTINCT visitor_id) AS visitors,
           count(DISTINCT user_id) AS members, count(*) FILTER (WHERE name = 'page_view') AS page_views,
           count(*) FILTER (WHERE public.analytics_is_search(name, props, p_filter)) AS searches,
           count(*) FILTER (WHERE name = 'check_fit_scored') AS fits,
           count(*) FILTER (WHERE name = 'job_saved') AS saves,
           count(*) FILTER (WHERE name = 'apply_click') AS applies,
           count(*) FILTER (WHERE name IN ('error', 'fetch_failed')) AS errors,
           count(DISTINCT public.analytics_actor(user_id, visitor_id)) AS actors
      FROM public.analytics_scope(p_from, p_to, p_filter) GROUP BY 1) d;

  RETURN v || jsonb_build_object('new_members', v_new_members, 'daily', v_daily);
END;
$$;

CREATE OR REPLACE FUNCTION public.analytics_top(p_dim text, p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_name text DEFAULT NULL, p_limit integer DEFAULT 50)
RETURNS TABLE (key text, events bigint, actors bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_dim NOT IN ('route', 'element', 'name', 'referrer', 'source_class', 'utm_source', 'utm_medium', 'utm_campaign',
                   'country', 'device', 'browser', 'os', 'language', 'timezone', 'screen', 'target_id', 'landing') THEN
    RAISE EXCEPTION 'not a dimension: %', p_dim;
  END IF;
  IF p_dim = 'landing' THEN
    RETURN QUERY
      SELECT coalesce(s.route, '(none)'), count(*)::bigint, count(DISTINCT public.analytics_actor(s.user_id, s.visitor_id))::bigint
        FROM public.analytics_scope(p_from, p_to, p_filter) s
       WHERE s.name = 'session_start'
       GROUP BY 1 ORDER BY 2 DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 500);
    RETURN;
  END IF;
  RETURN QUERY
    SELECT coalesce(CASE p_dim
             WHEN 'route' THEN s.route WHEN 'element' THEN coalesce(s.route, '') || ' · ' || coalesce(s.element, '')
             WHEN 'name' THEN s.name WHEN 'referrer' THEN s.referrer WHEN 'source_class' THEN s.source_class
             WHEN 'utm_source' THEN s.utm_source WHEN 'utm_medium' THEN s.utm_medium WHEN 'utm_campaign' THEN s.utm_campaign
             WHEN 'country' THEN s.country WHEN 'device' THEN s.device WHEN 'browser' THEN s.browser WHEN 'os' THEN s.os
             WHEN 'language' THEN s.language WHEN 'timezone' THEN s.timezone WHEN 'screen' THEN s.screen
             WHEN 'target_id' THEN s.target_id END, '(none)'),
           count(*)::bigint,
           count(DISTINCT public.analytics_actor(s.user_id, s.visitor_id))::bigint
      FROM public.analytics_scope(p_from, p_to, p_filter) s
     WHERE (p_name IS NULL OR s.name = p_name)
     GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT least(greatest(coalesce(p_limit, 50), 1), 500);
END;
$$;

-- Steps are event names, or name|element, or tracker:interviewing / tracker:offer
-- (a member's tracker row at that stage). Each actor counts at a step only if
-- they did it after the step before, inside the window.
CREATE OR REPLACE FUNCTION public.analytics_funnel(p_steps text[], p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS TABLE (step_no integer, step text, actors bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  i integer;
  v_step text;
  v_name text;
  v_el text;
  v_prev text := NULL;
  v_n bigint;
BEGIN
  IF p_steps IS NULL OR array_length(p_steps, 1) IS NULL OR array_length(p_steps, 1) < 2 OR array_length(p_steps, 1) > 5 THEN
    RAISE EXCEPTION 'a funnel has two to five steps';
  END IF;
  CREATE TEMP TABLE IF NOT EXISTS af_reach (actor text PRIMARY KEY, uid uuid, t timestamptz, hit boolean NOT NULL DEFAULT false) ON COMMIT DROP;
  TRUNCATE af_reach;
  FOR i IN 1 .. array_length(p_steps, 1) LOOP
    v_step := p_steps[i];
    IF v_step LIKE 'tracker:%' THEN
      IF i = 1 THEN RAISE EXCEPTION 'a tracker stage cannot open a funnel'; END IF;
      IF to_regclass('public.user_applications') IS NOT NULL THEN
        EXECUTE format($q$DELETE FROM af_reach r WHERE r.uid IS NULL OR NOT EXISTS (
            SELECT 1 FROM public.user_applications ua WHERE ua.user_id = r.uid AND ua.status = ANY (%L::text[]))$q$,
          CASE split_part(v_step, ':', 2) WHEN 'offer' THEN ARRAY['offer'] ELSE ARRAY['interviewing', 'offer'] END);
      ELSE
        TRUNCATE af_reach;
      END IF;
    ELSE
      v_name := split_part(v_step, '|', 1);
      v_el := nullif(split_part(v_step, '|', 2), '');
      IF i = 1 THEN
        INSERT INTO af_reach (actor, uid, t)
          SELECT public.analytics_actor(s.user_id, s.visitor_id), max(s.user_id::text)::uuid, min(s.at)
            FROM public.analytics_scope(p_from, p_to, p_filter) s
           WHERE s.name = v_name AND (v_el IS NULL OR s.element = v_el)
             AND public.analytics_actor(s.user_id, s.visitor_id) IS NOT NULL
           GROUP BY 1;
      ELSE
        -- The earliest event of this step at or after the actor's previous
        -- step (strictly after when the step repeats the one before it, so
        -- one event never counts twice).
        WITH nxt AS (
          SELECT r.actor, min(s.at) AS t
            FROM af_reach r
            JOIN public.analytics_scope(p_from, p_to, p_filter) s
              ON public.analytics_actor(s.user_id, s.visitor_id) = r.actor
             AND (s.at > r.t OR (s.at = r.t AND v_name IS DISTINCT FROM v_prev))
           WHERE s.name = v_name AND (v_el IS NULL OR s.element = v_el)
           GROUP BY r.actor)
        UPDATE af_reach r SET t = nxt.t, hit = true FROM nxt WHERE nxt.actor = r.actor;
        DELETE FROM af_reach WHERE NOT hit;
        UPDATE af_reach SET hit = false;
      END IF;
      v_prev := v_name;
    END IF;
    SELECT count(*) INTO v_n FROM af_reach;
    step_no := i; step := v_step; actors := v_n;
    RETURN NEXT;
  END LOOP;
  DROP TABLE IF EXISTS af_reach;
END;
$$;

-- Weekly cohorts by an actor's first event in the range; active = any event that week.
CREATE OR REPLACE FUNCTION public.analytics_retention(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_weeks integer DEFAULT 8)
RETURNS TABLE (cohort date, size bigint, week integer, active bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH ev AS (
    SELECT public.analytics_actor(user_id, visitor_id) AS actor, at
      FROM public.analytics_scope(p_from, p_to, p_filter)
     WHERE public.analytics_actor(user_id, visitor_id) IS NOT NULL
  ), firsts AS (
    SELECT actor, date_trunc('week', min(at) AT TIME ZONE public.analytics_tz(p_filter))::date AS cohort FROM ev GROUP BY actor
  ), sizes AS (
    SELECT cohort, count(*) AS size FROM firsts GROUP BY cohort
  ), act AS (
    SELECT f.cohort, ((date_trunc('week', e.at AT TIME ZONE public.analytics_tz(p_filter))::date - f.cohort) / 7)::integer AS week,
           count(DISTINCT e.actor) AS active
      FROM ev e JOIN firsts f USING (actor)
     GROUP BY 1, 2
  )
  SELECT s.cohort, s.size, a.week, a.active
    FROM sizes s JOIN act a USING (cohort)
   WHERE a.week BETWEEN 0 AND least(greatest(coalesce(p_weeks, 8), 1), 26)
   ORDER BY 1, 3
$$;

-- One visitor's or one member's rows, newest first. A member's timeline
-- includes every browser stitched to them.
CREATE OR REPLACE FUNCTION public.analytics_timeline(p_visitor uuid DEFAULT NULL, p_user uuid DEFAULT NULL,
  p_limit integer DEFAULT 500)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_events jsonb;
  v_visitors jsonb;
  v_tracker jsonb := '[]'::jsonb;
BEGIN
  IF p_visitor IS NULL AND p_user IS NULL THEN RAISE EXCEPTION 'name a visitor or a member'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.first_seen), '[]'::jsonb) INTO v_visitors
    FROM public.analytics_visitors a
   WHERE (p_user IS NOT NULL AND a.user_id = p_user) OR (p_visitor IS NOT NULL AND a.visitor_id = p_visitor);
  SELECT coalesce(jsonb_agg(to_jsonb(t) - 'received_at' ORDER BY t.at DESC), '[]'::jsonb) INTO v_events FROM (
    SELECT e.* FROM public.analytics_events e
     WHERE (p_user IS NOT NULL AND (e.user_id = p_user OR e.visitor_id IN (
              SELECT a.visitor_id FROM public.analytics_visitors a WHERE a.user_id = p_user)))
        OR (p_visitor IS NOT NULL AND e.visitor_id = p_visitor)
     ORDER BY e.at DESC
     LIMIT least(greatest(coalesce(p_limit, 500), 1), 5000)) t;
  IF p_user IS NOT NULL AND to_regclass('public.user_applications') IS NOT NULL THEN
    EXECUTE 'SELECT coalesce(jsonb_agg(jsonb_build_object(''status'', status, ''n'', n)), ''[]''::jsonb)
               FROM (SELECT status, count(*) AS n FROM public.user_applications WHERE user_id = $1 GROUP BY status) x'
      INTO v_tracker USING p_user;
  END IF;
  RETURN jsonb_build_object('visitors', v_visitors, 'events', v_events, 'tracker', v_tracker);
END;
$$;

-- The most recently active visitors and members, to open a timeline from.
CREATE OR REPLACE FUNCTION public.analytics_actors(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 100)
RETURNS TABLE (actor text, user_id uuid, visitor_id uuid, events bigint, first_at timestamptz, last_at timestamptz,
  searches bigint, country text, device text, source_class text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.analytics_actor(s.user_id, s.visitor_id), max(s.user_id::text)::uuid, max(s.visitor_id::text)::uuid,
         count(*), min(s.at), max(s.at), count(*) FILTER (WHERE public.analytics_is_search(s.name, s.props, p_filter)),
         max(s.country), max(s.device), max(s.source_class)
    FROM public.analytics_scope(p_from, p_to, p_filter) s
   WHERE public.analytics_actor(s.user_id, s.visitor_id) IS NOT NULL
   GROUP BY 1 ORDER BY max(s.at) DESC LIMIT least(greatest(coalesce(p_limit, 100), 1), 1000)
$$;

-- Page-to-page moves inside a session, and where sessions end.
CREATE OR REPLACE FUNCTION public.analytics_paths(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH pv AS (
    SELECT session_id, route, at,
           lead(route) OVER (PARTITION BY session_id ORDER BY at, seq) AS next_route
      FROM public.analytics_scope(p_from, p_to, p_filter)
     WHERE name = 'page_view' AND session_id IS NOT NULL
  )
  SELECT jsonb_build_object(
    'moves', (SELECT coalesce(jsonb_agg(m), '[]'::jsonb) FROM (
                SELECT route AS "from", next_route AS "to", count(*) AS n FROM pv WHERE next_route IS NOT NULL
                 GROUP BY 1, 2 ORDER BY 3 DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) m),
    'exits', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM (
                SELECT route, count(*) AS n FROM pv WHERE next_route IS NULL
                 GROUP BY 1 ORDER BY 2 DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) x))
$$;

-- Searches: the board's own log (every caller, the site and the agents) and
-- what the site's searchers did next, joined by search id.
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
BEGIN
  IF to_regclass('public.job_board_search_events') IS NOT NULL THEN
    EXECUTE format($q$
      WITH s AS (SELECT lower(btrim(q)) AS q, lower(btrim(location)) AS location, results, total, coalesce(caller, 'site') AS caller, at
                   FROM public.job_board_search_events WHERE at >= $1 AND at < $2)
      SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM s),
        'top_terms', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (SELECT q, count(*) AS n, count(*) FILTER (WHERE results = 0) AS zero
                        FROM s WHERE q <> '' GROUP BY q ORDER BY 2 DESC, 1 LIMIT %1$s) t),
        'zero_terms', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (SELECT q, location, count(*) AS n
                        FROM s WHERE results = 0 GROUP BY 1, 2 ORDER BY 3 DESC, 1 LIMIT %1$s) t),
        'places', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (SELECT location, count(*) AS n
                        FROM s WHERE location <> '' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT %1$s) t),
        'callers', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (SELECT caller, count(*) AS n
                        FROM s GROUP BY 1 ORDER BY 2 DESC) t),
        'agent_terms', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (SELECT caller, q, location, count(*) AS n
                        FROM s WHERE caller <> 'site' GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT %1$s) t),
        'trend', (SELECT coalesce(jsonb_agg(t ORDER BY t.day), '[]'::jsonb) FROM (SELECT (at AT TIME ZONE 'UTC')::date AS day,
                        count(*) AS n, count(*) FILTER (WHERE results = 0) AS zero FROM s GROUP BY 1) t))$q$, v_lim)
      INTO v_board USING p_from, p_to;
  END IF;

  WITH srch AS (
    SELECT search_id, max(props->>'q') AS q, max(props->>'location') AS location, max(CASE WHEN props->>'results' ~ '^[0-9]{1,9}$' THEN (props->>'results')::int END) AS results
      FROM public.analytics_scope(p_from, p_to, p_filter)
     WHERE public.analytics_is_search(name, props, p_filter) AND search_id IS NOT NULL GROUP BY search_id
  ), nxt AS (
    SELECT e.search_id,
           count(*) FILTER (WHERE e.name = 'result_click') AS clicks,
           count(*) FILTER (WHERE e.name LIKE 'check_fit%') AS fits,
           count(*) FILTER (WHERE e.name = 'job_saved') AS saves,
           count(*) FILTER (WHERE e.name = 'apply_click') AS applies,
           min(e.position) FILTER (WHERE e.name = 'result_click') AS best_position
      FROM public.analytics_scope(p_from, p_to, p_filter) e
     WHERE e.search_id IN (SELECT search_id FROM srch) AND e.name <> 'board_search'
     GROUP BY e.search_id
  )
  SELECT jsonb_build_object(
    'searches', (SELECT count(*) FROM srch),
    'with_click', (SELECT count(*) FROM nxt WHERE clicks > 0),
    'with_apply', (SELECT count(*) FROM nxt WHERE applies > 0),
    'terms', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
        SELECT lower(coalesce(s.q, '')) AS q, count(*) AS searches, coalesce(sum(n.clicks), 0) AS clicks,
               coalesce(sum(n.fits), 0) AS fits, coalesce(sum(n.saves), 0) AS saves, coalesce(sum(n.applies), 0) AS applies,
               count(*) FILTER (WHERE s.results = 0) AS zero
          FROM srch s LEFT JOIN nxt n USING (search_id)
         GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT v_lim) t),
    'positions', (SELECT coalesce(jsonb_agg(t ORDER BY t.position), '[]'::jsonb) FROM (
        SELECT position, count(*) AS clicks FROM public.analytics_scope(p_from, p_to, p_filter)
         WHERE name = 'result_click' AND position IS NOT NULL AND position <= 50 GROUP BY 1) t),
    'suggestions', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
        SELECT coalesce(element, name) AS suggestion, count(*) AS n FROM public.analytics_scope(p_from, p_to, p_filter)
         WHERE name IN ('search_suggestion', 'filter_removed', 'filter_set') GROUP BY 1 ORDER BY 2 DESC LIMIT v_lim) t))
    INTO v_site;

  RETURN jsonb_build_object('board', v_board, 'site', v_site);
END;
$$;

-- Rage clicks and dead clicks by page and control.
CREATE OR REPLACE FUNCTION public.analytics_frustration(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50)
RETURNS TABLE (kind text, route text, element text, events bigint, actors bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.name, coalesce(s.route, ''), coalesce(s.element, ''), count(*),
         count(DISTINCT public.analytics_actor(s.user_id, s.visitor_id))
    FROM public.analytics_scope(p_from, p_to, p_filter) s
   WHERE s.name IN ('rage_click', 'dead_click')
   GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)
$$;

-- Where people hit problems: errors, failed calls to our functions, slow loads.
CREATE OR REPLACE FUNCTION public.analytics_health(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH s AS (SELECT * FROM public.analytics_scope(p_from, p_to, p_filter)
              WHERE name IN ('error', 'fetch_failed', 'web_vital', 'slow_fetch'))
  SELECT jsonb_build_object(
    'errors', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
        SELECT props->>'message' AS message, route, count(*) AS n,
               count(DISTINCT public.analytics_actor(user_id, visitor_id)) AS actors, max(at) AS last_at
          FROM s WHERE name = 'error' GROUP BY 1, 2 ORDER BY 3 DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) t),
    'fetch_failures', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
        SELECT props->>'fn' AS fn, props->>'status' AS status, route, count(*) AS n, max(at) AS last_at
          FROM s WHERE name IN ('fetch_failed', 'slow_fetch') GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) t),
    'vitals', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
        SELECT route, props->>'metric' AS metric, count(*) AS n,
               percentile_cont(0.75) WITHIN GROUP (ORDER BY (props->>'value')::double precision) AS p75
          FROM s WHERE name = 'web_vital' AND props->>'value' ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$'
         GROUP BY 1, 2 ORDER BY 3 DESC LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) t))
$$;

-- Agents and the API: the connector's daily counts by tool, host and outcome,
-- and keyed API calls by key and endpoint. Search words the agents sent are
-- in analytics_searches (agent_terms).
CREATE OR REPLACE FUNCTION public.analytics_agents(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mcp jsonb := '[]'::jsonb;
  v_api jsonb := '[]'::jsonb;
  v_days jsonb := '[]'::jsonb;
BEGIN
  IF to_regclass('public.mcp_calls_daily') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
                 SELECT tool, host, surface, outcome, sum(calls)::bigint AS calls FROM public.mcp_calls_daily
                  WHERE day >= ($1 AT TIME ZONE 'UTC')::date AND day <= ($2 AT TIME ZONE 'UTC')::date
                  GROUP BY 1, 2, 3, 4 ORDER BY 5 DESC) t$q$ INTO v_mcp USING p_from, p_to;
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.day), '[]'::jsonb) FROM (
                 SELECT day, sum(calls)::bigint AS calls FROM public.mcp_calls_daily
                  WHERE day >= ($1 AT TIME ZONE 'UTC')::date AND day <= ($2 AT TIME ZONE 'UTC')::date GROUP BY 1) t$q$
      INTO v_days USING p_from, p_to;
  END IF;
  IF to_regclass('public.api_usage') IS NOT NULL AND to_regclass('public.api_keys') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
                 SELECT k.key_prefix, k.name, k.tier, u.endpoint, sum(u.calls)::bigint AS calls
                   FROM public.api_usage u JOIN public.api_keys k ON k.id = u.key_id
                  WHERE u.day >= ($1 AT TIME ZONE 'UTC')::date AND u.day <= ($2 AT TIME ZONE 'UTC')::date
                  GROUP BY 1, 2, 3, 4 ORDER BY 5 DESC LIMIT 500) t$q$ INTO v_api USING p_from, p_to;
  END IF;
  RETURN jsonb_build_object('mcp', v_mcp, 'mcp_daily', v_days, 'api', v_api);
END;
$$;

-- ── the daily rollup ────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.analytics_rollup(p_day date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer;
BEGIN
  DELETE FROM public.analytics_daily WHERE day = p_day;
  INSERT INTO public.analytics_daily (day, name, route, source_class, country, device, signed_in, is_bot, events, visitors, members)
  SELECT p_day, name, coalesce(route, ''), coalesce(source_class, ''), coalesce(country, ''), coalesce(device, ''),
         user_id IS NOT NULL, is_bot, count(*), count(DISTINCT visitor_id), count(DISTINCT user_id)
    FROM public.analytics_events
   WHERE at >= p_day::timestamp AT TIME ZONE 'UTC' AND at < (p_day + 1)::timestamp AT TIME ZONE 'UTC'
   GROUP BY 2, 3, 4, 5, 6, 7, 8;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  -- One '*' row per day and segment: the day's distinct visitors and members,
  -- which summing the per-name rows would count once per name.
  INSERT INTO public.analytics_daily (day, name, route, source_class, country, device, signed_in, is_bot, events, visitors, members)
  SELECT p_day, '*', '', coalesce(source_class, ''), coalesce(country, ''), coalesce(device, ''),
         user_id IS NOT NULL, is_bot, count(*), count(DISTINCT visitor_id), count(DISTINCT user_id)
    FROM public.analytics_events
   WHERE at >= p_day::timestamp AT TIME ZONE 'UTC' AND at < (p_day + 1)::timestamp AT TIME ZONE 'UTC'
   GROUP BY 4, 5, 6, 7, 8;
  RETURN v_n;
END;
$$;

CREATE OR REPLACE FUNCTION public.analytics_rollup_recent()
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.analytics_rollup(((now() AT TIME ZONE 'UTC')::date) - 1)
       + public.analytics_rollup((now() AT TIME ZONE 'UTC')::date)
$$;

-- The trend from the rollup: fast at any size. Visitors and members are the
-- '*' rows' distinct counts per day and segment (a visitor on two days counts
-- on each; one who changed segment inside a day counts in each segment).
CREATE OR REPLACE FUNCTION public.analytics_daily_series(p_from date, p_to date, p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS TABLE (day date, events bigint, visitors bigint, members bigint, page_views bigint, searches bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT d.day, (sum(d.events) FILTER (WHERE d.name = '*'))::bigint, (sum(d.visitors) FILTER (WHERE d.name = '*'))::bigint,
         (sum(d.members) FILTER (WHERE d.name = '*'))::bigint,
         sum(d.events) FILTER (WHERE d.name = 'page_view')::bigint, sum(d.events) FILTER (WHERE d.name = 'board_search')::bigint
    FROM public.analytics_daily d
   WHERE d.day >= p_from AND d.day <= p_to
     AND (nullif(p_filter->>'source', '') IS NULL OR d.source_class = p_filter->>'source')
     AND (nullif(p_filter->>'country', '') IS NULL OR d.country = upper(p_filter->>'country'))
     AND (nullif(p_filter->>'device', '') IS NULL OR d.device = p_filter->>'device')
     AND (nullif(p_filter->>'signed_in', '') IS NULL OR ((p_filter->>'signed_in') = 'yes') = d.signed_in)
     AND (coalesce((p_filter->>'humans_only')::boolean, true) = false OR NOT d.is_bot)
   GROUP BY d.day ORDER BY d.day
$$;

-- ── data quality ────────────────────────────────────────────────────────────
-- Events per hour (a gap shows), the last row of every source we hold, the
-- share of events missing a visitor or a route or flagged as robots, and the
-- sources silent for longer than their normal gap (p_now - last > gap).
CREATE OR REPLACE FUNCTION public.analytics_quality(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hours jsonb;
  v_shares jsonb;
  v_sources jsonb := '[]'::jsonb;
  v_last timestamptz;
  r record;
BEGIN
  SELECT coalesce(jsonb_agg(t ORDER BY t.hour), '[]'::jsonb) INTO v_hours FROM (
    SELECT date_trunc('hour', at) AS hour, count(*) AS events, count(*) FILTER (WHERE is_bot) AS bots
      FROM public.analytics_events WHERE at >= greatest(p_from, p_to - interval '7 days') AND at < p_to GROUP BY 1) t;
  SELECT jsonb_build_object('events', count(*),
           'no_visitor', count(*) FILTER (WHERE visitor_id IS NULL AND user_id IS NULL),
           'no_route', count(*) FILTER (WHERE route IS NULL),
           'bots', count(*) FILTER (WHERE is_bot),
           'cookieless', count(*) FILTER (WHERE consent = 'cookieless'),
           'send_retries', count(*) FILTER (WHERE name = 'track_send_retry'))
    INTO v_shares FROM public.analytics_events WHERE at >= p_from AND at < p_to;
  FOR r IN SELECT * FROM (VALUES
      ('analytics_events', 'public.analytics_events', 'at', 3600),
      ('ab_test_events', 'public.ab_test_events', 'created_at', 6 * 3600),
      ('job_board_search_events', 'public.job_board_search_events', 'at', 3600),
      ('job_board_search_clicks', 'public.job_board_search_clicks', 'at', 6 * 3600),
      ('mcp_calls_daily', 'public.mcp_calls_daily', 'day', 2 * 86400),
      ('checkout_starts', 'public.checkout_starts', 'created_at', 14 * 86400),
      ('error_telemetry', 'public.error_telemetry', 'created_at', 0),
      ('scan_metrics', 'public.scan_metrics', 'created_at', 86400),
      ('user_applications', 'public.user_applications', 'created_at', 7 * 86400),
      ('job_alerts', 'public.job_alerts', 'created_at', 14 * 86400),
      ('auth.users', 'auth.users', 'created_at', 7 * 86400)) AS s(source, rel, col, gap)
  LOOP
    v_last := NULL;
    IF to_regclass(r.rel) IS NOT NULL THEN
      EXECUTE format('SELECT max(%I)::timestamptz FROM %s', r.col, r.rel) INTO v_last;
    END IF;
    v_sources := v_sources || jsonb_build_object('source', r.source, 'present', to_regclass(r.rel) IS NOT NULL,
      'last_at', v_last, 'normal_gap_s', r.gap,
      'silent', r.gap > 0 AND to_regclass(r.rel) IS NOT NULL AND (v_last IS NULL OR extract(epoch FROM now() - v_last) > r.gap));
  END LOOP;
  RETURN jsonb_build_object('hours', v_hours, 'shares', v_shares, 'sources', v_sources,
    'silent', (SELECT coalesce(jsonb_agg(x), '[]'::jsonb) FROM jsonb_array_elements(v_sources) x WHERE (x->>'silent')::boolean),
    'as_of', now());
END;
$$;

-- The rollup against the raw rows for one UTC day: the two must be equal.
CREATE OR REPLACE FUNCTION public.analytics_rollup_check(p_day date)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('day', p_day,
    'rollup', (SELECT coalesce(sum(events), 0) FROM public.analytics_daily WHERE day = p_day AND name <> '*'),
    'rollup_star', (SELECT coalesce(sum(events), 0) FROM public.analytics_daily WHERE day = p_day AND name = '*'),
    'raw', (SELECT count(*) FROM public.analytics_events
             WHERE at >= p_day::timestamp AT TIME ZONE 'UTC' AND at < (p_day + 1)::timestamp AT TIME ZONE 'UTC'))
$$;

-- ── everything already held, in the same dashboard ─────────────────────────
-- Owner 2026-12-27: "i want all the existing analytics we have in the dash".
-- Each source is read only if its table exists, so this file applies on any
-- schema and a missing source answers nothing. Visitor ids in ab_test_events,
-- checkout_starts and scan_metrics are the same browser id the new events
-- carry (src/lib/track-transport.ts getVisitorId).
CREATE OR REPLACE FUNCTION public.analytics_existing(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  out jsonb := '{}'::jsonb;
  v jsonb;
BEGIN
  IF to_regclass('public.ab_test_events') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT test_name, variant, event_type, count(*) AS events, count(DISTINCT visitor_id) AS visitors
        FROM public.ab_test_events WHERE created_at >= $1 AND created_at < $2
       GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 500) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('ab_events', v);
  END IF;
  IF to_regclass('public.checkout_starts') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT product_type, coalesce(origin_path, '') AS origin_path, count(*) AS starts,
             count(DISTINCT visitor_id) AS visitors, sum(coalesce(amount_cents, 0)) AS amount_cents
        FROM public.checkout_starts WHERE created_at >= $1 AND created_at < $2
       GROUP BY 1, 2 ORDER BY 3 DESC LIMIT 200) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('checkout_starts', v);
  END IF;
  IF to_regclass('public.error_telemetry') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT coalesce(function_name, '') AS function_name, error_type, error_code, max(http_status) AS http_status,
             count(*) AS n, max(created_at) AS last_at
        FROM public.error_telemetry WHERE created_at >= $1 AND created_at < $2
       GROUP BY 1, 2, 3 ORDER BY 5 DESC LIMIT 200) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('server_errors', v);
  END IF;
  IF to_regclass('public.scan_metrics') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT scan_type, status, count(*) AS scans, count(DISTINCT visitor_id) AS visitors,
             round(avg(duration_ms)) AS avg_ms, round(avg(response_score)) AS avg_score
        FROM public.scan_metrics WHERE created_at >= $1 AND created_at < $2 AND scan_type <> 'heartbeat'
       GROUP BY 1, 2 ORDER BY 3 DESC) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('scans', v);
  END IF;
  IF to_regclass('public.job_board_search_clicks') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT kind, count(*) AS clicks, count(DISTINCT search_id) AS searches, round(avg(position), 1) AS avg_position
        FROM public.job_board_search_clicks WHERE at >= $1 AND at < $2 GROUP BY 1 ORDER BY 2 DESC) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('board_clicks', v);
  END IF;
  IF to_regclass('public.job_board_search_misses') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT lower(btrim(q)) AS q, lower(btrim(location)) AS location, src, count(*) AS n
        FROM public.job_board_search_misses WHERE at >= $1 AND at < $2
       GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 200) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('board_misses', v);
  END IF;
  IF to_regclass('public.job_board_search_rollup') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.day), '[]'::jsonb) FROM (
      SELECT day, sum(searches) AS searches, sum(zero_results) AS zero_results, sum(clicked_searches) AS clicked_searches,
             sum(distinct_queries) AS distinct_queries
        FROM public.job_board_search_rollup
       WHERE day >= ($1 AT TIME ZONE 'UTC')::date AND day <= ($2 AT TIME ZONE 'UTC')::date GROUP BY 1) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('board_rollup', v);
  END IF;
  IF to_regclass('public.user_applications') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT status, count(*) AS rows, count(DISTINCT user_id) AS members,
             count(*) FILTER (WHERE created_at >= $1 AND created_at < $2) AS added_in_range
        FROM public.user_applications GROUP BY 1 ORDER BY 2 DESC) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('tracker', v);
  END IF;
  IF to_regclass('public.user_job_searches') IS NOT NULL THEN
    EXECUTE $q$SELECT jsonb_build_object('created', count(*) FILTER (WHERE created_at >= $1 AND created_at < $2),
                                         'total', count(*), 'members', count(DISTINCT user_id))
                 FROM public.user_job_searches$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('saved_searches', v);
  END IF;
  IF to_regclass('public.job_alerts') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT status, count(*) AS alerts, count(*) FILTER (WHERE created_at >= $1 AND created_at < $2) AS created_in_range
        FROM public.job_alerts GROUP BY 1 ORDER BY 2 DESC) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('email_alerts', v);
  END IF;
  IF to_regclass('auth.users') IS NOT NULL THEN
    EXECUTE $q$SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM auth.users),
        'in_range', (SELECT count(*) FROM auth.users WHERE created_at >= $1 AND created_at < $2),
        'daily', (SELECT coalesce(jsonb_agg(t ORDER BY t.day), '[]'::jsonb) FROM (
                    SELECT (created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS n FROM auth.users
                     WHERE created_at >= $1 AND created_at < $2 GROUP BY 1) t))$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('sign_ups', v);
  END IF;
  RETURN out;
END;
$$;

-- ── computed insights ───────────────────────────────────────────────────────
-- Demand against supply per search term (the board's own total for the term
-- is the live supply it found), search-to-apply by source and country,
-- time to first value, and the member lifecycle.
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
    EXECUTE $q$SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
      SELECT lower(btrim(q)) AS q, count(*) AS searches,
             percentile_disc(0.5) WITHIN GROUP (ORDER BY coalesce(total, results)) AS supply,
             count(*) FILTER (WHERE results = 0) AS zero,
             round(count(*)::numeric / greatest(percentile_disc(0.5) WITHIN GROUP (ORDER BY coalesce(total, results)), 1), 3) AS demand_per_job
        FROM public.job_board_search_events
       WHERE at >= $1 AND at < $2 AND btrim(q) <> '' AND offset_n = 0
       GROUP BY 1 HAVING count(*) >= 2 ORDER BY 5 DESC, 2 DESC LIMIT 100) t$q$ INTO v_demand USING p_from, p_to;
  END IF;

  WITH s AS (SELECT * FROM public.analytics_scope(p_from, p_to, p_filter)),
  per AS (
    SELECT public.analytics_actor(user_id, visitor_id) AS actor, max(source_class) AS source, max(country) AS country,
           bool_or(public.analytics_is_search(name, props, p_filter)) AS searched, bool_or(name = 'apply_click') AS applied,
           bool_or(name LIKE 'check_fit%') AS fitted, bool_or(name = 'job_saved') AS saved
      FROM s WHERE public.analytics_actor(user_id, visitor_id) IS NOT NULL GROUP BY 1)
  SELECT jsonb_build_object(
    'by_source', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
        SELECT coalesce(source, '(none)') AS key, count(*) AS actors, count(*) FILTER (WHERE searched) AS searched,
               count(*) FILTER (WHERE fitted) AS fitted, count(*) FILTER (WHERE saved) AS saved, count(*) FILTER (WHERE applied) AS applied
          FROM per GROUP BY 1 ORDER BY 2 DESC LIMIT 50) t),
    'by_country', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (
        SELECT coalesce(country, '(none)') AS key, count(*) AS actors, count(*) FILTER (WHERE searched) AS searched,
               count(*) FILTER (WHERE fitted) AS fitted, count(*) FILTER (WHERE saved) AS saved, count(*) FILTER (WHERE applied) AS applied
          FROM per GROUP BY 1 ORDER BY 2 DESC LIMIT 100) t))
    INTO v_conv;

  WITH s AS (SELECT * FROM public.analytics_scope(p_from, p_to, p_filter)),
  firsts AS (
    SELECT public.analytics_actor(user_id, visitor_id) AS actor, min(at) AS first_at,
           min(at) FILTER (WHERE name LIKE 'check_fit%' OR name IN ('job_saved', 'apply_click')) AS value_at
      FROM s WHERE public.analytics_actor(user_id, visitor_id) IS NOT NULL GROUP BY 1)
  SELECT jsonb_build_object(
    'actors', count(*), 'reached', count(value_at),
    'median_minutes', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM value_at - first_at)) / 60)::numeric, 1),
    'p90_minutes', round((percentile_cont(0.9) WITHIN GROUP (ORDER BY extract(epoch FROM value_at - first_at)) / 60)::numeric, 1))
    INTO v_ttv FROM firsts;

  -- Members by their own last event, whatever the range: new = first seen in
  -- the range, active = an event in the last 7 days, at_risk = quiet 14 to 30
  -- days, churned = quiet over 30 days, quiet = 7 to 14 days.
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

-- The last p_minutes of events, newest first (the Live view).
CREATE OR REPLACE FUNCTION public.analytics_live(p_minutes integer DEFAULT 30, p_limit integer DEFAULT 200)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH s AS (SELECT * FROM public.analytics_events
              WHERE at >= now() - make_interval(mins => least(greatest(coalesce(p_minutes, 30), 1), 240)))
  SELECT jsonb_build_object(
    'actors', (SELECT count(DISTINCT public.analytics_actor(user_id, visitor_id)) FROM s WHERE NOT is_bot),
    'events', (SELECT count(*) FROM s WHERE NOT is_bot),
    'bots', (SELECT count(*) FROM s WHERE is_bot),
    'pages', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (SELECT route, count(*) AS n FROM s
               WHERE name = 'page_view' AND NOT is_bot GROUP BY 1 ORDER BY 2 DESC LIMIT 20) t),
    'per_minute', (SELECT coalesce(jsonb_agg(t ORDER BY t.minute), '[]'::jsonb) FROM (SELECT date_trunc('minute', at) AS minute, count(*) AS n
               FROM s WHERE NOT is_bot GROUP BY 1) t),
    'recent', (SELECT coalesce(jsonb_agg(t), '[]'::jsonb) FROM (SELECT at, name, route, element, target_id, country, device,
               source_class, public.analytics_actor(user_id, visitor_id) AS actor, props
               FROM s WHERE NOT is_bot ORDER BY at DESC LIMIT least(greatest(coalesce(p_limit, 200), 1), 1000)) t))
$$;

-- Find a person or a job: an email (a member's account address), a member
-- id, a visitor id, or a job id (the events that named it).
CREATE OR REPLACE FUNCTION public.analytics_lookup(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  q text := btrim(coalesce(p_query, ''));
  v_users jsonb := '[]'::jsonb;
  v_visitors jsonb := '[]'::jsonb;
  v_job jsonb := '[]'::jsonb;
BEGIN
  IF q = '' OR length(q) > 200 THEN RETURN jsonb_build_object('users', v_users, 'visitors', v_visitors, 'job_events', v_job); END IF;
  IF position('@' in q) > 0 AND to_regclass('auth.users') IS NOT NULL THEN
    EXECUTE $s$SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', id, 'email', email, 'created_at', created_at)), '[]'::jsonb)
                 FROM (SELECT id, email, created_at FROM auth.users WHERE lower(email) = lower($1) LIMIT 5) u$s$ INTO v_users USING q;
  ELSIF q ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    SELECT coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) INTO v_visitors FROM public.analytics_visitors a
     WHERE a.visitor_id = q::uuid OR a.user_id = q::uuid;
    IF to_regclass('auth.users') IS NOT NULL THEN
      EXECUTE $s$SELECT coalesce(jsonb_agg(jsonb_build_object('user_id', id, 'email', email, 'created_at', created_at)), '[]'::jsonb)
                   FROM auth.users WHERE id = $1::uuid$s$ INTO v_users USING q;
    END IF;
  END IF;
  SELECT coalesce(jsonb_agg(t), '[]'::jsonb) INTO v_job FROM (
    SELECT e.at, e.name, e.route, public.analytics_actor(e.user_id, e.visitor_id) AS actor, e.search_id, e.position
      FROM public.analytics_events e WHERE e.target_id = q ORDER BY e.at DESC LIMIT 200) t;
  RETURN jsonb_build_object('users', v_users, 'visitors', v_visitors, 'job_events', v_job);
END;
$$;

-- Raw events, a page at a time, newest first: p_before is the last row's time.
CREATE OR REPLACE FUNCTION public.analytics_raw(p_from timestamptz, p_to timestamptz, p_filter jsonb DEFAULT '{}'::jsonb,
  p_name text DEFAULT NULL, p_before timestamptz DEFAULT NULL, p_limit integer DEFAULT 200)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(jsonb_agg(to_jsonb(t) - 'received_at' ORDER BY t.at DESC), '[]'::jsonb) FROM (
    SELECT * FROM public.analytics_scope(p_from, coalesce(least(p_before, p_to), p_to), p_filter) s
     WHERE (p_name IS NULL OR s.name = p_name)
     ORDER BY s.at DESC LIMIT least(greatest(coalesce(p_limit, 200), 1), 1000)) t
$$;

-- ── grants: the service role only ───────────────────────────────────────────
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

-- Named one by one as well as looped: the exposure guards read REVOKE statements, not the loop above.
REVOKE ALL ON FUNCTION public.analytics_ingest(jsonb, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_ingest(jsonb, text, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_scope(timestamp with time zone, timestamp with time zone, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_scope(timestamp with time zone, timestamp with time zone, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_actor(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_actor(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_tz(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_tz(jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_is_search(text, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_is_search(text, jsonb, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_overview(timestamp with time zone, timestamp with time zone, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_overview(timestamp with time zone, timestamp with time zone, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_top(text, timestamp with time zone, timestamp with time zone, jsonb, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_top(text, timestamp with time zone, timestamp with time zone, jsonb, text, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_funnel(text[], timestamp with time zone, timestamp with time zone, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_funnel(text[], timestamp with time zone, timestamp with time zone, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_retention(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_retention(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_actors(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_actors(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_paths(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_paths(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_searches(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_searches(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_frustration(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_frustration(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_health(timestamp with time zone, timestamp with time zone, jsonb, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_health(timestamp with time zone, timestamp with time zone, jsonb, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_agents(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_agents(timestamp with time zone, timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_rollup(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_rollup(date) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_rollup_recent() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_rollup_recent() TO service_role;
REVOKE ALL ON FUNCTION public.analytics_daily_series(date, date, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_daily_series(date, date, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_quality(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_quality(timestamp with time zone, timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_rollup_check(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_rollup_check(date) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_existing(timestamp with time zone, timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_existing(timestamp with time zone, timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_insights(timestamp with time zone, timestamp with time zone, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_insights(timestamp with time zone, timestamp with time zone, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_live(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_live(integer, integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_lookup(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_lookup(text) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_raw(timestamp with time zone, timestamp with time zone, jsonb, text, timestamp with time zone, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_raw(timestamp with time zone, timestamp with time zone, jsonb, text, timestamp with time zone, integer) TO service_role;

-- Named as well as looped: the timeline takes a user id, and the exposure guard reads REVOKE statements.
REVOKE ALL ON FUNCTION public.analytics_timeline(uuid, uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_timeline(uuid, uuid, integer) TO service_role;

-- ── the hourly rollup job ───────────────────────────────────────────────────
SELECT cron.schedule('analytics-rollup', '17 * * * *',
  $cron$SET statement_timeout = '300s'; SELECT public.analytics_rollup_recent();$cron$);

-- ── self-check ──────────────────────────────────────────────────────────────
DO $check$
DECLARE
  t text;
  f regprocedure;
BEGIN
  FOREACH t IN ARRAY ARRAY['analytics_events', 'analytics_visitors', 'analytics_daily', 'analytics_rate'] LOOP
    IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || t)::regclass) THEN
      RAISE EXCEPTION 'self-check: row level security is off on %', t;
    END IF;
    IF has_table_privilege('anon', 'public.' || t, 'SELECT') OR has_table_privilege('anon', 'public.' || t, 'INSERT')
       OR has_table_privilege('authenticated', 'public.' || t, 'SELECT') OR has_table_privilege('authenticated', 'public.' || t, 'INSERT')
       OR has_table_privilege('authenticated', 'public.' || t, 'UPDATE') OR has_table_privilege('authenticated', 'public.' || t, 'DELETE') THEN
      RAISE EXCEPTION 'self-check: a client role holds a privilege on %', t;
    END IF;
  END LOOP;
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'public' AND p.proname LIKE 'analytics\_%' LOOP
    IF has_function_privilege('anon', f::oid, 'EXECUTE') OR has_function_privilege('authenticated', f::oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'self-check: a client role can call %', f;
    END IF;
  END LOOP;
END
$check$;

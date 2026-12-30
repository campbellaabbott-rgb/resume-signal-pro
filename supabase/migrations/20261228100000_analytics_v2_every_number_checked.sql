-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-12-30, feat/1227-analytics-andata).
-- ANALYTICS V2: EVERY NUMBER CHECKED (owner 2026-12-27: "lets continue
-- upgrading this owner dashboard and make sure that all data is correct").
--
-- Applies on top of 20261227100000_every_touch_the_site_records_is_one_row_only_the_owner_reads.sql,
-- which it never edits. Every statement is CREATE OR REPLACE / IF NOT EXISTS,
-- so the file is safe to run again. No view, field or argument of v1 is
-- removed or renamed; where v1 answered a wrong number the same field now
-- answers the right one. docs/analytics-v2-data-audit.md lists each fix
-- (A-01 …) and the test that proves it; src/test/analytics-v2-data/oracle.ts
-- recomputes every reader here from the raw rows in plain JS.
--
-- WHAT CHANGES.
--   * Days are the owner's days. analytics_daily (and the new
--     analytics_daily_actors) are keyed by the calendar day in America/New_York,
--     the zone overview.daily already used; v1's rollup counted UTC days, so
--     the trend and the overview disagreed on every day (A-01). All days held
--     are rebuilt once, below.
--   * The trend is exact. Distinct visitors and members come from one row per
--     day, browser, member and segment (analytics_daily_actors), never from a
--     sum over segments (A-02); searches follow the same "a search the
--     visitor ran" rule as the overview (A-03); a day the rollup has not
--     caught up with (a late event, a sign-in that back-filled older rows,
--     today) is counted from the raw rows instead (A-04), so the trend never
--     lags or drifts. analytics_rollup_days holds, per day, a change counter
--     the writer bumps and the counter the rollup last saw: a day is "clean"
--     only when the two are equal.
--   * The writer: same inputs and answer; it also bumps those counters, keeps
--     an hourly tally of batches, kept, duplicate and limited events for the
--     freshness view, and an Accept now carries the tab's first-seen time and
--     event count to the stored browser (A-05).
--   * Readers given a stable order where ties made the answer depend on the
--     plan (A-06), the board search trend in the owner's zone (A-07), the
--     agents and existing-data day ranges no longer read the day after a range
--     that ends at midnight (A-08), conversion and the actors list attribute
--     to the first event in the range rather than the alphabetically largest
--     source (A-09).
--   * New readers: analytics_series (every metric per day, with the period
--     before), analytics_cohorts (retention by first-seen week),
--     analytics_zero_searches (searches that found nothing and what came
--     next), analytics_pages (entry and exit pages, bounce),
--     analytics_session_lengths, analytics_conversion (by source, country,
--     device, landing…), analytics_journeys (what members did before they
--     signed up or started a checkout), analytics_freshness.
--
-- WHO CAN READ AND WRITE. As v1: nobody but the service role; PUBLIC, anon
-- and authenticated are revoked on every analytics table and function.
--
-- UNDO: the v1 file's functions as they were (re-run it), DROP TABLE
-- analytics_daily_actors, analytics_rollup_days, analytics_ingest_hours;
-- ALTER TABLE analytics_daily DROP COLUMN searches; DROP the new functions.
SET lock_timeout = '5s';

-- ── tables ──────────────────────────────────────────────────────────────────
ALTER TABLE public.analytics_daily ADD COLUMN IF NOT EXISTS searches bigint NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.analytics_daily_actors (
  day          date NOT NULL,
  visitor_id   uuid,
  user_id      uuid,
  source_class text NOT NULL DEFAULT '',
  country      text NOT NULL DEFAULT '',
  device       text NOT NULL DEFAULT '',
  signed_in    boolean NOT NULL,
  is_bot       boolean NOT NULL,
  events       bigint NOT NULL,
  page_views   bigint NOT NULL DEFAULT 0,
  searches     bigint NOT NULL DEFAULT 0,
  all_searches bigint NOT NULL DEFAULT 0,
  clicks       bigint NOT NULL DEFAULT 0,
  applies      bigint NOT NULL DEFAULT 0,
  fits         bigint NOT NULL DEFAULT 0,
  saves        bigint NOT NULL DEFAULT 0,
  errors       bigint NOT NULL DEFAULT 0,
  sign_ups     bigint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS analytics_daily_actors_day ON public.analytics_daily_actors (day);
-- Round 4: by member and by signed-out browser, for an account's export and
-- erase (20261229100000 creates the same two, by the same names and the same
-- definitions, so whichever applies first wins and the other is a no-op).
CREATE INDEX IF NOT EXISTS analytics_daily_actors_user ON public.analytics_daily_actors (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS analytics_daily_actors_visitor ON public.analytics_daily_actors (visitor_id) WHERE user_id IS NULL AND visitor_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.analytics_rollup_days (
  day       date PRIMARY KEY,
  dirty_n   bigint NOT NULL DEFAULT 0,
  rolled_n  bigint,
  rolled_at timestamptz,
  dirty_at  timestamptz
);

CREATE TABLE IF NOT EXISTS public.analytics_ingest_hours (
  hour      timestamptz PRIMARY KEY,
  batches   bigint NOT NULL DEFAULT 0,
  events    bigint NOT NULL DEFAULT 0,
  recorded  bigint NOT NULL DEFAULT 0,
  duplicate bigint NOT NULL DEFAULT 0,
  limited   bigint NOT NULL DEFAULT 0,
  -- Round 2 (sent against stored): what the browsers said they sent in the
  -- batches that reached the writer (a batch from an older page declares
  -- nothing and counts as what arrived), how many batches declared it, the
  -- declared count minus what arrived (should be 0), and the events
  -- track-event's validation dropped before the writer.
  sent         bigint NOT NULL DEFAULT 0,
  sent_batches bigint NOT NULL DEFAULT 0,
  sent_gap     bigint NOT NULL DEFAULT 0,
  invalid      bigint NOT NULL DEFAULT 0
);
ALTER TABLE public.analytics_ingest_hours ADD COLUMN IF NOT EXISTS sent bigint NOT NULL DEFAULT 0;
ALTER TABLE public.analytics_ingest_hours ADD COLUMN IF NOT EXISTS sent_batches bigint NOT NULL DEFAULT 0;
ALTER TABLE public.analytics_ingest_hours ADD COLUMN IF NOT EXISTS sent_gap bigint NOT NULL DEFAULT 0;
ALTER TABLE public.analytics_ingest_hours ADD COLUMN IF NOT EXISTS invalid bigint NOT NULL DEFAULT 0;

-- Round 2: batches track-event refused before the writer (a body too large or
-- not JSON, the minute limit, a write that failed), per hour and reason, with
-- the events they declared (0 when the body could not be read).
CREATE TABLE IF NOT EXISTS public.analytics_ingest_refusals (
  hour    timestamptz NOT NULL,
  reason  text NOT NULL CHECK (reason IN ('too_large', 'not_json', 'bad_shape', 'bad_ctx', 'no_events', 'too_many', 'no_valid_event', 'minute_limit', 'write_failed')),
  batches bigint NOT NULL DEFAULT 0,
  events  bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (hour, reason)
);

CREATE INDEX IF NOT EXISTS analytics_events_received_brin ON public.analytics_events USING brin (received_at);

ALTER TABLE public.analytics_daily_actors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_rollup_days  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_ingest_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_ingest_refusals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.analytics_daily_actors, public.analytics_rollup_days, public.analytics_ingest_hours, public.analytics_ingest_refusals
  FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.analytics_daily_actors, public.analytics_rollup_days, public.analytics_ingest_hours, public.analytics_ingest_refusals TO service_role;

-- ── small shared helpers ────────────────────────────────────────────────────
-- The zone the rollup's days are counted in: the owner's.
CREATE OR REPLACE FUNCTION public.analytics_owner_tz()
RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT 'America/New_York'::text $$;

-- The scope's filter, applied to a rollup row's segment ('' is "none").
CREATE OR REPLACE FUNCTION public.analytics_seg_match(p_source text, p_country text, p_device text,
  p_signed_in boolean, p_is_bot boolean, p_filter jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT (nullif(p_filter->>'source', '') IS NULL OR p_source = p_filter->>'source')
     AND (nullif(p_filter->>'country', '') IS NULL OR p_country = upper(p_filter->>'country'))
     AND (nullif(p_filter->>'device', '') IS NULL OR p_device = p_filter->>'device')
     AND (nullif(p_filter->>'signed_in', '') IS NULL OR ((p_filter->>'signed_in') = 'yes') = p_signed_in)
     AND (coalesce((p_filter->>'humans_only')::boolean, true) = false OR NOT p_is_bot)
$$;

-- Events nobody chose to do (timers, the tab, the network, measurements): a
-- session made only of these and one page view is a bounce, and "what the
-- searcher did next" skips them.
CREATE OR REPLACE FUNCTION public.analytics_passive(p_name text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT p_name IN ('session_start', 'page_leave', 'web_vital', 'slow_fetch', 'fetch_failed', 'error', 'track_send_retry', 'track_send_refused', 'track_queue_dropped',
                    'tab_hidden', 'tab_visible', 'window_blur', 'window_focus', 'idle_start', 'idle_end', 'scroll_depth',
                    'resize', 'orientation', 'network_online', 'network_offline', 'impression', 'hover', 'text_select')
$$;

-- Mark the owner's days of these instants changed: the rollup of each is stale
-- until it is rebuilt (A-04).
CREATE OR REPLACE FUNCTION public.analytics_mark_days(p_at timestamptz[])
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.analytics_rollup_days AS d (day, dirty_n, dirty_at)
  SELECT DISTINCT (t AT TIME ZONE public.analytics_owner_tz())::date, 1, clock_timestamp()
    FROM unnest(p_at) AS t WHERE t IS NOT NULL
  ON CONFLICT (day) DO UPDATE SET dirty_n = d.dirty_n + 1, dirty_at = excluded.dirty_at
$$;

-- Round 2: the tally also keeps what the batch said it sent (p_meta.sent, the
-- browser's own count of the event ids in it) and what validation dropped
-- (p_meta.invalid). An older page declares nothing: its batch counts as sent
-- what arrived (events + invalid) and is not a declared batch.
DROP FUNCTION IF EXISTS public.analytics_tally(integer, integer, integer, integer);
CREATE OR REPLACE FUNCTION public.analytics_tally(p_events integer, p_recorded integer, p_duplicate integer, p_limited integer,
  p_meta jsonb DEFAULT NULL)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  -- Round 2 review: a declared count below what arrived (only a forged or
  -- broken page sends one) is raised to what arrived, so sent_gap is never
  -- negative and cannot hide a loss elsewhere in the hour.
  WITH m0 AS (
    SELECT CASE WHEN p_meta->>'invalid' ~ '^[0-9]{1,6}$' THEN (p_meta->>'invalid')::integer ELSE 0 END AS invalid,
           CASE WHEN p_meta->>'sent' ~ '^[0-9]{1,6}$' THEN (p_meta->>'sent')::integer END AS sent
  ), m AS (
    SELECT invalid, CASE WHEN sent IS NOT NULL THEN greatest(sent, greatest(p_events, 0) + invalid) END AS sent FROM m0
  )
  INSERT INTO public.analytics_ingest_hours AS h (hour, batches, events, recorded, duplicate, limited, sent, sent_batches, sent_gap, invalid)
  SELECT date_trunc('hour', now()), 1, greatest(p_events, 0), greatest(p_recorded, 0), greatest(p_duplicate, 0), greatest(p_limited, 0),
         coalesce(m.sent, greatest(p_events, 0) + m.invalid), (m.sent IS NOT NULL)::integer,
         coalesce(m.sent - (greatest(p_events, 0) + m.invalid), 0), m.invalid
    FROM m
  ON CONFLICT (hour) DO UPDATE SET batches = h.batches + 1, events = h.events + excluded.events,
    recorded = h.recorded + excluded.recorded, duplicate = h.duplicate + excluded.duplicate, limited = h.limited + excluded.limited,
    sent = h.sent + excluded.sent, sent_batches = h.sent_batches + excluded.sent_batches, sent_gap = h.sent_gap + excluded.sent_gap,
    invalid = h.invalid + excluded.invalid
$$;

-- Round 2: a batch refused before the writer, tallied by hour and reason.
CREATE OR REPLACE FUNCTION public.analytics_ingest_refused(p_reason text, p_batches integer, p_events integer)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.analytics_ingest_refusals AS r (hour, reason, batches, events)
  SELECT date_trunc('hour', now()), p_reason, greatest(coalesce(p_batches, 1), 0), greatest(coalesce(p_events, 0), 0)
   WHERE p_reason IN ('too_large', 'not_json', 'bad_shape', 'bad_ctx', 'no_events', 'too_many', 'no_valid_event', 'minute_limit', 'write_failed')
  ON CONFLICT (hour, reason) DO UPDATE SET batches = r.batches + excluded.batches, events = r.events + excluded.events
$$;

-- ── the writer ──────────────────────────────────────────────────────────────
-- v1's inputs, rules and answer, plus: the changed days are marked, the hour
-- is tallied, and an Accept carries the tab's first-seen and count (A-05).
-- Round 2: a fourth argument, p_meta {sent, invalid}, for the sent-against-
-- stored tally. The three-argument writer is dropped first so there is still
-- exactly one (the self-check below); a track-event that does not send p_meta
-- yet still resolves to this one.
DROP FUNCTION IF EXISTS public.analytics_ingest(jsonb, text, integer);
CREATE OR REPLACE FUNCTION public.analytics_ingest(p_events jsonb, p_bucket text, p_hour_cap integer DEFAULT 5000, p_meta jsonb DEFAULT NULL)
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
  v_days timestamptz[];
BEGIN
  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN
    RETURN jsonb_build_object('recorded', 0, 'duplicate', 0, 'limited', 0);
  END IF;
  v_n := jsonb_array_length(p_events);
  IF v_n = 0 OR v_n > 100 THEN
    PERFORM public.analytics_tally(v_n, 0, 0, v_n, p_meta);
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
    -- Round 2 review: the page sends a capped batch again (429), so its
    -- invalid events and any declared gap are counted on the attempt that is
    -- stored, not on every capped attempt: here it counts as sent what
    -- arrived, all of it limited (a net 0 in analytics_capture).
    PERFORM public.analytics_tally(v_n, 0, 0, v_n, CASE WHEN p_meta IS NULL THEN NULL ELSE jsonb_build_object('sent', v_n) END);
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
  SELECT (SELECT count(*) FROM ins), (SELECT array_agg(DISTINCT date_trunc('hour', at)) FROM ins) INTO v_rec, v_days;
  PERFORM public.analytics_mark_days(v_days);

  -- A yes in a browser that already held a stored id from an earlier visit:
  -- the tab's cookieless rows (props.from_visitor) join that stored id, and
  -- the stored browser takes the tab's first-seen time and count (A-05).
  WITH s AS (
    SELECT DISTINCT (x.props->>'from_visitor')::uuid AS from_visitor, x.visitor_id
      FROM jsonb_to_recordset(p_events) AS x(name text, visitor_id uuid, props jsonb)
     WHERE x.name = 'consent_granted' AND x.visitor_id IS NOT NULL
       AND x.props->>'from_visitor' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       AND (x.props->>'from_visitor')::uuid <> x.visitor_id
  ), mv AS (
    UPDATE public.analytics_events e SET visitor_id = s.visitor_id FROM s WHERE e.visitor_id = s.from_visitor
    RETURNING e.at, e.visitor_id
  ), fix AS (
    UPDATE public.analytics_visitors a SET first_seen = least(a.first_seen, m.first_at), last_seen = greatest(a.last_seen, m.last_at),
           events = a.events + m.n
      FROM (SELECT visitor_id, min(at) AS first_at, max(at) AS last_at, count(*) AS n FROM mv GROUP BY 1) m
     WHERE a.visitor_id = m.visitor_id
    RETURNING 1
  )
  SELECT array_agg(DISTINCT date_trunc('hour', at)) INTO v_days FROM mv;
  PERFORM public.analytics_mark_days(v_days);
  DELETE FROM public.analytics_visitors a
   USING (SELECT (x.props->>'from_visitor')::uuid AS from_visitor, x.visitor_id
            FROM jsonb_to_recordset(p_events) AS x(name text, visitor_id uuid, props jsonb)
           WHERE x.name = 'consent_granted' AND x.visitor_id IS NOT NULL
             AND x.props->>'from_visitor' ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') s
   WHERE a.visitor_id = s.from_visitor AND s.from_visitor <> s.visitor_id;

  -- Stitching (Round 4): within one visit (session_id) on one browser, the
  -- signed-out rows go to the visit's FIRST member (the member of its earliest
  -- signed-in row), and only those from before the visit's first sign_out or
  -- first row of a different member, and no later than this batch. A browser
  -- is often a shared computer: a person who searched signed out in an
  -- earlier visit is never handed to whoever signs in next, and nothing after
  -- a sign-out or another account in a visit is handed to anyone. A row that
  -- names a member is never touched (user_id IS NULL). Trade-off: register
  -- "Round 4".
  -- Round 5: an UNCLAIMED row (props.unclaimed: the page recorded it under a
  -- member, or an older page did not say, and sent it without that member's
  -- token, because they had signed out or someone else had signed in) is
  -- never moved, and it ends the stretch like a sign_out: it is another
  -- person's (or an ended session's) row in this visit. The flag can only
  -- keep a row from being stitched, never give one to anybody, so the page's
  -- word is enough.
  WITH g AS (
    SELECT x.visitor_id, x.session_id, x.user_id, max(coalesce(x.at, now())) AS last_at
      FROM jsonb_to_recordset(p_events) AS x(visitor_id uuid, user_id uuid, session_id uuid, at timestamptz)
     WHERE x.visitor_id IS NOT NULL AND x.user_id IS NOT NULL AND x.session_id IS NOT NULL
     GROUP BY 1, 2, 3
  ), f AS (
    SELECT g.*, fm.user_id AS first_user, fm.at AS first_at
      FROM g
      LEFT JOIN LATERAL (SELECT o.user_id, o.at FROM public.analytics_events o
                  WHERE o.session_id = g.session_id AND o.visitor_id = g.visitor_id AND o.user_id IS NOT NULL
                  ORDER BY o.at, o.event_id LIMIT 1) fm ON true
  ), c AS (
    SELECT f.*, (SELECT min(o.at) FROM public.analytics_events o
                  WHERE o.session_id = f.session_id AND o.visitor_id = f.visitor_id
                    AND (o.name = 'sign_out' OR o.user_id <> f.first_user
                         OR (o.user_id IS NULL AND o.props->>'unclaimed' = 'true'))) AS cut
      FROM f WHERE f.first_user = f.user_id
  ), s AS (
    -- Review: a sign_out at or before the first member's first row means an
    -- earlier person's session ended in this visit (their member rows may be
    -- stored signed out: a batch takes the token at send time). Nothing moves.
    SELECT c.* FROM c WHERE c.cut IS NULL OR c.cut > c.first_at
  ), st AS (
    UPDATE public.analytics_events e SET user_id = s.user_id FROM s
     WHERE e.session_id = s.session_id AND e.visitor_id = s.visitor_id AND e.user_id IS NULL
       AND e.at <= s.last_at AND (s.cut IS NULL OR e.at < s.cut)
       AND e.props->>'unclaimed' IS DISTINCT FROM 'true'
    RETURNING e.at
  )
  SELECT array_agg(DISTINCT date_trunc('hour', at)) INTO v_days FROM st;
  PERFORM public.analytics_mark_days(v_days);
  UPDATE public.analytics_visitors a
     SET user_id = s.user_id
    FROM (SELECT DISTINCT ON (x.visitor_id) x.visitor_id, x.user_id
            FROM jsonb_to_recordset(p_events) AS x(visitor_id uuid, user_id uuid)
           WHERE x.visitor_id IS NOT NULL AND x.user_id IS NOT NULL) s
   WHERE a.visitor_id = s.visitor_id AND a.user_id IS DISTINCT FROM s.user_id;

  PERFORM public.analytics_tally(v_n, v_rec, v_n - v_rec, 0, p_meta);
  RETURN jsonb_build_object('recorded', v_rec, 'duplicate', v_n - v_rec, 'limited', 0);
END;
$$;

-- ── the daily rollup, in the owner's days ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.analytics_rollup(p_day date)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_n integer;
  v_gen bigint;
  v_tz text := public.analytics_owner_tz();
  v_lo timestamptz := p_day::timestamp AT TIME ZONE public.analytics_owner_tz();
  v_hi timestamptz := (p_day + 1)::timestamp AT TIME ZONE public.analytics_owner_tz();
BEGIN
  -- The change counter is read BEFORE the rows: an event that lands after this
  -- read bumps it again, so the day stays marked stale (never the reverse).
  SELECT d.dirty_n INTO v_gen FROM public.analytics_rollup_days d WHERE d.day = p_day;

  DELETE FROM public.analytics_daily WHERE day = p_day;
  INSERT INTO public.analytics_daily (day, name, route, source_class, country, device, signed_in, is_bot, events, visitors, members, searches)
  SELECT p_day, name, coalesce(route, ''), coalesce(source_class, ''), coalesce(country, ''), coalesce(device, ''),
         user_id IS NOT NULL, is_bot, count(*), count(DISTINCT visitor_id), count(DISTINCT user_id),
         count(*) FILTER (WHERE public.analytics_is_search(name, props, '{}'::jsonb))
    FROM public.analytics_events
   WHERE at >= v_lo AND at < v_hi
   GROUP BY 2, 3, 4, 5, 6, 7, 8;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  INSERT INTO public.analytics_daily (day, name, route, source_class, country, device, signed_in, is_bot, events, visitors, members, searches)
  SELECT p_day, '*', '', coalesce(source_class, ''), coalesce(country, ''), coalesce(device, ''),
         user_id IS NOT NULL, is_bot, count(*), count(DISTINCT visitor_id), count(DISTINCT user_id),
         count(*) FILTER (WHERE public.analytics_is_search(name, props, '{}'::jsonb))
    FROM public.analytics_events
   WHERE at >= v_lo AND at < v_hi
   GROUP BY 4, 5, 6, 7, 8;

  DELETE FROM public.analytics_daily_actors WHERE day = p_day;
  INSERT INTO public.analytics_daily_actors (day, visitor_id, user_id, source_class, country, device, signed_in, is_bot,
    events, page_views, searches, all_searches, clicks, applies, fits, saves, errors, sign_ups)
  SELECT p_day, visitor_id, user_id, coalesce(source_class, ''), coalesce(country, ''), coalesce(device, ''),
         user_id IS NOT NULL, is_bot, count(*),
         count(*) FILTER (WHERE name = 'page_view'),
         count(*) FILTER (WHERE public.analytics_is_search(name, props, '{}'::jsonb)),
         count(*) FILTER (WHERE name = 'board_search'),
         count(*) FILTER (WHERE name = 'click'),
         count(*) FILTER (WHERE name = 'apply_click'),
         count(*) FILTER (WHERE name = 'check_fit_scored'),
         count(*) FILTER (WHERE name = 'job_saved'),
         count(*) FILTER (WHERE name IN ('error', 'fetch_failed')),
         count(*) FILTER (WHERE name = 'sign_up')
    FROM public.analytics_events
   WHERE at >= v_lo AND at < v_hi
   GROUP BY visitor_id, user_id, 4, 5, 6, 7, 8;

  INSERT INTO public.analytics_rollup_days AS d (day, dirty_n, rolled_n, rolled_at)
  VALUES (p_day, coalesce(v_gen, 0), coalesce(v_gen, 0), now())
  ON CONFLICT (day) DO UPDATE SET rolled_n = coalesce(v_gen, 0), rolled_at = now();
  RETURN v_n;
END;
$$;

-- Today and yesterday in the owner's zone, and up to 60 older days a late
-- event or a back-fill changed, oldest first.
CREATE OR REPLACE FUNCTION public.analytics_rollup_recent()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE public.analytics_owner_tz())::date;
  v integer := 0;
  d date;
BEGIN
  FOR d IN
    SELECT x FROM (
      SELECT v_today - 1 AS x
      UNION SELECT v_today
      UNION (SELECT r.day FROM public.analytics_rollup_days r
              WHERE r.rolled_n IS DISTINCT FROM r.dirty_n AND r.day < v_today - 1 ORDER BY r.day LIMIT 60)) q
    ORDER BY x
  LOOP
    v := v + public.analytics_rollup(d);
  END LOOP;
  RETURN v;
END;
$$;

-- The rollup against the raw rows for one owner's day: all must be equal.
CREATE OR REPLACE FUNCTION public.analytics_rollup_check(p_day date)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('day', p_day, 'tz', public.analytics_owner_tz(),
    'rollup', (SELECT coalesce(sum(events), 0) FROM public.analytics_daily WHERE day = p_day AND name <> '*'),
    'rollup_star', (SELECT coalesce(sum(events), 0) FROM public.analytics_daily WHERE day = p_day AND name = '*'),
    'rollup_actors', (SELECT coalesce(sum(events), 0) FROM public.analytics_daily_actors WHERE day = p_day),
    'raw', (SELECT count(*) FROM public.analytics_events
             WHERE at >= p_day::timestamp AT TIME ZONE public.analytics_owner_tz()
               AND at < (p_day + 1)::timestamp AT TIME ZONE public.analytics_owner_tz()),
    'clean', coalesce((SELECT r.rolled_n = r.dirty_n FROM public.analytics_rollup_days r WHERE r.day = p_day), false),
    'rolled_at', (SELECT r.rolled_at FROM public.analytics_rollup_days r WHERE r.day = p_day))
$$;

-- One row per day, browser and member, every count the trend needs, under the
-- filter: from the rollup on a clean day, from the raw rows on any other (or
-- for every day when the filter's zone is not the owner's).
CREATE OR REPLACE FUNCTION public.analytics_day_rows(p_from date, p_to date, p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS TABLE (day date, visitor_id uuid, user_id uuid, events bigint, page_views bigint, searches bigint, all_searches bigint,
  clicks bigint, applies bigint, fits bigint, saves bigint, errors bigint, sign_ups bigint)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  v_tz text := public.analytics_tz(p_filter);
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_to < p_from THEN RETURN; END IF;
  IF p_to - p_from > 810 THEN RAISE EXCEPTION 'a day range is at most 811 days'; END IF;
  IF v_tz IS DISTINCT FROM public.analytics_owner_tz() THEN
    RETURN QUERY
      SELECT (e.at AT TIME ZONE v_tz)::date, e.visitor_id, e.user_id, count(*)::bigint,
             count(*) FILTER (WHERE e.name = 'page_view')::bigint,
             count(*) FILTER (WHERE public.analytics_is_search(e.name, e.props, '{}'::jsonb))::bigint,
             count(*) FILTER (WHERE e.name = 'board_search')::bigint,
             count(*) FILTER (WHERE e.name = 'click')::bigint,
             count(*) FILTER (WHERE e.name = 'apply_click')::bigint,
             count(*) FILTER (WHERE e.name = 'check_fit_scored')::bigint,
             count(*) FILTER (WHERE e.name = 'job_saved')::bigint,
             count(*) FILTER (WHERE e.name IN ('error', 'fetch_failed'))::bigint,
             count(*) FILTER (WHERE e.name = 'sign_up')::bigint
        FROM public.analytics_scope(p_from::timestamp AT TIME ZONE v_tz, (p_to + 1)::timestamp AT TIME ZONE v_tz, p_filter) e
       GROUP BY 1, 2, 3;
    RETURN;
  END IF;
  RETURN QUERY
    WITH days AS (
      SELECT g::date AS d FROM generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') g
    ), st AS (
      SELECT days.d, coalesce(r.rolled_n = r.dirty_n, false) AS clean
        FROM days LEFT JOIN public.analytics_rollup_days r ON r.day = days.d
    )
    SELECT a.day, a.visitor_id, a.user_id, sum(a.events)::bigint, sum(a.page_views)::bigint, sum(a.searches)::bigint,
           sum(a.all_searches)::bigint, sum(a.clicks)::bigint, sum(a.applies)::bigint, sum(a.fits)::bigint,
           sum(a.saves)::bigint, sum(a.errors)::bigint, sum(a.sign_ups)::bigint
      FROM public.analytics_daily_actors a JOIN st ON st.d = a.day AND st.clean
     WHERE public.analytics_seg_match(a.source_class, a.country, a.device, a.signed_in, a.is_bot, p_filter)
     GROUP BY 1, 2, 3
    UNION ALL
    SELECT st.d, e.visitor_id, e.user_id, count(*)::bigint,
           count(*) FILTER (WHERE e.name = 'page_view')::bigint,
           count(*) FILTER (WHERE public.analytics_is_search(e.name, e.props, '{}'::jsonb))::bigint,
           count(*) FILTER (WHERE e.name = 'board_search')::bigint,
           count(*) FILTER (WHERE e.name = 'click')::bigint,
           count(*) FILTER (WHERE e.name = 'apply_click')::bigint,
           count(*) FILTER (WHERE e.name = 'check_fit_scored')::bigint,
           count(*) FILTER (WHERE e.name = 'job_saved')::bigint,
           count(*) FILTER (WHERE e.name IN ('error', 'fetch_failed'))::bigint,
           count(*) FILTER (WHERE e.name = 'sign_up')::bigint
      FROM st CROSS JOIN LATERAL public.analytics_scope(st.d::timestamp AT TIME ZONE v_tz, (st.d + 1)::timestamp AT TIME ZONE v_tz, p_filter) e
     WHERE NOT st.clean
     GROUP BY 1, 2, 3;
END;
$$;

-- The trend: v1's shape, now exact (A-01 … A-04).
CREATE OR REPLACE FUNCTION public.analytics_daily_series(p_from date, p_to date, p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS TABLE (day date, events bigint, visitors bigint, members bigint, page_views bigint, searches bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT r.day, sum(r.events)::bigint, count(DISTINCT r.visitor_id)::bigint, count(DISTINCT r.user_id)::bigint,
         sum(r.page_views)::bigint,
         sum(CASE WHEN coalesce((p_filter->>'all_searches')::boolean, false) THEN r.all_searches ELSE r.searches END)::bigint
    FROM public.analytics_day_rows(p_from, p_to, p_filter) r
   GROUP BY r.day ORDER BY r.day
$$;

-- ── series with the period before ───────────────────────────────────────────
-- Whole days in the filter's zone that the range touches, every day listed
-- (zeros included), the same number of days just before, and the totals of
-- each (distinct counts over the whole period, not a sum of days).
CREATE OR REPLACE FUNCTION public.analytics_series(p_from timestamptz, p_to timestamptz, p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
DECLARE
  v_tz text := public.analytics_tz(p_filter);
  v_all boolean := coalesce((p_filter->>'all_searches')::boolean, false);
  d_from date;
  d_to date;
  n integer;
  pf date;
  pt date;
  v jsonb;
  zero jsonb := '{"events":0,"visitors":0,"members":0,"actors":0,"page_views":0,"searches":0,"clicks":0,"applies":0,"fits":0,"saves":0,"errors":0,"sign_ups":0}'::jsonb;
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_to <= p_from THEN RAISE EXCEPTION 'from must be before to'; END IF;
  d_from := (p_from AT TIME ZONE v_tz)::date;
  d_to := ((p_to - interval '1 microsecond') AT TIME ZONE v_tz)::date;
  n := d_to - d_from + 1;
  IF n > 401 THEN RAISE EXCEPTION 'a series is at most 401 days'; END IF;
  pf := d_from - n;
  pt := d_from - 1;
  WITH r AS (
    SELECT x.*, CASE WHEN x.day >= d_from THEN 'cur' ELSE 'prev' END AS k FROM public.analytics_day_rows(pf, d_to, p_filter) x
  ), per AS (
    SELECT r.day, sum(r.events) AS events, count(DISTINCT r.visitor_id) AS visitors, count(DISTINCT r.user_id) AS members,
           count(DISTINCT public.analytics_actor(r.user_id, r.visitor_id)) AS actors, sum(r.page_views) AS page_views,
           sum(CASE WHEN v_all THEN r.all_searches ELSE r.searches END) AS searches, sum(r.clicks) AS clicks,
           sum(r.applies) AS applies, sum(r.fits) AS fits, sum(r.saves) AS saves, sum(r.errors) AS errors, sum(r.sign_ups) AS sign_ups
      FROM r GROUP BY r.day
  ), tot AS (
    SELECT r.k, sum(r.events) AS events, count(DISTINCT r.visitor_id) AS visitors, count(DISTINCT r.user_id) AS members,
           count(DISTINCT public.analytics_actor(r.user_id, r.visitor_id)) AS actors, sum(r.page_views) AS page_views,
           sum(CASE WHEN v_all THEN r.all_searches ELSE r.searches END) AS searches, sum(r.clicks) AS clicks,
           sum(r.applies) AS applies, sum(r.fits) AS fits, sum(r.saves) AS saves, sum(r.errors) AS errors, sum(r.sign_ups) AS sign_ups
      FROM r GROUP BY r.k
  ), cur AS (
    SELECT zero || coalesce((SELECT to_jsonb(t) - 'k' FROM tot t WHERE t.k = 'cur'), '{}'::jsonb) AS j
  ), prev AS (
    SELECT zero || coalesce((SELECT to_jsonb(t) - 'k' FROM tot t WHERE t.k = 'prev'), '{}'::jsonb) AS j
  )
  SELECT jsonb_build_object(
    'tz', v_tz, 'from_day', d_from, 'to_day', d_to, 'previous_from_day', pf, 'previous_to_day', pt,
    'days', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', g.d::date) || zero || coalesce(to_jsonb(p) - 'day', '{}'::jsonb) ORDER BY g.d), '[]'::jsonb)
               FROM generate_series(d_from::timestamp, d_to::timestamp, interval '1 day') g(d) LEFT JOIN per p ON p.day = g.d::date),
    'previous_days', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', g.d::date) || zero || coalesce(to_jsonb(p) - 'day', '{}'::jsonb) ORDER BY g.d), '[]'::jsonb)
               FROM generate_series(pf::timestamp, pt::timestamp, interval '1 day') g(d) LEFT JOIN per p ON p.day = g.d::date),
    'totals', (SELECT j FROM cur),
    'previous_totals', (SELECT j FROM prev),
    'change', (SELECT jsonb_object_agg(k.key, CASE WHEN (p.j->>k.key)::numeric = 0 THEN NULL
                        ELSE round(((c.j->>k.key)::numeric - (p.j->>k.key)::numeric) / (p.j->>k.key)::numeric, 4) END)
                 FROM cur c, prev p, jsonb_object_keys(zero) AS k(key)))
    INTO v;
  RETURN v;
END;
$$;

-- ── retention by first-seen week ────────────────────────────────────────────
-- A cohort is everyone whose first event ever (unfiltered, all time) falls in
-- the range and who did something in scope in the range; week k counts those
-- with an in-scope event in the k-th week after their first-seen week (weeks
-- start Monday in the filter's zone). complete: the week has ended.
CREATE OR REPLACE FUNCTION public.analytics_cohorts(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_weeks integer DEFAULT 8)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
DECLARE
  v_tz text := public.analytics_tz(p_filter);
  v_weeks integer := least(greatest(coalesce(p_weeks, 8), 1), 26);
  v jsonb;
BEGIN
  WITH ev AS (
    SELECT public.analytics_actor(s.user_id, s.visitor_id) AS actor, s.at
      FROM public.analytics_scope(p_from, p_to + make_interval(days => 7 * (v_weeks + 1)), p_filter) s
     WHERE public.analytics_actor(s.user_id, s.visitor_id) IS NOT NULL
  ), cand AS (
    SELECT DISTINCT actor FROM ev WHERE at < p_to
  ), firsts AS (
    SELECT c.actor,
           CASE WHEN left(c.actor, 2) = 'u:'
                THEN (SELECT min(e.at) FROM public.analytics_events e WHERE e.user_id = substr(c.actor, 3)::uuid)
                ELSE (SELECT min(e.at) FROM public.analytics_events e WHERE e.visitor_id = substr(c.actor, 3)::uuid AND e.user_id IS NULL)
           END AS first_at
      FROM cand c
  ), co AS (
    SELECT actor, date_trunc('week', first_at AT TIME ZONE v_tz)::date AS cohort FROM firsts
     WHERE first_at >= p_from AND first_at < p_to
  ), act AS (
    SELECT co.cohort, ((date_trunc('week', ev.at AT TIME ZONE v_tz)::date - co.cohort) / 7)::integer AS week,
           count(DISTINCT ev.actor) AS active
      FROM ev JOIN co USING (actor) GROUP BY 1, 2
  ), sizes AS (
    SELECT cohort, count(*) AS size FROM co GROUP BY 1
  )
  SELECT jsonb_build_object('tz', v_tz, 'weeks', v_weeks, 'cohorts', coalesce(jsonb_agg(jsonb_build_object(
           'cohort', s.cohort, 'size', s.size,
           'retention', (SELECT jsonb_agg(jsonb_build_object('week', w, 'active', coalesce(a.active, 0),
                                   'complete', ((s.cohort + 7 * (w + 1))::timestamp AT TIME ZONE v_tz) <= now()) ORDER BY w)
                           FROM generate_series(0, v_weeks) w LEFT JOIN act a ON a.cohort = s.cohort AND a.week = w))
           ORDER BY s.cohort), '[]'::jsonb))
    INTO v FROM sizes s;
  RETURN v;
END;
$$;

-- ── searches that found nothing, and what came next ─────────────────────────
-- A zero search: a search the visitor ran (analytics_is_search), on its first
-- page (offset 0 or none), whose results were 0. Next: the first event after
-- it in the same session, in (at, seq, event_id) order, that is not passive
-- and not a later page of the same search.
CREATE OR REPLACE FUNCTION public.analytics_zero_searches(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50)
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
  WITH srch AS (
    SELECT s.event_id, s.at, coalesce(s.seq, 0) AS seq, s.session_id, s.search_id,
           lower(btrim(coalesce(s.props->>'q', ''))) AS q, lower(btrim(coalesce(s.props->>'location', ''))) AS location,
           public.analytics_actor(s.user_id, s.visitor_id) AS actor, s.props->>'results' AS results,
           nullif(btrim(s.props->>'did_you_mean'), '') AS did_you_mean
      FROM public.analytics_scope(p_from, p_to, p_filter) s
     WHERE public.analytics_is_search(s.name, s.props, p_filter)
       AND coalesce(s.props->>'offset', '0') IN ('0', '')
  ), z AS (
    SELECT * FROM srch WHERE results = '0'
  ), nx AS (
    SELECT z.*, n.name AS next_name, n.next_q, n.next_results
      FROM z LEFT JOIN LATERAL (
        SELECT e.name, lower(btrim(coalesce(e.props->>'q', ''))) AS next_q, e.props->>'results' AS next_results
          FROM public.analytics_events e
         WHERE z.session_id IS NOT NULL AND e.session_id = z.session_id
           AND (e.at, coalesce(e.seq, 0), e.event_id) > (z.at, z.seq, z.event_id)
           AND NOT public.analytics_passive(e.name)
           AND NOT (e.name = 'board_search' AND e.search_id IS NOT DISTINCT FROM z.search_id AND z.search_id IS NOT NULL)
         ORDER BY e.at, coalesce(e.seq, 0), e.event_id
         LIMIT 1) n ON true
  ), cl AS (
    SELECT nx.*, CASE
             WHEN next_name IS NULL THEN 'ended'
             WHEN next_name = 'board_search' THEN 'searched_again'
             WHEN next_name IN ('result_click', 'job_detail_view', 'apply_click', 'job_saved') OR next_name LIKE 'check_fit%' THEN 'opened_a_job'
             WHEN next_name IN ('filter_set', 'filter_removed', 'search_suggestion', 'search_input') THEN 'changed_the_search'
             WHEN next_name = 'page_view' THEN 'went_to_another_page'
             ELSE 'other' END AS outcome
      FROM nx
  )
  SELECT jsonb_build_object(
    'searches', (SELECT count(*) FROM srch),
    'zero', (SELECT count(*) FROM z),
    'zero_share', (SELECT CASE WHEN count(*) = 0 THEN NULL ELSE round(count(*) FILTER (WHERE results = '0')::numeric / count(*), 4) END FROM srch),
    'actors', (SELECT count(DISTINCT actor) FROM z),
    'outcomes', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.outcome), '[]'::jsonb) FROM (
        SELECT outcome, count(*) AS n FROM cl GROUP BY 1) t),
    'next_events', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.name), '[]'::jsonb) FROM (
        SELECT coalesce(next_name, '(none)') AS name, count(*) AS n FROM cl GROUP BY 1) t),
    'terms', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.q, t.location), '[]'::jsonb) FROM (
        SELECT q, location, count(*) AS n, count(DISTINCT actor) AS actors,
               count(*) FILTER (WHERE outcome = 'searched_again') AS searched_again,
               count(*) FILTER (WHERE outcome = 'opened_a_job') AS opened_a_job,
               count(*) FILTER (WHERE outcome = 'ended') AS ended,
               (array_agg(did_you_mean ORDER BY at DESC, event_id DESC) FILTER (WHERE did_you_mean IS NOT NULL))[1] AS did_you_mean
          FROM cl GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT v_lim) t),
    'refinements', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.q, t.next_q), '[]'::jsonb) FROM (
        SELECT q, next_q, count(*) AS n, count(*) FILTER (WHERE next_results = '0') AS next_zero
          FROM cl WHERE outcome = 'searched_again' GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT v_lim) t))
    INTO v;
  RETURN v;
END;
$$;

-- ── entry and exit pages, bounce ────────────────────────────────────────────
-- Sessions with at least one page view in scope. Entry: the session's first
-- page view, exit: its last, in (at, seq, event_id) order. A bounce: one page
-- view and nothing else done but passive events.
CREATE OR REPLACE FUNCTION public.analytics_pages(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50)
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
  WITH s AS (
    SELECT * FROM public.analytics_scope(p_from, p_to, p_filter) WHERE session_id IS NOT NULL
  ), ses AS (
    SELECT session_id, count(*) FILTER (WHERE name = 'page_view') AS pv,
           count(*) FILTER (WHERE name <> 'page_view' AND NOT public.analytics_passive(name)) AS acts
      FROM s GROUP BY 1 HAVING count(*) FILTER (WHERE name = 'page_view') > 0
  ), pv AS (
    SELECT session_id, coalesce(route, '(none)') AS route,
           row_number() OVER (PARTITION BY session_id ORDER BY at, coalesce(seq, 0), event_id) AS rn,
           row_number() OVER (PARTITION BY session_id ORDER BY at DESC, coalesce(seq, 0) DESC, event_id DESC) AS rn_desc
      FROM s WHERE name = 'page_view'
  ), b AS (
    SELECT ses.*, (ses.pv = 1 AND ses.acts = 0) AS bounced FROM ses
  )
  SELECT jsonb_build_object(
    'sessions', (SELECT count(*) FROM b),
    'bounces', (SELECT count(*) FILTER (WHERE bounced) FROM b),
    'bounce_rate', (SELECT CASE WHEN count(*) = 0 THEN NULL ELSE round(count(*) FILTER (WHERE bounced)::numeric / count(*), 4) END FROM b),
    'entries', (SELECT coalesce(jsonb_agg(t ORDER BY t.sessions DESC, t.route), '[]'::jsonb) FROM (
        SELECT pv.route, count(*) AS sessions, count(*) FILTER (WHERE b.bounced) AS bounces,
               round(count(*) FILTER (WHERE b.bounced)::numeric / count(*), 4) AS bounce_rate
          FROM pv JOIN b USING (session_id) WHERE pv.rn = 1 GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT v_lim) t),
    'exits', (SELECT coalesce(jsonb_agg(t ORDER BY t.sessions DESC, t.route), '[]'::jsonb) FROM (
        SELECT x.route, x.sessions, v.views, round(x.sessions::numeric / v.views, 4) AS exit_rate
          FROM (SELECT route, count(*) AS sessions FROM pv WHERE rn_desc = 1 GROUP BY 1) x
          JOIN (SELECT route, count(*) AS views FROM pv GROUP BY 1) v USING (route)
         ORDER BY 2 DESC, 1 LIMIT v_lim) t),
    'pages', (SELECT coalesce(jsonb_agg(t ORDER BY t.views DESC, t.route), '[]'::jsonb) FROM (
        SELECT route, count(*) AS views, count(DISTINCT session_id) AS sessions,
               count(*) FILTER (WHERE rn = 1) AS entries, count(*) FILTER (WHERE rn_desc = 1) AS exits
          FROM pv GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT v_lim) t))
    INTO v;
  RETURN v;
END;
$$;

-- ── session length ──────────────────────────────────────────────────────────
-- Per session in scope: seconds from its first to its last event in the
-- range, its events and page views.
CREATE OR REPLACE FUNCTION public.analytics_session_lengths(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
  WITH per AS (
    SELECT session_id, extract(epoch FROM max(at) - min(at))::double precision AS dur, count(*) AS events,
           count(*) FILTER (WHERE name = 'page_view') AS pages
      FROM public.analytics_scope(p_from, p_to, p_filter) WHERE session_id IS NOT NULL GROUP BY 1
  ), bk AS (
    SELECT * FROM (VALUES (1, 'under 1s', 0, 1), (2, '1-10s', 1, 10), (3, '10-30s', 10, 30), (4, '30-60s', 30, 60),
                          (5, '1-3m', 60, 180), (6, '3-10m', 180, 600), (7, '10-30m', 600, 1800), (8, '30m+', 1800, NULL))
           AS b(i, bucket, lo_s, hi_s)
  )
  SELECT jsonb_build_object(
    'sessions', (SELECT count(*) FROM per),
    'median_s', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY dur) FROM per),
    'p90_s', (SELECT percentile_cont(0.9) WITHIN GROUP (ORDER BY dur) FROM per),
    'mean_s', (SELECT avg(dur) FROM per),
    'buckets', (SELECT jsonb_agg(jsonb_build_object('bucket', bk.bucket, 'lo_s', bk.lo_s, 'hi_s', bk.hi_s,
                  'sessions', (SELECT count(*) FROM per WHERE per.dur >= bk.lo_s AND (bk.hi_s IS NULL OR per.dur < bk.hi_s))) ORDER BY bk.i) FROM bk),
    'pages_per_session', (SELECT coalesce(jsonb_agg(t ORDER BY t.pages), '[]'::jsonb) FROM (
        SELECT least(pages, 10) AS pages, count(*) AS sessions FROM per GROUP BY 1) t),
    'events_per_session_median', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY events) FROM per))
$$;

-- ── conversion by first touch in the range ──────────────────────────────────
-- Each actor's key is the dimension's value on their first event in the range
-- ((at, seq, event_id) order); then who searched, opened a job, scored a fit,
-- saved, applied, signed up.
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
           bool_or(name IN ('result_click', 'job_detail_view')) AS opened, bool_or(name LIKE 'check_fit%') AS fitted,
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

-- ── journeys: what members did before they signed up or started a checkout ─
-- p_kind 'sign_up': each actor's first sign_up event in scope in the range.
-- p_kind 'checkout': each browser's first checkout_starts row in the range
-- (the browser's member when it has one). Before it: every event of that
-- actor strictly earlier, unfiltered and from any date.
CREATE OR REPLACE FUNCTION public.analytics_journeys(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_kind text DEFAULT 'sign_up', p_limit integer DEFAULT 50)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
DECLARE
  v_lim integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  v jsonb;
BEGIN
  IF p_kind NOT IN ('sign_up', 'checkout') THEN RAISE EXCEPTION 'p_kind is sign_up or checkout'; END IF;
  CREATE TEMP TABLE IF NOT EXISTS aj_conv (actor text PRIMARY KEY, user_id uuid, visitor_id uuid, at timestamptz) ON COMMIT DROP;
  TRUNCATE aj_conv;
  IF p_kind = 'sign_up' THEN
    INSERT INTO aj_conv
    SELECT DISTINCT ON (public.analytics_actor(s.user_id, s.visitor_id)) public.analytics_actor(s.user_id, s.visitor_id), s.user_id, s.visitor_id, s.at
      FROM public.analytics_scope(p_from, p_to, p_filter) s
     WHERE s.name = 'sign_up' AND public.analytics_actor(s.user_id, s.visitor_id) IS NOT NULL
     ORDER BY public.analytics_actor(s.user_id, s.visitor_id), s.at, coalesce(s.seq, 0), s.event_id;
  ELSIF to_regclass('public.checkout_starts') IS NOT NULL THEN
    EXECUTE $q$
      INSERT INTO aj_conv
      SELECT DISTINCT ON (public.analytics_actor(a.user_id, c.vid)) public.analytics_actor(a.user_id, c.vid), a.user_id, c.vid, c.created_at
        FROM (SELECT visitor_id::uuid AS vid, created_at FROM public.checkout_starts
               WHERE created_at >= $1 AND created_at < $2
                 AND visitor_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') c
        LEFT JOIN public.analytics_visitors a ON a.visitor_id = c.vid
       ORDER BY public.analytics_actor(a.user_id, c.vid), c.created_at$q$ USING p_from, p_to;
  END IF;

  WITH before AS (
    SELECT c.actor, e.*
      FROM aj_conv c
      JOIN public.analytics_events e
        ON (c.user_id IS NOT NULL AND e.user_id = c.user_id)
        OR (c.user_id IS NULL AND e.visitor_id = c.visitor_id AND e.user_id IS NULL)
     WHERE e.at < c.at
  ), per AS (
    SELECT c.actor, c.user_id, c.visitor_id, c.at,
           (SELECT min(b.at) FROM before b WHERE b.actor = c.actor) AS first_at,
           (SELECT count(*) FROM before b WHERE b.actor = c.actor) AS events_before,
           (SELECT count(DISTINCT b.session_id) FROM before b WHERE b.actor = c.actor) AS sessions_before,
           (SELECT count(*) FROM before b WHERE b.actor = c.actor AND public.analytics_is_search(b.name, b.props, '{}'::jsonb)) AS searches_before,
           (SELECT b.source_class FROM before b WHERE b.actor = c.actor ORDER BY b.at, coalesce(b.seq, 0), b.event_id LIMIT 1) AS first_source,
           (SELECT b.route FROM before b WHERE b.actor = c.actor ORDER BY b.at, coalesce(b.seq, 0), b.event_id LIMIT 1) AS first_route,
           (SELECT b.referrer FROM before b WHERE b.actor = c.actor ORDER BY b.at, coalesce(b.seq, 0), b.event_id LIMIT 1) AS first_referrer,
           (SELECT coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'route', x.route, 'at', x.at) ORDER BY x.at, x.seq0, x.event_id), '[]'::jsonb) FROM (
              SELECT b.name, b.route, b.at, coalesce(b.seq, 0) AS seq0, b.event_id FROM before b
               WHERE b.actor = c.actor AND NOT public.analytics_passive(b.name)
               ORDER BY b.at DESC, coalesce(b.seq, 0) DESC, b.event_id DESC LIMIT 12) x) AS last_steps
      FROM aj_conv c
  )
  SELECT jsonb_build_object(
    'kind', p_kind,
    'converters', (SELECT count(*) FROM per),
    'median_minutes', (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM at - first_at)) / 60)::numeric, 1) FROM per WHERE first_at IS NOT NULL),
    'median_sessions', (SELECT percentile_cont(0.5) WITHIN GROUP (ORDER BY sessions_before) FROM per),
    'by_source', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.key), '[]'::jsonb) FROM (
        SELECT coalesce(first_source, '(none)') AS key, count(*) AS n FROM per GROUP BY 1) t),
    'by_landing', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.key), '[]'::jsonb) FROM (
        SELECT coalesce(first_route, '(none)') AS key, count(*) AS n FROM per GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT v_lim) t),
    'common_steps', (SELECT coalesce(jsonb_agg(t ORDER BY t.actors DESC, t.name), '[]'::jsonb) FROM (
        SELECT name, count(DISTINCT actor) AS actors FROM before WHERE NOT public.analytics_passive(name)
         GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT v_lim) t),
    'journeys', (SELECT coalesce(jsonb_agg(t ORDER BY t.at DESC, t.actor), '[]'::jsonb) FROM (
        SELECT actor, user_id, visitor_id, at, first_at,
               CASE WHEN first_at IS NULL THEN NULL ELSE round((extract(epoch FROM at - first_at) / 60)::numeric, 1) END AS minutes_to,
               events_before, sessions_before, searches_before, first_source, first_route, first_referrer, last_steps
          FROM per ORDER BY at DESC, actor LIMIT v_lim) t))
    INTO v;
  DROP TABLE IF EXISTS aj_conv;
  RETURN v;
END;
$$;

-- ── freshness ───────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.analytics_freshness()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
DECLARE
  v_last_at timestamptz;
  v_last_rx timestamptz;
  v_hours jsonb;
  v_day jsonb;
  v_ref jsonb;
  v_roll jsonb;
BEGIN
  -- Read through the time indexes: the last two days first, all time only when they are empty.
  SELECT max(at), max(received_at) INTO v_last_at, v_last_rx FROM public.analytics_events WHERE received_at >= now() - interval '2 days';
  IF v_last_rx IS NULL THEN
    SELECT max(at), max(received_at) INTO v_last_at, v_last_rx FROM public.analytics_events;
  END IF;
  SELECT coalesce(jsonb_agg(t ORDER BY t.hour), '[]'::jsonb) INTO v_hours FROM (
    SELECT hour, batches, events, recorded, duplicate, limited FROM public.analytics_ingest_hours
     WHERE hour >= date_trunc('hour', now()) - interval '47 hours') t;
  SELECT jsonb_build_object('batches', coalesce(sum(batches), 0), 'events', coalesce(sum(events), 0), 'recorded', coalesce(sum(recorded), 0),
           'duplicate', coalesce(sum(duplicate), 0), 'limited', coalesce(sum(limited), 0),
           'sent', coalesce(sum(sent), 0), 'invalid', coalesce(sum(invalid), 0))
    INTO v_day FROM public.analytics_ingest_hours WHERE hour >= date_trunc('hour', now()) - interval '23 hours';
  -- Round 2 (closes round 1's open item): batches refused before the writer.
  SELECT jsonb_build_object('batches', coalesce(sum(batches), 0), 'events', coalesce(sum(events), 0))
    INTO v_ref FROM public.analytics_ingest_refusals WHERE hour >= date_trunc('hour', now()) - interval '23 hours';
  SELECT jsonb_build_object(
           'last_rolled_at', max(rolled_at),
           'lag_s', extract(epoch FROM now() - max(rolled_at)),
           'stale_days', count(*) FILTER (WHERE rolled_n IS DISTINCT FROM dirty_n),
           'oldest_stale_day', min(day) FILTER (WHERE rolled_n IS DISTINCT FROM dirty_n),
           'days', count(*))
    INTO v_roll FROM public.analytics_rollup_days;
  RETURN jsonb_build_object(
    'as_of', now(),
    'last_event_at', v_last_at,
    'last_received_at', v_last_rx,
    'receive_lag_s', extract(epoch FROM now() - v_last_rx),
    'rollup', v_roll,
    'ingest_24h', v_day,
    'refused_24h', v_ref,
    'ingest_hours', v_hours,
    'client_retries_24h', (SELECT count(*) FROM public.analytics_events WHERE name = 'track_send_retry' AND at >= now() - interval '24 hours'),
    'client_dropped_24h', (SELECT coalesce(sum(CASE WHEN props->>'dropped' ~ '^[0-9]{1,9}$' THEN (props->>'dropped')::bigint END), 0)
                             FROM public.analytics_events WHERE name = 'track_queue_dropped' AND at >= now() - interval '24 hours'),
    'status', CASE WHEN v_last_rx IS NULL THEN 'empty'
                   WHEN now() - v_last_rx > interval '6 hours' THEN 'silent'
                   WHEN (v_roll->>'last_rolled_at') IS NULL OR now() - (v_roll->>'last_rolled_at')::timestamptz > interval '2 hours' THEN 'rollup_behind'
                   ELSE 'ok' END);
END;
$$;

-- ── capture health (round 2): sent against stored ──────────────────────────
-- Over the writer's hours that start in [hour of p_from, p_to):
--   sent_total = what browsers sent that the writer saw (their own count; an
--                older page's batch counts as what arrived), less the events
--                the hour cap refused (the page sends those again), plus the
--                events in batches refused for good before the writer, plus
--                the events a browser's full queue pushed out unsent
--                (track_queue_dropped);
--   stored     = recorded + duplicate (a duplicate was kept the first time);
--   lost       = sent_total - stored = invalid + sent_gap + refused for good
--                + queue dropped; loss_pct = lost / sent_total.
-- Refusals the page retries (the minute limit, a failed write, the hour cap)
-- are listed but are not losses: the page sends those events again.
CREATE OR REPLACE FUNCTION public.analytics_capture(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
DECLARE
  v_h0 timestamptz := date_trunc('hour', p_from);
  v_t record;
  v_refused jsonb;
  v_final_b bigint; v_final_e bigint; v_retry_b bigint; v_retry_e bigint;
  v_dropped bigint; v_cref_e bigint; v_cref_b bigint; v_retries bigint;
  v_lag jsonb;
  v_last_rx timestamptz;
  v_sent bigint; v_stored bigint; v_lost bigint;
BEGIN
  SELECT count(*) AS hours, min(hour) AS first_hour, max(hour) AS last_hour,
         coalesce(sum(batches), 0) AS batches, coalesce(sum(sent_batches), 0) AS sent_batches, coalesce(sum(sent), 0) AS sent,
         coalesce(sum(events), 0) AS events, coalesce(sum(recorded), 0) AS recorded, coalesce(sum(duplicate), 0) AS duplicate,
         coalesce(sum(limited), 0) AS limited, coalesce(sum(invalid), 0) AS invalid, coalesce(sum(sent_gap), 0) AS sent_gap
    INTO v_t FROM public.analytics_ingest_hours WHERE hour >= v_h0 AND hour < p_to;
  SELECT coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'batches', b, 'events', e, 'final', fin) ORDER BY b DESC, reason), '[]'::jsonb),
         coalesce(sum(b) FILTER (WHERE fin), 0), coalesce(sum(e) FILTER (WHERE fin), 0),
         coalesce(sum(b) FILTER (WHERE NOT fin), 0), coalesce(sum(e) FILTER (WHERE NOT fin), 0)
    INTO v_refused, v_final_b, v_final_e, v_retry_b, v_retry_e
    FROM (SELECT reason, sum(batches) AS b, sum(events) AS e, reason NOT IN ('minute_limit', 'write_failed') AS fin
            FROM public.analytics_ingest_refusals WHERE hour >= v_h0 AND hour < p_to GROUP BY reason) x;
  SELECT coalesce(sum(CASE WHEN name = 'track_queue_dropped' AND props->>'dropped' ~ '^[0-9]{1,9}$' THEN (props->>'dropped')::bigint END), 0),
         coalesce(sum(CASE WHEN name = 'track_send_refused' AND props->>'events' ~ '^[0-9]{1,9}$' THEN (props->>'events')::bigint END), 0),
         coalesce(sum(CASE WHEN name = 'track_send_refused' AND props->>'batches' ~ '^[0-9]{1,9}$' THEN (props->>'batches')::bigint END), 0),
         count(*) FILTER (WHERE name = 'track_send_retry')
    INTO v_dropped, v_cref_e, v_cref_b, v_retries
    FROM public.analytics_events
   WHERE at >= p_from AND at < p_to AND name IN ('track_queue_dropped', 'track_send_refused', 'track_send_retry');
  SELECT jsonb_build_object(
           'events', count(*),
           'median_s', round((percentile_cont(0.5) WITHIN GROUP (ORDER BY d))::numeric, 1),
           'p90_s', round((percentile_cont(0.9) WITHIN GROUP (ORDER BY d))::numeric, 1),
           'p99_s', round((percentile_cont(0.99) WITHIN GROUP (ORDER BY d))::numeric, 1),
           'max_s', round(max(d)::numeric, 1),
           'late_1h', count(*) FILTER (WHERE d > 3600))
    INTO v_lag
    FROM (SELECT greatest(extract(epoch FROM received_at - at), 0) AS d FROM public.analytics_events WHERE at >= p_from AND at < p_to) l;
  SELECT max(received_at) INTO v_last_rx FROM public.analytics_events WHERE received_at >= now() - interval '2 days';
  IF v_last_rx IS NULL THEN SELECT max(received_at) INTO v_last_rx FROM public.analytics_events; END IF;

  v_sent := v_t.sent - v_t.limited + v_final_e + v_dropped;
  v_stored := v_t.recorded + v_t.duplicate;
  v_lost := v_sent - v_stored;
  RETURN jsonb_build_object(
    'from', p_from, 'to', p_to,
    'basis', 'the writer''s hourly tally (kept since analytics v2) for the hours starting in the range, and the browsers'' own reports (track_queue_dropped, track_send_refused) recorded in the range',
    'hours', v_t.hours, 'first_hour', v_t.first_hour, 'last_hour', v_t.last_hour,
    'arrived', jsonb_build_object('batches', v_t.batches, 'declared_batches', v_t.sent_batches, 'sent', v_t.sent, 'events', v_t.events,
                                  'recorded', v_t.recorded, 'duplicate', v_t.duplicate, 'limited', v_t.limited, 'invalid', v_t.invalid, 'sent_gap', v_t.sent_gap),
    'refused', v_refused,
    'refused_final', jsonb_build_object('batches', v_final_b, 'events', v_final_e),
    'refused_retried', jsonb_build_object('batches', v_retry_b, 'events', v_retry_e),
    'client', jsonb_build_object('queue_dropped', v_dropped, 'send_refused_events', v_cref_e, 'send_refused_batches', v_cref_b, 'retries', v_retries),
    'sent_total', v_sent, 'stored', v_stored, 'lost', v_lost,
    'loss_pct', CASE WHEN v_sent > 0 THEN round(greatest(v_lost, 0)::numeric * 100 / v_sent, 3) END,
    'lost_by', jsonb_build_object('invalid', v_t.invalid, 'sent_gap', v_t.sent_gap, 'refused', v_final_e, 'queue_dropped', v_dropped),
    'lag', v_lag,
    'last_received_at', v_last_rx,
    'receive_lag_s', extract(epoch FROM now() - v_last_rx));
END;
$$;

-- ── v1 readers, fixed in place (same arguments, same fields) ────────────────
-- A-06: page moves ordered by (at, seq, event_id), ties in the lists broken by name.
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
           lead(route) OVER (PARTITION BY session_id ORDER BY at, seq, event_id) AS next_route,
           row_number() OVER (PARTITION BY session_id ORDER BY at DESC, seq DESC NULLS FIRST, event_id DESC) AS rn_desc
      FROM public.analytics_scope(p_from, p_to, p_filter)
     WHERE name = 'page_view' AND session_id IS NOT NULL
  )
  SELECT jsonb_build_object(
    'moves', (SELECT coalesce(jsonb_agg(m ORDER BY m.n DESC, m."from" NULLS LAST, m."to" NULLS LAST), '[]'::jsonb) FROM (
                SELECT route AS "from", next_route AS "to", count(*) AS n FROM pv WHERE rn_desc > 1
                 GROUP BY 1, 2 ORDER BY 3 DESC, 1 NULLS LAST, 2 NULLS LAST LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) m),
    'exits', (SELECT coalesce(jsonb_agg(x ORDER BY x.n DESC, x.route NULLS LAST), '[]'::jsonb) FROM (
                SELECT route, count(*) AS n FROM pv WHERE rn_desc = 1
                 GROUP BY 1 ORDER BY 2 DESC, 1 NULLS LAST LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) x))
$$;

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
   GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1, 2, 3 LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)
$$;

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
    'errors', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.message NULLS LAST, t.route NULLS LAST), '[]'::jsonb) FROM (
        SELECT props->>'message' AS message, route, count(*) AS n,
               count(DISTINCT public.analytics_actor(user_id, visitor_id)) AS actors, max(at) AS last_at
          FROM s WHERE name = 'error' GROUP BY 1, 2 ORDER BY 3 DESC, 1 NULLS LAST, 2 NULLS LAST
         LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) t),
    'fetch_failures', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.fn NULLS LAST, t.status NULLS LAST, t.route NULLS LAST), '[]'::jsonb) FROM (
        SELECT props->>'fn' AS fn, props->>'status' AS status, route, count(*) AS n, max(at) AS last_at
          FROM s WHERE name IN ('fetch_failed', 'slow_fetch') GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1 NULLS LAST, 2 NULLS LAST, 3 NULLS LAST
         LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) t),
    'vitals', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.route NULLS LAST, t.metric NULLS LAST), '[]'::jsonb) FROM (
        SELECT route, props->>'metric' AS metric, count(*) AS n,
               percentile_cont(0.75) WITHIN GROUP (ORDER BY (props->>'value')::double precision) AS p75
          FROM s WHERE name = 'web_vital' AND props->>'value' ~ '^-?[0-9]{1,12}(\.[0-9]{1,6})?$'
         GROUP BY 1, 2 ORDER BY 3 DESC, 1 NULLS LAST, 2 NULLS LAST LIMIT least(greatest(coalesce(p_limit, 50), 1), 500)) t))
$$;

-- A-09: country and device from the actor's latest event, source from their
-- first, the browser from the latest; ties broken by actor.
CREATE OR REPLACE FUNCTION public.analytics_actors(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 100)
RETURNS TABLE (actor text, user_id uuid, visitor_id uuid, events bigint, first_at timestamptz, last_at timestamptz,
  searches bigint, country text, device text, source_class text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH s AS (
    SELECT public.analytics_actor(x.user_id, x.visitor_id) AS a, x.*
      FROM public.analytics_scope(p_from, p_to, p_filter) x
     WHERE public.analytics_actor(x.user_id, x.visitor_id) IS NOT NULL
  ), agg AS (
    SELECT a, max(user_id::text)::uuid AS user_id, count(*) AS events, min(at) AS first_at, max(at) AS last_at,
           count(*) FILTER (WHERE public.analytics_is_search(name, props, p_filter)) AS searches
      FROM s GROUP BY a
  ), latest AS (
    SELECT DISTINCT ON (a) a, visitor_id, country, device FROM s ORDER BY a, at DESC, coalesce(seq, 0) DESC, event_id DESC
  ), firstev AS (
    SELECT DISTINCT ON (a) a, source_class FROM s ORDER BY a, at, coalesce(seq, 0), event_id
  )
  SELECT g.a, g.user_id, l.visitor_id, g.events, g.first_at, g.last_at, g.searches, l.country, l.device, f.source_class
    FROM agg g JOIN latest l USING (a) JOIN firstev f USING (a)
   ORDER BY g.last_at DESC, g.a LIMIT least(greatest(coalesce(p_limit, 100), 1), 1000)
$$;

-- ── round 3: every search number is people's by default ────────────────────
-- job_board_search_events.caller is a closed set (web, api, mcp, digest,
-- maintenance) or NULL (unattributed: not a browser, see the column's
-- comment). The board's own checks (scan-heartbeat's hourly "desinger" probe,
-- the filter audit's self-calls, every verify/diagnostic probe sent with
-- x-rb-budget: probe, which resolveCaller files as maintenance) are not
-- people, and neither is a digest replaying a saved search or a call that
-- declared nothing. People are the site (web), the MCP connector and the API.
-- p_filter.search_callers = 'all' counts every caller (an investigation, not
-- the default). v2 before round 3 folded NULL into 'site' and counted every
-- caller in top_terms, zero_terms, places and trend (R3-01, R3-02).
CREATE OR REPLACE FUNCTION public.analytics_search_class(p_caller text)
RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p_caller WHEN 'web' THEN 'site' WHEN 'mcp' THEN 'mcp' WHEN 'api' THEN 'api'
                       WHEN 'maintenance' THEN 'own_checks' WHEN 'digest' THEN 'digest' ELSE 'unlabelled' END
$$;

CREATE OR REPLACE FUNCTION public.analytics_search_counted(p_caller text, p_filter jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(p_filter->>'search_callers', '') = 'all' OR coalesce(p_caller IN ('web', 'mcp', 'api'), false)
$$;

-- A-07: the board's trend in the filter's zone; A-06 ties broken.
-- R3: people only by default; a search is its first page (offset 0), Load
-- more is a request of the same search (R3-03); the per-caller split sums to
-- every call; zero-result terms carry the board's "did you mean" as the
-- site recorded it.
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

-- R3: demand is people's searches (analytics_search_counted), never our own checks.
-- A-09: conversion keyed by the actor's first event in the range, not the
-- alphabetically largest source or country they ever had; A-06 ties broken.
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
           bool_or(name LIKE 'check_fit%') AS fitted, bool_or(name = 'job_saved') AS saved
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
           min(at) FILTER (WHERE name LIKE 'check_fit%' OR name IN ('job_saved', 'apply_click')) AS value_at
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

-- A-08: daily tables are read for the UTC days the range touches, and a range
-- ending at midnight no longer reads the day after it.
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
  d_from date := (p_from AT TIME ZONE 'UTC')::date;
  d_to date := ((p_to - interval '1 microsecond') AT TIME ZONE 'UTC')::date;
BEGIN
  IF to_regclass('public.mcp_calls_daily') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.calls DESC, t.tool, t.host, t.surface, t.outcome), '[]'::jsonb) FROM (
                 SELECT tool, host, surface, outcome, sum(calls)::bigint AS calls FROM public.mcp_calls_daily
                  WHERE day >= $1 AND day <= $2
                  GROUP BY 1, 2, 3, 4) t$q$ INTO v_mcp USING d_from, d_to;
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.day), '[]'::jsonb) FROM (
                 SELECT day, sum(calls)::bigint AS calls FROM public.mcp_calls_daily
                  WHERE day >= $1 AND day <= $2 GROUP BY 1) t$q$
      INTO v_days USING d_from, d_to;
  END IF;
  IF to_regclass('public.api_usage') IS NOT NULL AND to_regclass('public.api_keys') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.calls DESC, t.key_prefix, t.endpoint), '[]'::jsonb) FROM (
                 SELECT k.key_prefix, k.name, k.tier, u.endpoint, sum(u.calls)::bigint AS calls
                   FROM public.api_usage u JOIN public.api_keys k ON k.id = u.key_id
                  WHERE u.day >= $1 AND u.day <= $2
                  GROUP BY 1, 2, 3, 4 ORDER BY 5 DESC, 1, 4 LIMIT 500) t$q$ INTO v_api USING d_from, d_to;
  END IF;
  RETURN jsonb_build_object('mcp', v_mcp, 'mcp_daily', v_days, 'api', v_api);
END;
$$;

-- ── sessions: one row per visit ─────────────────────────────────────────────
-- Sessions with an event in scope; their first and last event in the range
-- ((at, seq, event_id) order), seconds between, events, page views, entry
-- and exit page (first and last page view), bounce (one page view, nothing
-- else done but passive events), and source, device and country from the
-- first event. Newest first; with analytics_session_lengths' distribution.
CREATE OR REPLACE FUNCTION public.analytics_sessions(p_from timestamptz, p_to timestamptz,
  p_filter jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
DECLARE
  v_lim integer := least(greatest(coalesce(p_limit, 100), 1), 1000);
  v jsonb;
BEGIN
  WITH s AS (
    SELECT * FROM public.analytics_scope(p_from, p_to, p_filter) WHERE session_id IS NOT NULL
  ), firstev AS (
    SELECT DISTINCT ON (session_id) session_id, public.analytics_actor(user_id, visitor_id) AS actor, visitor_id,
           source_class, device, country, at AS started_at
      FROM s ORDER BY session_id, at, coalesce(seq, 0), event_id
  ), agg AS (
    SELECT session_id, max(at) AS ended_at, count(*) AS events, count(*) FILTER (WHERE name = 'page_view') AS pages,
           count(*) FILTER (WHERE name <> 'page_view' AND NOT public.analytics_passive(name)) AS acts,
           max(user_id::text)::uuid AS user_id
      FROM s GROUP BY 1
  ), ent AS (
    SELECT DISTINCT ON (session_id) session_id, coalesce(route, '(none)') AS entry
      FROM s WHERE name = 'page_view' ORDER BY session_id, at, coalesce(seq, 0), event_id
  ), ex AS (
    SELECT DISTINCT ON (session_id) session_id, coalesce(route, '(none)') AS exit
      FROM s WHERE name = 'page_view' ORDER BY session_id, at DESC, coalesce(seq, 0) DESC, event_id DESC
  ), per AS (
    SELECT f.session_id, f.actor, f.visitor_id, a.user_id, f.started_at, a.ended_at,
           extract(epoch FROM a.ended_at - f.started_at)::double precision AS duration_s, a.events, a.pages,
           ent.entry, ex.exit, (a.pages = 1 AND a.acts = 0) AS bounced, f.source_class, f.device, f.country
      FROM firstev f JOIN agg a USING (session_id) LEFT JOIN ent USING (session_id) LEFT JOIN ex USING (session_id)
  )
  SELECT jsonb_build_object(
    'sessions', (SELECT count(*) FROM per),
    'with_page_view', (SELECT count(*) FROM per WHERE pages > 0),
    'bounces', (SELECT count(*) FILTER (WHERE bounced) FROM per),
    'bounce_rate', (SELECT CASE WHEN count(*) FILTER (WHERE pages > 0) = 0 THEN NULL
                     ELSE round(count(*) FILTER (WHERE bounced)::numeric / count(*) FILTER (WHERE pages > 0), 4) END FROM per),
    'by_source', (SELECT coalesce(jsonb_agg(t ORDER BY t.sessions DESC, t.key), '[]'::jsonb) FROM (
        SELECT coalesce(source_class, '(none)') AS key, count(*) AS sessions, count(*) FILTER (WHERE bounced) AS bounces,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_s) AS median_s FROM per GROUP BY 1) t),
    'by_device', (SELECT coalesce(jsonb_agg(t ORDER BY t.sessions DESC, t.key), '[]'::jsonb) FROM (
        SELECT coalesce(device, '(none)') AS key, count(*) AS sessions, count(*) FILTER (WHERE bounced) AS bounces,
               percentile_cont(0.5) WITHIN GROUP (ORDER BY duration_s) AS median_s FROM per GROUP BY 1) t),
    'distribution', public.analytics_session_lengths(p_from, p_to, p_filter),
    'list', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.started_at DESC, t.session_id), '[]'::jsonb) FROM (
        SELECT * FROM per ORDER BY started_at DESC, session_id LIMIT v_lim) t))
    INTO v;
  RETURN v;
END;
$$;

-- ── raw events, a keyset page at a time ─────────────────────────────────────
-- v1's analytics_raw pages by a strict time cursor, so rows sharing the last
-- row's time are skipped (A-11). This pages by (at, event_id), newest first:
-- pass the last row's at and event_id; both NULL is the first page.
CREATE OR REPLACE FUNCTION public.analytics_raw_page(p_from timestamptz, p_to timestamptz, p_filter jsonb DEFAULT '{}'::jsonb,
  p_name text DEFAULT NULL, p_before_at timestamptz DEFAULT NULL, p_before_id uuid DEFAULT NULL, p_limit integer DEFAULT 200)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '25s'
AS $$
  WITH page AS (
    SELECT * FROM public.analytics_scope(p_from, CASE WHEN p_before_at IS NULL THEN p_to ELSE least(p_to, p_before_at + interval '1 microsecond') END, p_filter) s
     WHERE (p_name IS NULL OR s.name = p_name)
       AND (p_before_at IS NULL OR (s.at, s.event_id) < (p_before_at, coalesce(p_before_id, 'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
     ORDER BY s.at DESC, s.event_id DESC LIMIT least(greatest(coalesce(p_limit, 200), 1), 1000)
  )
  SELECT jsonb_build_object(
    'events', coalesce((SELECT jsonb_agg(to_jsonb(t) - 'received_at' ORDER BY t.at DESC, t.event_id DESC) FROM page t), '[]'::jsonb),
    'next', (SELECT jsonb_build_object('before_at', t.at, 'before_id', t.event_id) FROM page t ORDER BY t.at, t.event_id LIMIT 1))
$$;

-- ── everything already held: sign-ups by the owner's day (A-12) ─────────────
-- v1's answer, field for field, with the sign-up trend counted in the
-- owner's days like every other trend, and the board rollup's day range no
-- longer reading the UTC day after a range that ends at midnight (A-08).
-- mcp_calls_daily, api_usage and job_board_search_rollup are stored as UTC
-- days by their writers and cannot be re-cut here: they stay UTC days.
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
  d_from date := (p_from AT TIME ZONE 'UTC')::date;
  d_to date := ((p_to - interval '1 microsecond') AT TIME ZONE 'UTC')::date;
BEGIN
  IF to_regclass('public.ab_test_events') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.events DESC, t.test_name, t.variant, t.event_type), '[]'::jsonb) FROM (
      SELECT test_name, variant, event_type, count(*) AS events, count(DISTINCT visitor_id) AS visitors
        FROM public.ab_test_events WHERE created_at >= $1 AND created_at < $2
       GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1, 2, 3 LIMIT 500) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('ab_events', v);
  END IF;
  IF to_regclass('public.checkout_starts') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.starts DESC, t.product_type, t.origin_path), '[]'::jsonb) FROM (
      SELECT product_type, coalesce(origin_path, '') AS origin_path, count(*) AS starts,
             count(DISTINCT visitor_id) AS visitors, sum(coalesce(amount_cents, 0)) AS amount_cents
        FROM public.checkout_starts WHERE created_at >= $1 AND created_at < $2
       GROUP BY 1, 2 ORDER BY 3 DESC, 1, 2 LIMIT 200) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('checkout_starts', v);
  END IF;
  IF to_regclass('public.error_telemetry') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.function_name, t.error_type, t.error_code), '[]'::jsonb) FROM (
      SELECT coalesce(function_name, '') AS function_name, error_type, error_code, max(http_status) AS http_status,
             count(*) AS n, max(created_at) AS last_at
        FROM public.error_telemetry WHERE created_at >= $1 AND created_at < $2
       GROUP BY 1, 2, 3 ORDER BY 5 DESC, 1, 2, 3 LIMIT 200) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('server_errors', v);
  END IF;
  IF to_regclass('public.scan_metrics') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.scans DESC, t.scan_type, t.status), '[]'::jsonb) FROM (
      SELECT scan_type, status, count(*) AS scans, count(DISTINCT visitor_id) AS visitors,
             round(avg(duration_ms)) AS avg_ms, round(avg(response_score)) AS avg_score
        FROM public.scan_metrics WHERE created_at >= $1 AND created_at < $2 AND scan_type <> 'heartbeat'
       GROUP BY 1, 2) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('scans', v);
  END IF;
  IF to_regclass('public.job_board_search_clicks') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.clicks DESC, t.kind), '[]'::jsonb) FROM (
      SELECT kind, count(*) AS clicks, count(DISTINCT search_id) AS searches, round(avg(position), 1) AS avg_position
        FROM public.job_board_search_clicks WHERE at >= $1 AND at < $2 GROUP BY 1) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('board_clicks', v);
  END IF;
  -- R3: a miss row has no caller (its insert, in job-board, carries none).
  -- Each is matched to the nearest first-page search event with the same
  -- words up to 60 s either side (the board writes both from one request):
  -- people when that event's caller is (analytics_search_counted with no
  -- filter), own_checks when it is maintenance, other for a digest or an
  -- unlabelled call, unmatched when no event is near. Rows only our own
  -- checks or other callers made are left out of the list and counted in
  -- board_misses_own_checks / board_misses_other; unmatched rows stay, and
  -- the dashboard says they may include our own checks.
  IF to_regclass('public.job_board_search_misses') IS NOT NULL THEN
    IF to_regclass('public.job_board_search_events') IS NOT NULL THEN
      EXECUTE $q$WITH m AS (
          SELECT m.id, lower(btrim(m.q)) AS q, lower(btrim(m.location)) AS location, m.src, ev.caller, ev.id IS NOT NULL AS matched
            FROM public.job_board_search_misses m
            LEFT JOIN LATERAL (
              SELECT e.id, e.caller FROM public.job_board_search_events e
               WHERE e.at >= m.at - interval '60 seconds' AND e.at <= m.at + interval '60 seconds'
                 AND coalesce(e.offset_n, 0) = 0
                 AND lower(btrim(left(e.q, 120))) = lower(btrim(m.q))
               ORDER BY abs(extract(epoch FROM e.at - m.at)), e.id LIMIT 1) ev ON true
           WHERE m.at >= $1 AND m.at < $2
        ), c AS (
          SELECT *, CASE WHEN NOT matched THEN 'unmatched' WHEN public.analytics_search_counted(caller, '{}'::jsonb) THEN 'people'
                         WHEN caller = 'maintenance' THEN 'own_checks' ELSE 'other' END AS who FROM m)
        SELECT jsonb_build_object(
          'rows', (SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.q, t.location, t.src), '[]'::jsonb) FROM (
             SELECT q, location, src, count(*) AS n, count(*) FILTER (WHERE who = 'people') AS people,
                    count(*) FILTER (WHERE who = 'unmatched') AS unmatched
               FROM c WHERE who IN ('people', 'unmatched') GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1, 2, 3 LIMIT 200) t),
          'own_checks', (SELECT count(*) FROM c WHERE who = 'own_checks'),
          'other', (SELECT count(*) FROM c WHERE who = 'other'),
          'people', (SELECT count(*) FROM c WHERE who = 'people'),
          'unmatched', (SELECT count(*) FROM c WHERE who = 'unmatched'))$q$ INTO v USING p_from, p_to;
      out := out || jsonb_build_object('board_misses', v->'rows', 'board_misses_split',
                                       jsonb_build_object('people', v->'people', 'unmatched', v->'unmatched', 'own_checks', v->'own_checks', 'other', v->'other'));
    ELSE
      EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.n DESC, t.q, t.location, t.src), '[]'::jsonb) FROM (
        SELECT lower(btrim(q)) AS q, lower(btrim(location)) AS location, src, count(*) AS n, 0 AS people, count(*) AS unmatched
          FROM public.job_board_search_misses WHERE at >= $1 AND at < $2
         GROUP BY 1, 2, 3 ORDER BY 4 DESC, 1, 2, 3 LIMIT 200) t$q$ INTO v USING p_from, p_to;
      out := out || jsonb_build_object('board_misses', v);
    END IF;
  END IF;
  IF to_regclass('public.job_board_search_rollup') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.day), '[]'::jsonb) FROM (
      SELECT day, sum(searches) AS searches, sum(zero_results) AS zero_results, sum(clicked_searches) AS clicked_searches,
             sum(distinct_queries) AS distinct_queries
        FROM public.job_board_search_rollup
       WHERE day >= $1 AND day <= $2 AND caller IN ('web', 'mcp', 'api') GROUP BY 1) t$q$ INTO v USING d_from, d_to;
    out := out || jsonb_build_object('board_rollup', v, 'board_rollup_callers', 'people: web, mcp, api');
  END IF;
  IF to_regclass('public.user_applications') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.rows DESC, t.status), '[]'::jsonb) FROM (
      SELECT status, count(*) AS rows, count(DISTINCT user_id) AS members,
             count(*) FILTER (WHERE created_at >= $1 AND created_at < $2) AS added_in_range
        FROM public.user_applications GROUP BY 1) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('tracker', v);
  END IF;
  IF to_regclass('public.user_job_searches') IS NOT NULL THEN
    EXECUTE $q$SELECT jsonb_build_object('created', count(*) FILTER (WHERE created_at >= $1 AND created_at < $2),
                                         'total', count(*), 'members', count(DISTINCT user_id))
                 FROM public.user_job_searches$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('saved_searches', v);
  END IF;
  IF to_regclass('public.job_alerts') IS NOT NULL THEN
    EXECUTE $q$SELECT coalesce(jsonb_agg(t ORDER BY t.alerts DESC, t.status), '[]'::jsonb) FROM (
      SELECT status, count(*) AS alerts, count(*) FILTER (WHERE created_at >= $1 AND created_at < $2) AS created_in_range
        FROM public.job_alerts GROUP BY 1) t$q$ INTO v USING p_from, p_to;
    out := out || jsonb_build_object('email_alerts', v);
  END IF;
  IF to_regclass('auth.users') IS NOT NULL THEN
    EXECUTE $q$SELECT jsonb_build_object(
        'total', (SELECT count(*) FROM auth.users),
        'in_range', (SELECT count(*) FROM auth.users WHERE created_at >= $1 AND created_at < $2),
        'tz', $3,
        'daily', (SELECT coalesce(jsonb_agg(t ORDER BY t.day), '[]'::jsonb) FROM (
                    SELECT (created_at AT TIME ZONE $3)::date AS day, count(*) AS n FROM auth.users
                     WHERE created_at >= $1 AND created_at < $2 GROUP BY 1) t))$q$ INTO v USING p_from, p_to, public.analytics_owner_tz();
    out := out || jsonb_build_object('sign_ups', v);
  END IF;
  RETURN out;
END;
$$;

-- ── one-time repair and rebuild ─────────────────────────────────────────────
-- A browser that took a tab's rows on Accept under v1 kept its own, later,
-- first-seen time (A-05): every browser's first and last seen and count are
-- recomputed from its rows. Then every day held is rebuilt in the owner's zone,
-- and rollup rows for days with no event (v1's UTC days) go.
DO $repair$
DECLARE
  d date;
BEGIN
  UPDATE public.analytics_visitors a
     SET first_seen = x.first_at, last_seen = x.last_at, events = x.n
    FROM (SELECT visitor_id, min(at) AS first_at, max(at) AS last_at, count(*) AS n
            FROM public.analytics_events WHERE visitor_id IS NOT NULL GROUP BY 1) x
   WHERE a.visitor_id = x.visitor_id
     AND (a.first_seen IS DISTINCT FROM x.first_at OR a.last_seen IS DISTINCT FROM x.last_at OR a.events IS DISTINCT FROM x.n);
  FOR d IN SELECT DISTINCT (at AT TIME ZONE public.analytics_owner_tz())::date FROM public.analytics_events ORDER BY 1 LOOP
    PERFORM public.analytics_rollup(d);
  END LOOP;
  DELETE FROM public.analytics_daily x
   WHERE NOT EXISTS (SELECT 1 FROM public.analytics_events e
                      WHERE e.at >= x.day::timestamp AT TIME ZONE public.analytics_owner_tz()
                        AND e.at < (x.day + 1)::timestamp AT TIME ZONE public.analytics_owner_tz());
END
$repair$;

-- ── grants: the service role only ───────────────────────────────────────────
-- Written out one by one, so a reader of this file (and the stranger-callable
-- test, which replays only plain statements) sees each closed; the loop below
-- then closes any analytics_ function this list missed.
REVOKE ALL ON FUNCTION public.analytics_capture(timestamp with time zone,timestamp with time zone) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_capture(timestamp with time zone,timestamp with time zone) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_cohorts(timestamp with time zone,timestamp with time zone,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_cohorts(timestamp with time zone,timestamp with time zone,jsonb,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_conversion(timestamp with time zone,timestamp with time zone,jsonb,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_conversion(timestamp with time zone,timestamp with time zone,jsonb,text,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_day_rows(date,date,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_day_rows(date,date,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_freshness() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_freshness() TO service_role;
REVOKE ALL ON FUNCTION public.analytics_ingest(jsonb,text,integer,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_ingest(jsonb,text,integer,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_ingest_refused(text,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_ingest_refused(text,integer,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_journeys(timestamp with time zone,timestamp with time zone,jsonb,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_journeys(timestamp with time zone,timestamp with time zone,jsonb,text,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_mark_days(timestamp with time zone[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_mark_days(timestamp with time zone[]) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_pages(timestamp with time zone,timestamp with time zone,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_pages(timestamp with time zone,timestamp with time zone,jsonb,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_raw_page(timestamp with time zone,timestamp with time zone,jsonb,text,timestamp with time zone,uuid,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_raw_page(timestamp with time zone,timestamp with time zone,jsonb,text,timestamp with time zone,uuid,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_series(timestamp with time zone,timestamp with time zone,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_series(timestamp with time zone,timestamp with time zone,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_session_lengths(timestamp with time zone,timestamp with time zone,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_session_lengths(timestamp with time zone,timestamp with time zone,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_sessions(timestamp with time zone,timestamp with time zone,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_sessions(timestamp with time zone,timestamp with time zone,jsonb,integer) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_tally(integer,integer,integer,integer,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_tally(integer,integer,integer,integer,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.analytics_zero_searches(timestamp with time zone,timestamp with time zone,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.analytics_zero_searches(timestamp with time zone,timestamp with time zone,jsonb,integer) TO service_role;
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
  t text;
  f regprocedure;
  d date;
  c jsonb;
BEGIN
  FOREACH t IN ARRAY ARRAY['analytics_events', 'analytics_visitors', 'analytics_daily', 'analytics_rate',
                           'analytics_daily_actors', 'analytics_rollup_days', 'analytics_ingest_hours', 'analytics_ingest_refusals'] LOOP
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
  -- R3: our own checks, a digest and an unlabelled call are never people; the site, MCP and API are.
  IF public.analytics_search_counted('maintenance', '{}'::jsonb) OR public.analytics_search_counted('digest', '{}'::jsonb)
     OR public.analytics_search_counted(NULL, '{}'::jsonb) OR NOT public.analytics_search_counted('web', '{}'::jsonb)
     OR NOT public.analytics_search_counted('mcp', '{}'::jsonb) OR NOT public.analytics_search_counted('api', '{}'::jsonb)
     OR NOT public.analytics_search_counted('maintenance', '{"search_callers": "all"}'::jsonb) THEN
    RAISE EXCEPTION 'self-check: analytics_search_counted counts the wrong callers';
  END IF;
  -- One writer only: a second analytics_ingest (another argument list) would make track-event's call ambiguous.
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'analytics_ingest') <> 1 THEN
    RAISE EXCEPTION 'self-check: analytics_ingest has more than one argument list';
  END IF;
  -- Every day just rebuilt equals its raw rows, three ways.
  FOR d IN SELECT day FROM public.analytics_rollup_days WHERE rolled_n = dirty_n LOOP
    c := public.analytics_rollup_check(d);
    IF (c->>'rollup')::bigint <> (c->>'raw')::bigint OR (c->>'rollup_star')::bigint <> (c->>'raw')::bigint
       OR (c->>'rollup_actors')::bigint <> (c->>'raw')::bigint THEN
      RAISE EXCEPTION 'self-check: the rollup of % does not equal its raw rows: %', d, c;
    END IF;
  END LOOP;
  -- R4: a shared browser. An earlier visit's signed-out row stays signed out;
  -- in a visit whose first member was someone else, nothing moves and that
  -- member's row keeps its member; in a visit where this member is the first,
  -- its signed-out row joins them. Written and undone here (rolled back).
  BEGIN
    INSERT INTO public.analytics_events (event_id, at, name, visitor_id, session_id, user_id) VALUES
      ('00000000-0000-4000-8000-0000000a4d01', now() - interval '3 hours', 'board_search', '00000000-0000-4000-8000-0000000a4b01', '00000000-0000-4000-8000-0000000a4501', NULL),
      ('00000000-0000-4000-8000-0000000a4d02', now() - interval '10 minutes', 'board_search', '00000000-0000-4000-8000-0000000a4b01', '00000000-0000-4000-8000-0000000a4502', NULL),
      ('00000000-0000-4000-8000-0000000a4d03', now() - interval '8 minutes', 'page_view', '00000000-0000-4000-8000-0000000a4b01', '00000000-0000-4000-8000-0000000a4502', '00000000-0000-4000-8000-0000000a4c02'),
      ('00000000-0000-4000-8000-0000000a4d04', now() - interval '6 minutes', 'board_search', '00000000-0000-4000-8000-0000000a4b01', '00000000-0000-4000-8000-0000000a4502', NULL),
      ('00000000-0000-4000-8000-0000000a4d06', now() - interval '5 minutes', 'board_search', '00000000-0000-4000-8000-0000000a4b01', '00000000-0000-4000-8000-0000000a4503', NULL);
    PERFORM public.analytics_ingest(jsonb_build_array(jsonb_build_object(
      'event_id', '00000000-0000-4000-8000-0000000a4d05', 'at', now() - interval '1 minute', 'name', 'identify',
      'visitor_id', '00000000-0000-4000-8000-0000000a4b01', 'session_id', '00000000-0000-4000-8000-0000000a4502',
      'user_id', '00000000-0000-4000-8000-0000000a4c01'), jsonb_build_object(
      'event_id', '00000000-0000-4000-8000-0000000a4d07', 'at', now() - interval '1 minute', 'name', 'sign_up',
      'visitor_id', '00000000-0000-4000-8000-0000000a4b01', 'session_id', '00000000-0000-4000-8000-0000000a4503',
      'user_id', '00000000-0000-4000-8000-0000000a4c01')), 'r4-selfcheck', 1000000);
    IF (SELECT string_agg(coalesce(right(user_id::text, 2), '-'), ',' ORDER BY event_id) FROM public.analytics_events
         WHERE event_id IN ('00000000-0000-4000-8000-0000000a4d01', '00000000-0000-4000-8000-0000000a4d02',
                            '00000000-0000-4000-8000-0000000a4d03', '00000000-0000-4000-8000-0000000a4d04',
                            '00000000-0000-4000-8000-0000000a4d06')) IS DISTINCT FROM '-,-,02,-,01' THEN
      RAISE EXCEPTION 'self-check: a sign-in took signed-out rows of another visit or another person';
    END IF;
    RAISE EXCEPTION 'r4-stitch-selfcheck-rollback';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'r4-stitch-selfcheck-rollback' THEN RAISE; END IF;
  END;
END
$check$;

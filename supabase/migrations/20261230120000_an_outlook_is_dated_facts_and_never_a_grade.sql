-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing and changes no job: it creates one service-role-only reader and one index on a small mirror table (reviewed 2026-12-30, feat/1230-outlook-r3, company outlook round 3).
--
-- AN OUTLOOK IS DATED FACTS AND NEVER A GRADE (Company Outlook, round 3 of 50).
--
-- THE OWNER'S DIRECTION (2026-12-30): give a job seeker additional data on each
-- posting's employer so they can tell whether it is a good company to apply to.
-- The rule this file is built to: every line is a dated, sourced fact with a
-- plain direction; counts are allowed; NEVER a good/bad grade, score or rating of
-- our own; no investment language; a negative (a layoff filing, a fall in open
-- roles) is always returned when we hold one; a company with no matched SEC filer
-- gets its board evidence only.
--
-- WHAT THIS FILE DOES. One reader, public.employer_outlook(p_token, p_layoff_days,
-- p_fall_is_caution) RETURNS jsonb, over tables and readers that already exist.
-- No new table. It composes, for ONE board token (a vendor tenant, never summed
-- across tokens):
--
--   growth      get_company_growth(ARRAY[token]) -- that reader OWNS the verdict.
--               grew -> roles_up (growth). no-growth whose fall clears the SAME
--               calibrated bars mirrored (net <= -4 AND rate <= -0.25, on the
--               baseline >= 10 the reader already gates) AND still clears them
--               once our own removals (untracked_departures) are added back ->
--               roles_down. A fall our removals explain, or whose removals we
--               cannot count, is listed UNREAD, never printed as shrinkage.
--               Otherwise roles_steady (within the noise bars). unknown -> the
--               reader's own unknown_reason in `unread`, never "no growth".
--   layoffs     layoff_matches JOIN layoff_filings under exactly the predicates
--               of get_employer_layoff_filings_all (drift-checked below), with
--               the window as a parameter: the outlook reads up to 365 days
--               (owner decision O1, recommended), the board chip keeps 90.
--               Newest first (event_date, public_date, filing_id), 50 rows at
--               most, and the full count is returned and counted. An 8-K whose
--               parser read no workforce event (an exit-cost filing) is listed
--               as exit_cost_filing, context, and never counted as a layoff.
--   revenue     get_company_financials(token): the two newest fiscal years that
--               state a revenue, dated by the row's load day (no filed date is
--               stored). Never the ticker, the exchange or net income.
--   pay_stated  k of n served roles on this token with a salary stated (n >= 5).
--   older       job_board_long_open: roles the employer itself dated 31-90 days
--               ago that are still listed (five vendors only; the window is
--               re-applied here, agency rows left out). Company page only until
--               the GD1 audit, and the table's own note says no count reads it:
--               an owner yes is needed before this aggregate reaches a stranger.
--   h1b         get_employer_lca_wages(ARRAY[token]): the employer's certified
--               LCA filings in the newest quarter held.
--   record      the fill-curve row from company_fact_cache when fresh (6 hours),
--               as the inputs src/lib/hiring-record-gate.ts judges. NOT a fact
--               and never counted: the gate lives in one TypeScript module and
--               this file does not copy it. Never computed here: absent or stale
--               it is unread / not_computed_yet.
--
-- WHAT IT NEVER READS: the raw seven-day posting difference in get_company_intel
-- (ungated), Ghost Measure B, any ranking or comparison with other employers.
--
-- REFUSALS. A token two hiring systems share (layoff_board_names holds it under
-- more than one vendor, or its live postings come from more than one source),
-- a staffing agency's board, and the USAJOBS listing site
-- answer their kind with no facts: a fact there would describe the wrong
-- employer. A token we have never seen (no live posting, no mirror row) answers
-- kind unknown with no facts and reads nothing else: empty, never invented.
--
-- THE SUMMARY counts growth and caution facts dated within 365 days, and says
-- whether every caution source read (cautions_fully_read): false when the growth
-- reader answered unknown, when a fall could not be judged, when the SEC poll
-- (layoff_read_log edgar_atom) or the WARN poll (layoff_read_log warn) has no ok
-- run inside its cadence, when a state feed's extract failed or its last ok read
-- is past the cadence, or when the board is not in the name matcher's mirror
-- (only a curated alias can reach it). A zero caution count over a failed read
-- is never presented as complete. Cautions are counted as facts: each layoff
-- filing is one, so a WARN notice and an 8-K about one event count twice.
--
-- WHO MAY CALL IT, THIS ROUND: the service role only. No page calls it yet; the
-- posting-page round (4) opens it to anon and authenticated with its caller on
-- the client-callable allowlist and a census re-issue. REVOKE ALL from PUBLIC,
-- anon and authenticated (Supabase grants the client roles directly on every new
-- function; revoking PUBLIC alone leaves them in), then GRANT to service_role.
--
-- OWNER DECISIONS STILL OPEN, each a parameter so it flips without a migration:
--   O1 p_layoff_days     DEFAULT 365 (recommended); clamped to 1..365, the prune's
--                        own keep window.
--   O2 p_fall_is_caution DEFAULT true (recommended); false returns roles_down as
--                        context, uncounted.
--   O3 crawlers          not a database question: the round-4 hook skips every
--                        automated agent (src/config/outlook.ts).
-- src/config/outlook.ts mirrors these defaults and bars; a test pins the mirror.

SET LOCAL statement_timeout = '2min';

-- THE PREDICATES THIS FILE COPIES ARE STILL THE LAYOFF READER'S. If the live
-- lander reader changed any of them, stop: the outlook would list a filing the
-- company page hides, or hide one it lists.
DO $drift$
DECLARE
  v_src  text;
  v_need text[] := ARRAY[
    'm.matched_via IN (''exact_multitoken'', ''alias'')',
    'f.status = ''active''',
    'f.source_url IS NOT NULL',
    'f.event_date <= f.source_read_at::date',
    'f.form IS DISTINCT FROM ''8-K/A''',
    '(f.source <> ''state_warn'' OR f.workers >= (SELECT kk.layoff_warn_min_workers FROM k kk))',
    '50 AS layoff_warn_min_workers',
    'CASE WHEN f.source = ''state_warn'' THEN true ELSE f.is_workforce_event END AS workforce',
    'public.layoff_site_text(f.site_raw, f.site_city) AS site_text'
  ];
  v_bit  text;
  v_fn   text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.get_employer_layoff_filings_all(text)', 'public.get_company_growth(text[])',
    'public.get_company_financials(text)', 'public.get_employer_lca_wages(text[],text,text)',
    'public.layoff_site_text(text,text)'
  ] LOOP
    IF to_regprocedure(v_fn) IS NULL THEN
      RAISE EXCEPTION '% does not exist: the outlook composes it and cannot apply before it', v_fn;
    END IF;
  END LOOP;
  SELECT regexp_replace(p.prosrc, '\s+', ' ', 'g') INTO v_src
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_employer_layoff_filings_all(text)');
  FOREACH v_bit IN ARRAY v_need LOOP
    IF position(v_bit IN v_src) = 0 THEN
      RAISE EXCEPTION 'get_employer_layoff_filings_all no longer holds "%": the outlook copies its predicates, so read the live body first', v_bit;
    END IF;
  END LOOP;
  -- The fall is the rise's bars mirrored, so the rise's bars must be the ones
  -- mirrored: 10 baseline, 4 net, 0.25 rate.
  SELECT regexp_replace(p.prosrc, '\s+', ' ', 'g') INTO v_src
    FROM pg_proc p WHERE p.oid = to_regprocedure('public.get_company_growth(text[])');
  FOREACH v_bit IN ARRAY ARRAY['10 AS min_baseline_served', '4 AS min_net_add', '0.25::numeric AS min_rate'] LOOP
    IF position(v_bit IN v_src) = 0 THEN
      RAISE EXCEPTION 'get_company_growth no longer holds "%": the outlook mirrors its bars for a fall', v_bit;
    END IF;
  END LOOP;
END
$drift$;

-- The token lookup on the board-name mirror (keyed vendor first). Small table.
CREATE INDEX IF NOT EXISTS layoff_board_names_company_token_idx ON public.layoff_board_names (company_token);

-- A new name, but the catalogue is cleared by name first (schema drift: the
-- live database has held overloads no migration describes).
DO $drop$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
     WHERE ns.nspname = 'public' AND p.proname = 'employer_outlook'
  LOOP
    RAISE NOTICE 'dropping % ahead of its issue', r.sig;
    EXECUTE 'DROP FUNCTION ' || r.sig::text;
  END LOOP;
END
$drop$;

CREATE OR REPLACE FUNCTION public.employer_outlook(
  p_token text,
  p_layoff_days integer DEFAULT 365,
  p_fall_is_caution boolean DEFAULT true
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '4s'
AS $fn$
-- The header's timeout does not re-arm the timer of the statement already
-- running: the CALLER's timeout governs (project memory: field curve timeout).
-- So this is no cost bound for a stranger. Before any client role is granted
-- this function, round 4 must serve it from a cached row under a meter and
-- time it on the largest live token (verify section).
DECLARE
  -- ── the constants, named once; src/config/outlook.ts mirrors them ─────────
  c_summary_days      constant integer := 365;
  c_layoff_days_max   constant integer := 365;   -- roll_up_and_prune keeps 365 days
  c_layoff_rows_max   constant integer := 50;
  c_warn_min_workers  constant integer := 50;    -- the layoff readers' WARN bar
  c_fall_min_net      constant integer := 4;     -- get_company_growth's min_net_add, mirrored
  c_fall_min_rate     constant numeric := 0.25;  -- get_company_growth's min_rate, mirrored
  c_pay_min_roles     constant integer := 5;
  c_record_fresh      constant interval := interval '6 hours';
  c_sec_cadence       constant interval := interval '6 hours';
  c_warn_cadence      constant interval := interval '3 days';
  c_token_max_len     constant integer := 200;
  c_long_open_vendors constant text[] := ARRAY['greenhouse', 'workable', 'ashby', 'teamtailor', 'personio'];
  c_record_keys       constant text[] := ARRAY[
    'sufficient', 'dated_coverage', 'tracking_days', 'observability_bucket', 'median_censored',
    'median_days_to_fill', 'filled_roles_90d', 'relisted_roles_90d', 'sufficient_30', 'insufficient_reason_30',
    'watched_from', 'multi_site_title_share', 'fill_rate_14', 'fill_rate_14_lo', 'fill_rate_14_hi',
    'still_open_14', 'still_open_30', 'still_open_30_lo', 'still_open_30_hi', 'cohort_from', 'cohort_to',
    'feed_read_at', 'feed_state'];

  v_tok          text := btrim(COALESCE(p_token, ''));
  v_days         integer := LEAST(GREATEST(COALESCE(p_layoff_days, 365), 1), c_layoff_days_max);
  v_fall_caution boolean := COALESCE(p_fall_is_caution, true);
  v_now          timestamptz := now();
  v_today        date := current_date;

  v_vendors      integer := 0;
  v_name         text;
  v_sources      text[];
  v_served       integer := 0;
  v_paid         integer := 0;
  v_agency       boolean := false;
  v_seen         boolean := false;
  v_kind         text;

  v_facts        jsonb := '[]'::jsonb;
  v_unread       jsonb := '[]'::jsonb;
  v_ord          integer := 0;
  v_growth_read  boolean := false;

  g              record;
  v_found        boolean;
  v_adj_net      integer;
  v_down         boolean;

  v_layoffs      jsonb;
  v_layoff_n     integer := 0;   -- filings that describe a workforce event: the cautions
  v_layoff_all_n integer := 0;   -- every qualifying filing, exit-cost 8-Ks included
  v_sec_ok_at    timestamptz;
  v_warn_ok_at   timestamptz;
  v_etl_failed   boolean;
  v_warn_bad     text[];
  v_sec_fresh    boolean;
  v_warn_fresh   boolean;

  v_fin          jsonb;
  v_rev          jsonb;
  v_sec          jsonb := jsonb_build_object('matched', false);

  l              record;
  v_lo_n         integer;
  v_lo_min       date;
  v_lo_max       date;

  v_rec_facts    jsonb;
  v_rec_at       timestamptz;
  v_record       jsonb;

  v_growth_n     integer;
  v_caution_n    integer;
  v_sorted       jsonb;
BEGIN
  IF v_tok = '' OR length(v_tok) > c_token_max_len THEN
    RETURN jsonb_build_object(
      'token', NULL, 'kind', 'refused', 'refused', 'bad_token', 'facts', '[]'::jsonb, 'unread', '[]'::jsonb,
      'summary', NULL, 'read_at', v_now);
  END IF;

  -- ── who the board is ──────────────────────────────────────────────────────
  SELECT count(*) FILTER (WHERE p.effective_posted >= v_now - interval '30 days')::int,
         count(*) FILTER (WHERE p.effective_posted >= v_now - interval '30 days' AND NULLIF(btrim(p.salary), '') IS NOT NULL)::int,
         COALESCE(bool_or(p.agency), false),
         array_agg(DISTINCT p.source) FILTER (WHERE p.source IS NOT NULL),
         count(*) > 0,
         min(p.company) FILTER (WHERE p.company IS NOT NULL AND p.company <> '')
    INTO v_served, v_paid, v_agency, v_sources, v_seen, v_name
    FROM public.job_board_postings p
   WHERE p.company_token = v_tok
     AND p.missing_since IS NULL;
  -- The catalogue's display name wins over a posting's spelling when it has one.
  SELECT count(DISTINCT n.vendor)::int, COALESCE(min(n.display_name), v_name)
    INTO v_vendors, v_name
    FROM public.layoff_board_names n
   WHERE n.company_token = v_tok;

  v_kind := CASE
    WHEN v_vendors > 1                                   THEN 'collision'
    WHEN COALESCE(cardinality(v_sources), 0) > 1         THEN 'collision'
    WHEN 'usajobs' = ANY (COALESCE(v_sources, '{}'))     THEN 'usajobs'
    WHEN v_agency                                        THEN 'agency'
    WHEN v_seen OR v_vendors > 0                         THEN 'employer'
    ELSE 'unknown'
  END;

  -- A shared token, an agency's board, the USAJOBS listing site and a token
  -- nobody carries answer their kind and nothing else: a fact there would
  -- describe the wrong employer, or no employer we hold.
  IF v_kind IN ('collision', 'usajobs', 'agency', 'unknown') THEN
    RETURN jsonb_build_object(
      'token', v_tok, 'employer', v_name, 'kind', v_kind, 'sec', NULL,
      'facts', '[]'::jsonb, 'unread', '[]'::jsonb, 'summary', NULL,
      'parameters', jsonb_build_object('layoff_days', v_days, 'fall_is_caution', v_fall_caution),
      'read_at', v_now);
  END IF;

  -- ── growth: the reader owns the verdict; a fall is its bars mirrored ──────
  SELECT * INTO g FROM public.get_company_growth(ARRAY[v_tok]) x LIMIT 1;
  v_found := FOUND;
  IF NOT v_found OR g.verdict IS NULL THEN
    v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'open_roles', 'reason', 'unread'));
  ELSIF g.verdict = 'unknown' THEN
    v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'open_roles', 'reason', COALESCE(g.unknown_reason, 'unread')));
  ELSE
    v_down := g.verdict = 'no-growth' AND g.net <= -c_fall_min_net AND g.rate <= -c_fall_min_rate;
    IF v_down AND g.untracked_departures IS NULL THEN
      -- We cannot count how much of the fall was our own removals.
      v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'open_roles', 'reason', 'our_removals_uncounted'));
    ELSIF v_down THEN
      v_adj_net := g.net + g.untracked_departures;
      IF v_adj_net <= -c_fall_min_net AND (v_adj_net::numeric / g.baseline_served) <= -c_fall_min_rate THEN
        v_growth_read := true;
        v_ord := v_ord + 1;
        v_facts := v_facts || jsonb_build_array(jsonb_build_object(
          'key', 'roles_down',
          'polarity', CASE WHEN v_fall_caution THEN 'caution' ELSE 'context' END,
          'direction', 'down',
          'date', g.latest_day, 'date_basis', 'our_daily_count_day',
          'window_from', g.baseline_day, 'window_to', g.latest_day,
          'source', jsonb_build_object('kind', 'board', 'name', 'Our daily count of this board', 'url', NULL),
          'rests_on', jsonb_build_object('n', g.days_observed, 'unit', 'daily counts'),
          'figures', jsonb_build_object('from', g.baseline_served, 'to', g.latest_served, 'net', g.net,
                                        'rate', g.rate, 'our_removals', g.untracked_departures),
          'surfaces', jsonb_build_array('posting', 'company'),
          '_ord', v_ord));
      ELSE
        v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'open_roles', 'reason', 'fall_is_our_removals'));
      END IF;
    ELSE
      v_growth_read := true;
      v_ord := v_ord + 1;
      v_facts := v_facts || jsonb_build_array(jsonb_build_object(
        'key', CASE WHEN g.verdict = 'grew' THEN 'roles_up' ELSE 'roles_steady' END,
        'polarity', CASE WHEN g.verdict = 'grew' THEN 'growth' ELSE 'context' END,
        'direction', CASE WHEN g.verdict = 'grew' THEN 'up' ELSE 'steady' END,
        'date', g.latest_day, 'date_basis', 'our_daily_count_day',
        'window_from', g.baseline_day, 'window_to', g.latest_day,
        'source', jsonb_build_object('kind', 'board', 'name', 'Our daily count of this board', 'url', NULL),
        'rests_on', jsonb_build_object('n', g.days_observed, 'unit', 'daily counts'),
        'figures', jsonb_build_object('from', g.baseline_served, 'to', g.latest_served, 'net', g.net, 'rate', g.rate),
        'surfaces', jsonb_build_array('posting', 'company'),
        '_ord', v_ord));
    END IF;
  END IF;

  -- ── layoffs: the lander reader's predicates, the outlook's window ─────────
  SELECT COALESCE(jsonb_agg(x.fact ORDER BY x.rn), '[]'::jsonb), COALESCE(max(x.n_all), 0)::int, COALESCE(max(x.n_work), 0)::int
    INTO v_layoffs, v_layoff_all_n, v_layoff_n
    FROM (
      SELECT q.n_all, q.n_work, q.rn,
             jsonb_build_object(
               'key', CASE WHEN q.workforce IS TRUE THEN 'layoff' ELSE 'exit_cost_filing' END,
               'polarity', CASE WHEN q.workforce IS TRUE THEN 'caution' ELSE 'context' END,
               'direction', CASE WHEN q.workforce IS TRUE THEN 'down' ELSE NULL END,
               'date', q.event_date, 'date_basis', q.event_basis,
               'public_date', q.public_date, 'public_basis', q.public_basis,
               'read_at', q.source_read_at,
               'window_from', NULL, 'window_to', NULL,
               'source', jsonb_build_object('kind', q.source, 'name', q.source_name, 'url', q.source_url),
               'rests_on', jsonb_build_object('n', 1, 'unit', 'filing'),
               'figures', jsonb_build_object(
                 'filer', q.filer_raw, 'relation', q.relation, 'state', q.state::text,
                 'site', public.layoff_site_text(q.site_raw, q.site_city),
                 'workers', q.workers, 'event_type', q.event_type, 'effective_date', q.effective_date,
                 'pct', q.pct, 'headcount', q.headcount, 'form', q.form,
                 'workforce', q.workforce, 'temporary', q.is_temporary),
               'surfaces', jsonb_build_array('posting', 'company')) AS fact
        FROM (
          SELECT f.*, m.relation,
                 CASE WHEN f.source = 'state_warn' THEN true ELSE f.is_workforce_event END AS workforce,
                 count(*) OVER () AS n_all,
                 count(*) FILTER (WHERE (CASE WHEN f.source = 'state_warn' THEN true ELSE f.is_workforce_event END) IS TRUE) OVER () AS n_work,
                 row_number() OVER (ORDER BY f.event_date DESC, f.public_date DESC, f.filing_id) AS rn
            FROM public.layoff_matches m
            JOIN public.layoff_filings f ON f.filing_id = m.filing_id
           WHERE m.company_token = v_tok
             AND m.matched_via IN ('exact_multitoken', 'alias')
             AND f.status = 'active'
             AND f.source_url IS NOT NULL
             AND f.event_date >= v_today - v_days
             AND f.event_date <= f.source_read_at::date
             AND (f.source <> 'state_warn' OR f.workers >= c_warn_min_workers)
             AND f.form IS DISTINCT FROM '8-K/A'
        ) q
       WHERE q.rn <= c_layoff_rows_max
    ) x;
  SELECT jsonb_agg(e || jsonb_build_object('_ord', v_ord + o.i) ORDER BY o.i)
    INTO v_layoffs
    FROM jsonb_array_elements(v_layoffs) WITH ORDINALITY AS o(e, i);
  v_facts := v_facts || COALESCE(v_layoffs, '[]'::jsonb);
  v_ord := v_ord + jsonb_array_length(COALESCE(v_layoffs, '[]'::jsonb));

  -- Whether the layoff sources read on their cadence. A filing already held is
  -- still a fact either way; only the completeness of the count changes.
  SELECT max(r.read_at) INTO v_sec_ok_at
    FROM public.layoff_read_log r WHERE r.kind = 'edgar_atom' AND r.ok;
  -- WARN: the poller's own ok run (layoff_read_log kind warn), and no state
  -- feed whose extract failed or whose last ok read is past the cadence. The
  -- ETL metadata row (bln_etl) reads no notice, so only its extract flag counts.
  SELECT max(r.read_at) INTO v_warn_ok_at
    FROM public.layoff_read_log r WHERE r.kind = 'warn' AND r.ok;
  SELECT bool_or(h.extract_failed IS TRUE) INTO v_etl_failed
    FROM public.layoff_feed_health h WHERE h.feed = 'bln_etl' AND h.state = '';
  SELECT array_agg(DISTINCT h.state::text ORDER BY h.state::text) INTO v_warn_bad
    FROM public.layoff_feed_health h
   WHERE h.state <> ''
     AND (h.extract_failed IS TRUE OR (h.last_ok_at IS NOT NULL AND h.last_ok_at < v_now - c_warn_cadence));
  v_sec_fresh  := v_sec_ok_at IS NOT NULL AND v_sec_ok_at >= v_now - c_sec_cadence;
  v_warn_fresh := v_warn_ok_at IS NOT NULL AND v_warn_ok_at >= v_now - c_warn_cadence
                  AND NOT COALESCE(v_etl_failed, false) AND v_warn_bad IS NULL;
  IF NOT v_sec_fresh THEN
    v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'layoff_sec', 'reason', 'read_overdue', 'last_ok_at', v_sec_ok_at));
  END IF;
  IF NOT v_warn_fresh THEN
    v_unread := v_unread || jsonb_build_array(jsonb_build_object(
      'key', 'layoff_warn',
      'reason', CASE WHEN v_warn_ok_at IS NULL OR v_warn_ok_at < v_now - c_warn_cadence THEN 'read_overdue'
                     WHEN COALESCE(v_etl_failed, false) THEN 'extract_failed' ELSE 'state_feeds_failing' END,
      'last_ok_at', v_warn_ok_at, 'states', COALESCE(to_jsonb(v_warn_bad), '[]'::jsonb)));
  END IF;
  -- The name matcher compares filings only with boards in the mirror; a board
  -- outside it can be reached by a curated alias alone, so no layoff count on
  -- it is complete.
  IF v_vendors = 0 THEN
    v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'layoffs', 'reason', 'board_not_in_matcher'));
  END IF;

  -- ── revenue as filed, dated by the day it was loaded ──────────────────────
  v_fin := public.get_company_financials(v_tok);
  IF v_fin IS NOT NULL AND jsonb_typeof(v_fin) = 'object' THEN
    v_sec := jsonb_build_object('matched', true, 'cik', v_fin -> 'cik', 'sec_name', v_fin -> 'sec_name');
    SELECT jsonb_agg(s.e ORDER BY (s.e ->> 'fy')::int DESC)
      INTO v_rev
      FROM (
        SELECT e FROM jsonb_array_elements(COALESCE(v_fin -> 'series', '[]'::jsonb)) e
         WHERE jsonb_typeof(e -> 'revenue') = 'number' AND (e ->> 'fy') ~ '^\d{4}$'
         ORDER BY (e ->> 'fy')::int DESC
         LIMIT 2
      ) s;
    IF v_rev IS NOT NULL THEN
      v_ord := v_ord + 1;
      v_facts := v_facts || jsonb_build_array(jsonb_build_object(
        'key', 'revenue',
        'polarity', 'context',
        'direction', CASE
          WHEN jsonb_array_length(v_rev) < 2 THEN NULL
          WHEN (v_rev -> 0 ->> 'fy')::int <> (v_rev -> 1 ->> 'fy')::int + 1 THEN NULL
          WHEN (v_rev -> 0 ->> 'revenue')::numeric > (v_rev -> 1 ->> 'revenue')::numeric THEN 'up'
          WHEN (v_rev -> 0 ->> 'revenue')::numeric < (v_rev -> 1 ->> 'revenue')::numeric THEN 'down'
          ELSE 'steady' END,
        'date', v_fin -> 'loaded_at', 'date_basis', 'sec_figures_loaded_day',
        'window_from', NULL, 'window_to', NULL,
        'source', jsonb_build_object('kind', 'sec_xbrl', 'name', 'SEC company facts',
                                     'url', 'https://www.sec.gov/edgar/browse/?CIK=' || (v_fin ->> 'cik')),
        'rests_on', jsonb_build_object('n', jsonb_array_length(v_rev), 'unit', 'fiscal years'),
        'figures', jsonb_build_object(
          'currency', v_fin -> 'currency',
          'years', (SELECT jsonb_agg(jsonb_build_object('fy', y -> 'fy', 'revenue', y -> 'revenue')) FROM jsonb_array_elements(v_rev) y)),
        'surfaces', jsonb_build_array('posting', 'company'),
        '_ord', v_ord));
    END IF;
  END IF;

  -- ── pay stated on its served roles ────────────────────────────────────────
  IF v_served >= c_pay_min_roles THEN
    v_ord := v_ord + 1;
    v_facts := v_facts || jsonb_build_array(jsonb_build_object(
      'key', 'pay_stated', 'polarity', 'context', 'direction', NULL,
      'date', v_today, 'date_basis', 'counted_when_read',
      'window_from', NULL, 'window_to', NULL,
      'source', jsonb_build_object('kind', 'board', 'name', 'Its own postings', 'url', NULL),
      'rests_on', jsonb_build_object('n', v_served, 'unit', 'open roles'),
      'figures', jsonb_build_object('k', v_paid, 'n', v_served),
      'surfaces', jsonb_build_array('posting', 'company'),
      '_ord', v_ord));
  ELSE
    v_unread := v_unread || jsonb_build_array(jsonb_build_object(
      'key', 'pay_stated', 'reason', CASE WHEN v_served = 0 THEN 'no_open_roles' ELSE 'too_few_roles' END, 'n', v_served));
  END IF;

  -- ── older roles still open (employer-dated 31-90 days; five vendors) ──────
  IF COALESCE(v_sources, '{}') && c_long_open_vendors THEN
    SELECT count(*)::int, min(lo.posted_at)::date, max(lo.posted_at)::date
      INTO v_lo_n, v_lo_min, v_lo_max
      FROM public.job_board_long_open lo
     WHERE lo.company_token = v_tok
       AND lo.posted_at >= v_now - interval '90 days'
       AND lo.posted_at <  v_now - interval '31 days'
       AND NOT lo.agency;
    IF v_lo_n > 0 THEN
      v_ord := v_ord + 1;
      v_facts := v_facts || jsonb_build_array(jsonb_build_object(
        'key', 'older_listings', 'polarity', 'context', 'direction', NULL,
        'date', v_today, 'date_basis', 'counted_when_read',
        'window_from', v_lo_min, 'window_to', v_lo_max,
        'source', jsonb_build_object('kind', 'board', 'name', 'Its own posting dates', 'url', NULL),
        'rests_on', jsonb_build_object('n', v_lo_n, 'unit', 'roles the employer dated 31-90 days ago'),
        'figures', jsonb_build_object('k', v_lo_n, 'posted_from', v_lo_min, 'posted_to', v_lo_max),
        'surfaces', jsonb_build_array('company'),
        '_ord', v_ord));
    END IF;
  END IF;

  -- ── H-1B filings (DOL OFLC), the newest quarter held ──────────────────────
  SELECT * INTO l FROM public.get_employer_lca_wages(ARRAY[v_tok]) w LIMIT 1;
  v_found := FOUND;
  IF v_found AND l.ow_employer_filings_n IS NOT NULL THEN
    v_ord := v_ord + 1;
    v_facts := v_facts || jsonb_build_array(jsonb_build_object(
      'key', 'h1b_filings', 'polarity', 'context', 'direction', NULL,
      'date', l.ow_published_on, 'date_basis', 'dol_file_published',
      'window_from', l.ow_coverage_from, 'window_to', l.ow_coverage_to,
      'source', jsonb_build_object('kind', 'dol_lca', 'name', COALESCE(l.ow_source_file, 'US Department of Labor LCA disclosure'), 'url', l.ow_source_url),
      'rests_on', jsonb_build_object('n', l.ow_employer_filings_n, 'unit', 'certified applications'),
      'figures', jsonb_build_object('filings', l.ow_employer_filings_n, 'cells', l.ow_employer_cells_n, 'quarter', l.ow_fiscal_quarter),
      'surfaces', jsonb_build_array('posting', 'company'),
      '_ord', v_ord));
  ELSE
    v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'h1b_filings', 'reason', 'no_filing_held'));
  END IF;

  -- ── the takedown record's inputs, from the cache only ─────────────────────
  SELECT c.facts, c.computed_at INTO v_rec_facts, v_rec_at
    FROM public.company_fact_cache c
   WHERE c.kind = 'fill_curve' AND c.company_token = v_tok;
  IF v_rec_at IS NOT NULL AND v_rec_at < v_now - c_record_fresh THEN
    v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'takedown_record', 'reason', 'stale', 'computed_at', v_rec_at));
  ELSIF v_rec_facts IS NOT NULL AND jsonb_typeof(v_rec_facts) = 'object' THEN
    v_record := jsonb_build_object(
      'computed_at', v_rec_at,
      'gate', 'src/lib/hiring-record-gate.ts',
      'row', (SELECT COALESCE(jsonb_object_agg(e.key, e.value), '{}'::jsonb)
                FROM jsonb_each(v_rec_facts) e WHERE e.key = ANY (c_record_keys)));
  ELSE
    v_unread := v_unread || jsonb_build_array(jsonb_build_object('key', 'takedown_record', 'reason', 'not_computed_yet'));
  END IF;

  -- ── order: cautions, then growth signs, then context; newest first ───────
  SELECT COALESCE(jsonb_agg(e - '_ord' ORDER BY
           CASE e ->> 'polarity' WHEN 'caution' THEN 0 WHEN 'growth' THEN 1 ELSE 2 END,
           (e ->> 'date') DESC NULLS LAST,
           (e ->> '_ord')::int), '[]'::jsonb)
    INTO v_sorted
    FROM jsonb_array_elements(v_facts) e;

  SELECT count(*) FILTER (WHERE e ->> 'polarity' = 'growth')::int,
         count(*) FILTER (WHERE e ->> 'polarity' = 'caution' AND e ->> 'key' <> 'layoff')::int
    INTO v_growth_n, v_caution_n
    FROM jsonb_array_elements(v_sorted) e
   WHERE (e ->> 'date') IS NOT NULL AND (e ->> 'date')::date >= v_today - c_summary_days;
  -- Every workforce filing in the window counts, the ones past the row cap
  -- included; an exit-cost 8-K that describes no workforce event does not.
  v_caution_n := v_caution_n + v_layoff_n;

  RETURN jsonb_build_object(
    'token', v_tok,
    'employer', v_name,
    'kind', v_kind,
    'sec', v_sec,
    'board', jsonb_build_object('served_roles', v_served, 'counted_at', v_now, 'sources', COALESCE(to_jsonb(v_sources), '[]'::jsonb)),
    'facts', v_sorted,
    'unread', v_unread,
    'layoffs', jsonb_build_object('total', v_layoff_all_n, 'workforce', v_layoff_n, 'returned', jsonb_array_length(COALESCE(v_layoffs, '[]'::jsonb)),
                                  'window_days', v_days, 'sec_last_ok_at', v_sec_ok_at, 'warn_last_ok_at', v_warn_ok_at),
    'record', v_record,
    'summary', jsonb_build_object(
      'growth', v_growth_n, 'caution', v_caution_n, 'caution_unit', 'facts; each layoff filing is one',
      'window_days', c_summary_days, 'layoff_window_days', v_days,
      'cautions_fully_read', v_growth_read AND v_sec_fresh AND v_warn_fresh AND v_vendors > 0),
    'parameters', jsonb_build_object('layoff_days', v_days, 'fall_is_caution', v_fall_caution),
    'read_at', v_now);
END
$fn$;

COMMENT ON FUNCTION public.employer_outlook(text, integer, boolean) IS
  'Company Outlook v0 for one board token (20261230120000): dated, sourced facts with a plain direction and the count each '
  'rests on -- growth from get_company_growth (fall = its bars mirrored, net of our own removals), layoff filings under the '
  'lander reader''s predicates for p_layoff_days (1..365, default 365), SEC revenue by load day, pay stated k of n, older '
  'employer-dated roles still listed, H-1B filings, and the cached takedown-record inputs for hiring-record-gate.ts. Never a '
  'grade, score or rating; cautions ordered first; unread sources listed with their reason; collision, agency and USAJOBS '
  'boards answer their kind with no facts; an unseen token answers kind unknown with no facts. Service role only until the '
  'posting-page round opens it.';

REVOKE ALL ON FUNCTION public.employer_outlook(text, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employer_outlook(text, integer, boolean) TO service_role;

DO $verify$
DECLARE
  v_fn   regprocedure := to_regprocedure('public.employer_outlook(text,integer,boolean)');
  v_def  boolean;
  v_cfg  text[];
  v_vol  char;
  v_ans  jsonb;
  v_n    integer;
BEGIN
  IF v_fn IS NULL THEN
    RAISE EXCEPTION 'employer_outlook(text, integer, boolean) is missing after this file';
  END IF;
  SELECT count(*) INTO v_n FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'employer_outlook';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'employer_outlook has % overloads after this file, not one', v_n;
  END IF;
  SELECT p.prosecdef, p.proconfig, p.provolatile INTO v_def, v_cfg, v_vol FROM pg_proc p WHERE p.oid = v_fn;
  IF NOT v_def THEN
    RAISE EXCEPTION 'employer_outlook is not SECURITY DEFINER: every table it reads is closed to the caller';
  END IF;
  IF v_cfg IS NULL OR NOT ('search_path=public' = ANY (v_cfg)) OR NOT ('statement_timeout=4s' = ANY (v_cfg)) THEN
    RAISE EXCEPTION 'employer_outlook lost its pinned search_path or its four-second header (%)', v_cfg;
  END IF;
  IF v_vol <> 's' THEN
    RAISE EXCEPTION 'employer_outlook is not STABLE: it writes nothing this round';
  END IF;
  IF has_function_privilege('anon', v_fn, 'EXECUTE') OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'a client role can execute employer_outlook; no page calls it yet and the census does not list it';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = v_fn AND a.grantee = 0) THEN
    RAISE EXCEPTION 'PUBLIC holds a grant on employer_outlook';
  END IF;
  IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role cannot execute employer_outlook';
  END IF;
  -- A board nobody carries answers kind unknown and holds no fact: empty, never invented.
  v_ans := public.employer_outlook('outlook-self-check~no-such-board');
  IF v_ans ->> 'kind' IS DISTINCT FROM 'unknown' OR jsonb_array_length(v_ans -> 'facts') <> 0 THEN
    RAISE EXCEPTION 'employer_outlook on a board nobody carries answered %', v_ans;
  END IF;
  v_ans := public.employer_outlook('');
  IF v_ans ->> 'kind' IS DISTINCT FROM 'refused' THEN
    RAISE EXCEPTION 'employer_outlook on an empty token answered %, not refused', v_ans;
  END IF;
END
$verify$;

NOTIFY pgrst, 'reload schema';

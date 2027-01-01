-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- EMPLOYER_OUTLOOK READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves employer_outlook, one of the readers behind the company pages, the directory, the outlook, the perks, the actively-hiring list and the nightly company snapshots.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20261230120000_an_outlook_is_dated_facts_and_never_a_grade.sql, with only its 2
-- serving site(s) changed. The pre-check refuses to run unless the
-- live body is byte for byte that definition (md5 of the stored source) or already this
-- file's body (a re-run), so it can never write an older body over a newer one.
--
-- Self-verifying (end-state block): it reads the helper at each serving site, types no
-- serving window in days, is still a definer with its search_path pinned, and keeps its
-- security, volatility, settings, owner, return type and grants, and the roles that
-- could execute it still can and no other role can.

SET LOCAL statement_timeout = '2min';

DO $pre$
DECLARE
  r record;
  v_oid regprocedure;
  v_md5 text;
BEGIN
  IF to_regprocedure('public.serving_window_days()') IS NULL THEN
    RAISE EXCEPTION '20261231211700: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.employer_outlook(text, integer, boolean)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231211700: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231211700', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.employer_outlook(text, integer, boolean)', '20261230120000', '7f60bbd7acd89166723c5a4adc6be7a0', '14b16b131a2a601e4e5e7df75a44d8b4')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231211700: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- employer_outlook: from 20261230120000_an_outlook_is_dated_facts_and_never_a_grade.sql, 2 serving site(s).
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
  SELECT count(*) FILTER (WHERE p.effective_posted >= v_now - public.serving_window_days() * interval '1 day')::int,
         count(*) FILTER (WHERE p.effective_posted >= v_now - public.serving_window_days() * interval '1 day' AND NULLIF(btrim(p.salary), '') IS NOT NULL)::int,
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

REVOKE ALL ON FUNCTION public.employer_outlook(text, integer, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.employer_outlook(text, integer, boolean) TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231211700: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.employer_outlook(text, integer, boolean)', 2, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231211700: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231211700: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231211700: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231211700: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231211700: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231211700', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231211700: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231211700', '', false);
END
$end$;

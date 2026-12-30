-- lovable-cron-fallback-reviewed: no cron; this file schedules nothing (reviewed 2026-12-27 in feat/1227-companies-insights).
--
-- THE COMPANY DIRECTORY READS WHAT EACH BOARD'S NEWEST ROLES SAY.
--
-- /companies listed the largest boards with one figure each, open roles, and
-- nothing a seeker could compare them by. The company page answers the rest
-- for one employer at a time (get_company_intel); no reader answered it for a
-- page of employers, and none answered work mode or pay-stated shares at all.
--
-- public.get_company_directory_facts(p_tokens text[], p_category text, p_open_for text[])
--   Mode 1, p_category NULL: the boards the page names, at most 60
--   (p_tokens[1:60]; the page sends 24 at a time).
--   Mode 2, p_category one of the board's field slugs: the 48 boards with the
--   most open roles dated in the last 30 days in that field, from the
--   index-only scan job_board_postings_cat_token_serving_idx serves, with
--   field_open_n = that count. Any other slug ('other' included) answers
--   nothing.
--   For each board, the facts are read from its NEWEST DATED OPEN ROLES, at
--   most 400 (read_n says how many), through job_board_postings_dated_live_token_idx:
--   open (missing_since IS NULL), dated in the last 30 days (the board's two
--   serving predicates), posted_at stated by the employer AND within the same
--   30 days (so the index range on (company_token, posted_at) is bounded at
--   both ends, not walked back through a board's whole live history). So 60
--   boards cost
--   at most 24,000 index-ordered rows, not the 177,000 the 24 largest boards
--   hold. The page says "of its N newest dated open roles", never "of its
--   roles".
--   remote_n / hybrid_n / onsite_n: work_mode as the board classified it;
--   a role with no stated mode counts in none (read_n minus the three is
--   "not stated", never "on-site").
--   pay_n: roles stating any pay at all (salary IS NOT NULL), the predicate
--   get_transparent_employers uses.
--   agency: any of those roles carries the catalogue's staffing flag.
--   top_category: the most common field other than 'other', with its count.
--   fields: the three most common fields other than 'other', with counts
--   (top_category is the first of them).
--   countries: the three most common stated countries, with counts.
--   read_at: when this answer was computed (now()).
--   open_n / open_at: ONLY for the boards named in p_open_for (at most 24,
--   and only those also asked in p_tokens): the board's open roles counted
--   now under the board's serving predicate, the one its list and /jobs
--   count by (missing_since IS NULL, effective_posted in the last 30 days),
--   through job_board_postings_dated_live_token_idx's company_token prefix;
--   open_at = now(). NULL for every other board. The page asks it only for
--   a well-known tile its 200-row list did not carry, so the expensive
--   boards (the list's largest) are never counted here. The same predicate
--   as the list's count, counted at a different moment: the tile says when.
--   Boards in showcase_excluded answer nothing.
--   entry_n (round 8, 2026-12-30): of the roles read, how many the board's
--   experience classifier put in the 'entry' band (job-board/experience.ts:
--   a requirement of at most 2 years stated in the posting wins; failing that,
--   intern / trainee / apprentice / entry-level / junior / graduate / new grad /
--   early career in the title, else the level the employer's ATS gives). Our
--   classification; 'unspecified'
--   counts as not entry, so the figure undercounts rather than overcounts.
--   trend_day / trend_n (round 9, 2026-12-30): the board's open roles as our
--   board SERVED them (job_board_company_snapshots.open_roles_served, the
--   02:30 UTC daily count under the serving predicate; never open_roles, which
--   counts rows the board does not serve) on SEVEN days five days apart:
--   trend_day - 30, - 25, ... , trend_day, oldest first. trend_day is the
--   board's newest served snapshot, and it must be yesterday or today (the
--   growth reader's max_series_lag_days). Seven counts, not thirty-one: the
--   tile draws a sparkline and states the two ends, and get_company_growth's
--   rule stands that no per-day series row is handed out. Both are NULL
--   (never a short or padded series) unless ALL of:
--     - every one of the seven days has a served count (a gap is never
--       interpolated) and at least 25 of the 31 days in the window do;
--     - the read ledger (job_board_board_state) over [trend_day - 31,
--       trend_day], one day earlier than the series because a snapshot dated
--       D is the product of the read dated D-1: the read that produced each
--       of the seven counts is 'ok'; at least 25 of the 32 days read 'ok';
--       and no day reads anything but 'ok' or 'error' ('truncated' understates
--       a count and the first whole read after one draws as a jump, the CVS
--       case in 20260909227000; 'empty' and 'dark' are not readings of the
--       board). An unread board's count still moves as our 30-day fence ages
--       its rows out, so a board we mostly did not read draws nothing;
--     - the flow ledger (job_board_company_flow) has rows in the window, with
--       none of the departures WE cause: departures_untracked (a board taken
--       out of sources), departures_dormant (our prune of a board whose
--       fetches kept failing, usually its whole inventory at once) and
--       departures_backdated (our fence); and fewer departures_removed than
--       the first count (more roles leaving than the pool held means the pool
--       was replaced or re-keyed under us, not that it grew or shrank);
--     - a fall is backed by the employer: when the last count is below the
--       first, departures_removed (the employer's feed stopping to list a
--       role) is at least the fall, so a fall made by roles ageing past our
--       30-day fence (departures_aged_out, an onboarding cohort's cliff) is
--       never stated as the employer's.
--   Field mode (p_category set) reads no trend: the page prints none there.
--   The ledgers are read only as gates; none of their rows is returned.
--
-- What a stranger receives: company-level aggregates of public postings, the
-- shape get_company_intel already hands out per employer. No posting row, no
-- personal data. SECURITY DEFINER because anon holds no SELECT on
-- job_board_postings (20260827130000); search_path pinned.
-- TIMEOUT: the function carries SET statement_timeout = '8s', but a
-- function-level statement_timeout does not cut short the statement already
-- running (the caller's own statement); the cap that binds a PostgREST call
-- is the calling role's. Nothing here promises an 8-second answer: a call
-- that runs out errors, and the page treats that batch as failed and offers
-- Try again.
--
-- client_callable_census() is re-issued whole from 20261113101000 with this
-- one signature added to its anon allowlist, so the census does not report an
-- unlisted client-callable definer. Every other entry is 20261113101000's,
-- letter for letter.
--
-- The last block reads the end state back and raises if any part did not
-- land. Safe to run twice.

-- An earlier draft of this file defined a two-argument version; it never
-- shipped, but any other signature of the name is dropped from the catalog
-- (never by a hand-listed signature) so exactly one is callable.
DO $drop$
DECLARE
  r regprocedure;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'get_company_directory_facts'
  LOOP
    EXECUTE format('DROP FUNCTION %s', r);
  END LOOP;
END $drop$;

CREATE OR REPLACE FUNCTION public.get_company_directory_facts(p_tokens text[], p_category text DEFAULT NULL, p_open_for text[] DEFAULT NULL)
RETURNS TABLE (
  company_token  text,
  company        text,
  field_open_n   int,
  read_n         int,
  remote_n       int,
  hybrid_n       int,
  onsite_n       int,
  pay_n          int,
  agency         boolean,
  top_category   text,
  top_category_n int,
  countries      jsonb,
  read_at        timestamptz,
  fields         jsonb,
  open_n         int,
  open_at        timestamptz,
  places         jsonb,
  newest_at      timestamptz,
  posted_7d_n    int,
  posted_7d_capped boolean,
  pay_currency   text,
  pay_range_n    int,
  pay_mid_min    int,
  pay_mid_max    int,
  entry_n        int,
  trend_day      date,
  trend_n        int[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '8s'
AS $$
  WITH fields AS (
    SELECT p_category AS slug
     WHERE p_category = ANY (ARRAY['engineering', 'data_ai', 'design', 'product', 'marketing', 'sales',
                                   'customer', 'finance', 'legal', 'people_hr', 'operations', 'healthcare',
                                   'science', 'education', 'hospitality_retail', 'security', 'admin'])
  ),
  asked AS (
    SELECT DISTINCT a.tok, NULL::int AS field_n, NULL::text AS name
      FROM unnest((COALESCE(p_tokens, '{}'::text[]))[1:60]) AS a(tok)
     WHERE p_category IS NULL
       AND a.tok IS NOT NULL AND a.tok <> ''
  ),
  by_field AS (
    SELECT c.company_token AS tok, count(*)::int AS field_n, max(c.company) AS name
      FROM public.job_board_postings c
      JOIN fields f ON c.category = f.slug
     WHERE c.missing_since IS NULL
       AND c.effective_posted >= now() - interval '30 days'
       -- Excluded and nameless boards leave BEFORE the cut, so the field's
       -- list still holds 48 boards a seeker can be shown.
       AND c.company_token NOT IN (SELECT s.company_token FROM public.showcase_excluded s)
       AND c.company IS NOT NULL AND btrim(c.company) <> ''
     GROUP BY c.company_token
     ORDER BY count(*) DESC, c.company_token
     LIMIT 48
  ),
  toks AS (
    SELECT x.tok, x.field_n, x.name
      FROM (SELECT * FROM asked UNION ALL SELECT * FROM by_field) x
     WHERE x.tok NOT IN (SELECT s.company_token FROM public.showcase_excluded s)
  ),
  sample AS (
    SELECT t.tok, r.company, r.work_mode, r.has_pay, r.agency, r.category, r.country,
           r.location, r.posted_at, r.salary_min_annual, r.salary_max_annual, r.salary_currency,
           r.experience_band
      FROM toks t
     CROSS JOIN LATERAL (
       SELECT p.company, p.work_mode, (p.salary IS NOT NULL) AS has_pay, p.agency, p.category, p.country,
              p.location, p.posted_at, p.salary_min_annual, p.salary_max_annual, p.salary_currency,
              p.experience_band
         FROM public.job_board_postings p
        WHERE p.company_token = t.tok
          AND p.missing_since IS NULL
          AND p.posted_at IS NOT NULL
          AND p.posted_at >= now() - interval '30 days'
          AND p.effective_posted >= now() - interval '30 days'
        ORDER BY p.posted_at DESC
        LIMIT 400
     ) r
  ),
  agg AS (
    SELECT s.tok,
           max(s.company) AS company,
           count(*)::int AS read_n,
           count(*) FILTER (WHERE s.work_mode = 'remote')::int AS remote_n,
           count(*) FILTER (WHERE s.work_mode = 'hybrid')::int AS hybrid_n,
           count(*) FILTER (WHERE s.work_mode = 'onsite')::int AS onsite_n,
           count(*) FILTER (WHERE s.has_pay)::int AS pay_n,
           COALESCE(bool_or(s.agency), false) AS agency,
           max(s.posted_at) AS newest_at,
           count(*) FILTER (WHERE s.posted_at >= now() - interval '7 days')::int AS posted_7d_n,
           -- The read holds the newest 400: when all 400 are inside the week, the week holds more.
           (count(*) >= 400 AND min(s.posted_at) >= now() - interval '7 days') AS posted_7d_capped,
           -- Roles the board's experience classifier read as early-career
           -- (experience_band = 'entry', the band /jobs?experience=entry serves).
           -- 'unspecified' and NULL count as not early-career, so this can only undercount.
           count(*) FILTER (WHERE s.experience_band = 'entry')::int AS entry_n
      FROM sample s
     GROUP BY s.tok
  ),
  cat AS (
    SELECT DISTINCT ON (s.tok) s.tok, s.category, count(*)::int AS n
      FROM sample s
     WHERE s.category IS NOT NULL AND s.category <> '' AND s.category <> 'other'
     GROUP BY s.tok, s.category
     ORDER BY s.tok, count(*) DESC, s.category
  ),
  flds AS (
    SELECT z.tok, jsonb_agg(jsonb_build_object('category', z.category, 'n', z.n) ORDER BY z.n DESC, z.category) AS v
      FROM (
        SELECT s.tok, s.category, count(*)::int AS n,
               row_number() OVER (PARTITION BY s.tok ORDER BY count(*) DESC, s.category) AS rk
          FROM sample s
         WHERE s.category IS NOT NULL AND s.category <> '' AND s.category <> 'other'
         GROUP BY s.tok, s.category
      ) z
     WHERE z.rk <= 3
     GROUP BY z.tok
  ),
  counted AS (
    SELECT t.tok,
           (SELECT count(*)::int
              FROM public.job_board_postings p
             WHERE p.company_token = t.tok
               AND p.missing_since IS NULL
               AND p.effective_posted >= now() - interval '30 days') AS n
      FROM toks t
     WHERE p_category IS NULL
       AND t.tok = ANY ((COALESCE(p_open_for, '{}'::text[]))[1:24])
  ),
  -- The three most common stated locations, verbatim, leaving out the ones that
  -- name no place (remote, anywhere, multiple or various locations).
  plc AS (
    SELECT z.tok, jsonb_agg(jsonb_build_object('place', z.place, 'n', z.n) ORDER BY z.n DESC, z.place) AS v
      FROM (
        SELECT s.tok, btrim(s.location) AS place, count(*)::int AS n,
               row_number() OVER (PARTITION BY s.tok ORDER BY count(*) DESC, btrim(s.location)) AS rk
          FROM sample s
         WHERE s.location IS NOT NULL AND btrim(s.location) <> ''
           AND s.location !~* '^\s*(remote|anywhere|multiple|various|flexible|virtual|home)\y'
         GROUP BY s.tok, btrim(s.location)
      ) z
     WHERE z.rk <= 3
     GROUP BY z.tok
  ),
  -- Posted pay: the board's most common currency among roles stating an annual
  -- minimum, then the median minimum and the median maximum (the minimum where no
  -- maximum is stated) of those roles, and how many there were.
  payc AS (
    SELECT DISTINCT ON (s.tok) s.tok, s.salary_currency AS cur
      FROM sample s
     WHERE s.salary_min_annual > 0 AND s.salary_currency ~ '^[A-Z]{3}$'
     GROUP BY s.tok, s.salary_currency
     ORDER BY s.tok, count(*) DESC, s.salary_currency
  ),
  payr AS (
    SELECT s.tok, c.cur, count(*)::int AS n,
           round(percentile_cont(0.5) WITHIN GROUP (ORDER BY s.salary_min_annual))::int AS lo,
           round(percentile_cont(0.5) WITHIN GROUP (ORDER BY GREATEST(COALESCE(s.salary_max_annual, s.salary_min_annual), s.salary_min_annual)))::int AS hi
      FROM sample s
      JOIN payc c ON c.tok = s.tok AND c.cur = s.salary_currency
     WHERE s.salary_min_annual > 0
     GROUP BY s.tok, c.cur
  ),
  -- Round 9: the served count on seven days five apart, gated (header).
  tr_end AS (
    SELECT t.tok,
           (SELECT s.snapshot_date
              FROM public.job_board_company_snapshots s
             WHERE s.company_token = t.tok
               AND s.open_roles_served IS NOT NULL
             ORDER BY s.snapshot_date DESC
             LIMIT 1) AS day_end
      FROM toks t
  ),
  tr_win AS (
    SELECT e.tok, e.day_end FROM tr_end e WHERE p_category IS NULL AND e.day_end >= current_date - 1
  ),
  tr_ser AS (
    SELECT w.tok, w.day_end,
           count(*)::int AS days_n,
           array_agg(s.open_roles_served ORDER BY s.snapshot_date)
             FILTER (WHERE (w.day_end - s.snapshot_date) % 5 = 0) AS pts
      FROM tr_win w
      JOIN public.job_board_company_snapshots s
        ON s.company_token = w.tok
       AND s.snapshot_date BETWEEN w.day_end - 30 AND w.day_end
       AND s.open_roles_served IS NOT NULL
     GROUP BY w.tok, w.day_end
  ),
  tr_led AS (
    SELECT w.tok,
           count(*) FILTER (WHERE bs.state = 'ok')::int AS ok_n,
           -- Anything but ok or error, by equality on the writer's vocabulary.
           count(*) FILTER (WHERE bs.state IS DISTINCT FROM 'ok' AND bs.state IS DISTINCT FROM 'error')::int AS bad_n,
           -- The reads that produced the seven counts: day_end - 1, - 6, ..., - 31.
           count(*) FILTER (WHERE bs.state = 'ok'
                              AND (w.day_end - bs.observed_on) BETWEEN 1 AND 31
                              AND (w.day_end - bs.observed_on - 1) % 5 = 0)::int AS sampled_ok_n
      FROM tr_win w
      JOIN public.job_board_board_state bs
        ON bs.company_token = w.tok
       AND bs.observed_on BETWEEN w.day_end - 31 AND w.day_end
     GROUP BY w.tok
  ),
  tr_flo AS (
    SELECT w.tok,
           sum(f.departures_untracked)::int AS untracked_n,
           sum(f.departures_dormant)::int   AS dormant_n,
           sum(f.departures_backdated)::int AS backdated_n,
           sum(f.departures_removed)::int   AS removed_n
      FROM tr_win w
      JOIN public.job_board_company_flow f
        ON f.company_token = w.tok
       AND f.flow_date BETWEEN w.day_end - 30 AND w.day_end
     GROUP BY w.tok
  ),
  trend AS (
    SELECT s.tok, s.day_end, s.pts
      FROM tr_ser s
      JOIN tr_led l ON l.tok = s.tok
      JOIN tr_flo f ON f.tok = s.tok
     WHERE cardinality(s.pts) = 7
       AND s.days_n >= 25
       AND l.sampled_ok_n = 7
       AND l.ok_n >= 25
       AND l.bad_n = 0
       AND f.untracked_n = 0
       AND f.dormant_n = 0
       AND f.backdated_n = 0
       AND f.removed_n < s.pts[1]
       AND (s.pts[7] >= s.pts[1] OR f.removed_n >= s.pts[1] - s.pts[7])
  ),
  ctry AS (
    SELECT z.tok, jsonb_agg(jsonb_build_object('country', z.country, 'n', z.n) ORDER BY z.n DESC, z.country) AS v
      FROM (
        SELECT s.tok, s.country, count(*)::int AS n,
               row_number() OVER (PARTITION BY s.tok ORDER BY count(*) DESC, s.country) AS rk
          FROM sample s
         WHERE s.country IS NOT NULL AND s.country <> ''
         GROUP BY s.tok, s.country
      ) z
     WHERE z.rk <= 3
     GROUP BY z.tok
  )
  SELECT t.tok                                AS company_token,
         COALESCE(a.company, t.name)          AS company,
         t.field_n                            AS field_open_n,
         COALESCE(a.read_n, 0)                AS read_n,
         a.remote_n,
         a.hybrid_n,
         a.onsite_n,
         a.pay_n,
         a.agency,
         c.category                           AS top_category,
         c.n                                  AS top_category_n,
         COALESCE(k.v, '[]'::jsonb)           AS countries,
         now()                                AS read_at,
         COALESCE(g.v, '[]'::jsonb)           AS fields,
         o.n                                  AS open_n,
         CASE WHEN o.tok IS NOT NULL THEN now() END AS open_at,
         COALESCE(l.v, '[]'::jsonb)           AS places,
         a.newest_at,
         a.posted_7d_n,
         a.posted_7d_capped,
         y.cur                                AS pay_currency,
         y.n                                  AS pay_range_n,
         y.lo                                 AS pay_mid_min,
         y.hi                                 AS pay_mid_max,
         a.entry_n,
         tr.day_end                           AS trend_day,
         tr.pts                               AS trend_n
    FROM toks t
    LEFT JOIN agg a  ON a.tok = t.tok
    LEFT JOIN cat c  ON c.tok = t.tok
    LEFT JOIN ctry k ON k.tok = t.tok
    LEFT JOIN flds g ON g.tok = t.tok
    LEFT JOIN counted o ON o.tok = t.tok
    LEFT JOIN plc l  ON l.tok = t.tok
    LEFT JOIN payr y ON y.tok = t.tok
    LEFT JOIN trend tr ON tr.tok = t.tok
   ORDER BY t.field_n DESC NULLS LAST, t.tok
$$;

COMMENT ON FUNCTION public.get_company_directory_facts(text[], text, text[]) IS
  'The /companies directory''s per-board facts (20261227150000). Mode 1 (p_category NULL): the '
  'boards named in p_tokens[1:60]. Mode 2 (p_category a board field slug other than other): the 48 '
  'boards with the most open roles dated in the last 30 days in that field, field_open_n = that '
  'count. Every other figure is read from the board''s NEWEST DATED OPEN ROLES, at most 400 '
  '(read_n): missing_since IS NULL, effective_posted within 30 days, posted_at stated. remote_n, '
  'hybrid_n, onsite_n count work_mode as classified (a role with no mode is in none of them); pay_n '
  'counts salary IS NOT NULL; agency = any read role carries the staffing flag; top_category is the '
  'most common field other than other and fields the three most common; countries the three most '
  'common, with counts; read_at = now(); open_n/open_at, only for boards in p_open_for[1:24], the '
  'board''s open roles counted now under the serving predicate (missing_since IS NULL, '
  'effective_posted within 30 days), NULL otherwise. places = the three most common stated '
  'locations (none that name no place); newest_at = the newest stated posted_at read; posted_7d_n = '
  'read roles posted in the last 7 days, posted_7d_capped when all 400 read are inside the week; '
  'pay_* = among read roles stating an annual minimum in the most common currency, how many, and the '
  'median minimum and median maximum. entry_n = read roles whose experience_band is entry (our '
  'classification: stated years, else title words, else the ATS level; unspecified counts as not entry, so it undercounts). '
  'trend_day/trend_n = the board''s served open roles (open_roles_served) on trend_day - 30, - 25, ..., trend_day, '
  'oldest first; trend_day is its newest served snapshot, yesterday or today; mode 1 only. NULL unless all seven days '
  'and 25 of the 31 are counted; over [trend_day - 31, trend_day] the seven producing reads are ok, 25 of 32 days are '
  'ok and none is other than ok or error; the flow ledger has rows, no untracked, dormant or backdated departures, '
  'fewer removed departures than the first count, and a fall no larger than the removed departures. showcase_excluded boards answer nothing. Aggregates only; anon-callable.';

REVOKE ALL ON FUNCTION public.get_company_directory_facts(text[], text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_company_directory_facts(text[], text, text[]) TO anon, authenticated, service_role;

-- The census, re-issued whole with the directory reader in its anon allowlist.
CREATE OR REPLACE FUNCTION public.client_callable_census()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $census$
  WITH lists AS (
    SELECT
      ARRAY[
        'public.agent_cancel_pending(bigint)',
        'public.agent_confirmation_gaps(integer)',
        'public.agent_employer_in_cooldown(uuid,text,integer)',
        'public.agent_fill_gaps(integer)',
        'public.agent_sent_today(uuid)',
        'public.board_serving_count()',
        'public.build_missing_since_index_oneshot()',
        'public.build_sitemap_day_index_oneshot()',
        'public.check_user_health(text)',
        'public.cleanup_expired_cache()',
        'public.compare_cohorts(text,text,text,integer)',
        'public.detect_user_error_spikes(integer,integer,integer)',
        'public.email_delivery_health(integer)',
        'public.get_affiliate_stats_by_date(text,date,date)',
        'public.get_ai_generation_metrics_hourly(integer)',
        'public.get_ai_quality_stats(integer)',
        'public.get_apply_hosts()',
        'public.get_cached_response(text,text)',
        'public.get_category_fill_speed(integer,integer)',
        'public.get_checkout_funnel(integer)',
        'public.get_closure_population()',
        'public.get_db_size_stats()',
        'public.get_delivery_health(integer)',
        'public.get_email_health(integer)',
        'public.get_email_metrics_hourly(integer)',
        'public.get_employer_benchmarks(integer,integer,integer)',
        'public.get_error_diagnostics(integer)',
        'public.get_function_error_rates(integer)',
        'public.get_geo_latency_stats(integer)',
        'public.get_industry_detection_breakdown(integer)',
        'public.get_industry_detection_recent(integer)',
        'public.get_industry_detection_stats(integer)',
        'public.get_job_board_facets_cached()',
        'public.get_newest_companies(integer)',
        'public.get_parse_failure_stats(integer)',
        'public.get_payment_health(integer)',
        'public.get_rate_limit_stats(integer)',
        'public.get_repost_churn_companies(integer)',
        'public.get_scan_metrics_hourly(integer)',
        'public.get_size_segment_companies(text,integer,integer)',
        'public.get_stale_board_count()',
        'public.get_stalest_boards(integer,integer,text[])',
        'public.get_trending_companies(integer)',
        'public.get_user_score_trend(text)',
        'public.get_visitor_error_history(text)',
        'public.get_webhook_health(integer)',
        'public.get_webhook_metrics_hourly(integer)',
        'public.log_alert_sent(text,text,numeric,numeric,text,boolean)',
        'public.log_industry_detection(integer,text,text,text,text,text,text,integer,text[],text,text,text,text,boolean,boolean,jsonb,integer,text[],integer,boolean)',
        'public.log_parse_failure(text,text,text,integer,text,jsonb)',
        'public.product_delivery_health(integer)',
        'public.save_free_scan_lead(text,text,integer)',
        'public.should_generate_weekly_report()',
        'public.should_send_alert(text,text,integer)',
        'public.store_cached_response(text,text,jsonb,integer)',
        'public.store_temp_resume(text,text)'
      ]::text[] AS closed,
      ARRAY[
        'public.agent_sender_public_status()',
        'public.delete_analysis_by_share_id(text)',
        'public.get_actively_hiring_companies(integer)',
        'public.get_affiliate_clicks(text,integer)',
        'public.get_affiliate_dashboard(text)',
        'public.get_analysis_by_share_id(text)',
        'public.get_audit_result()',
        'public.get_board_anon_hourly(integer)',
        'public.get_board_anon_networks(integer,integer)',
        'public.get_board_flow(integer)',
        'public.get_board_vendor_counts()',
        'public.get_company_claim_status(text)',
        'public.get_company_directory_facts(text[],text,text[])',
        'public.get_company_fill_curve(text[])',
        'public.get_company_financials(text)',
        'public.get_company_growth(text[])',
        'public.get_company_hiring_health(text[])',
        'public.get_company_intel(text)',
        'public.get_company_suggest(text)',
        'public.get_country_facet()',
        'public.get_cron_health(integer)',
        'public.get_employer_layoff_filings(text[])',
        'public.get_employer_layoff_filings_all(text)',
        'public.get_employer_lca_wages(text[],text,text)',
        'public.get_employer_perks(text)',
        'public.get_entry_level_companies(integer)',
        'public.get_entry_level_stats()',
        'public.get_explore_cache()',
        'public.get_funnel_cohort_stats(text,integer)',
        'public.get_ghost_job_index_stats()',
        'public.get_hiring_trends()',
        'public.get_industry_correction_stats(integer)',
        'public.get_industry_score_benchmark(text,integer,integer,integer)',
        'public.get_job_board_facets()',
        'public.get_layoff_partition()',
        'public.get_lca_load_state()',
        'public.get_ontario_posting_disclosures(text)',
        'public.get_public_scan_insights()',
        'public.get_real_score_distribution(text)',
        'public.get_salary_benchmarks()',
        'public.get_scan_geo_stats(integer)',
        'public.get_scan_health_status()',
        'public.get_scan_success_rate(integer,text)',
        'public.get_scan_totals()',
        'public.get_similar_companies(text,integer)',
        'public.get_stats_cache()',
        'public.get_takedowns_today()',
        'public.get_temp_resume(text)',
        'public.get_today_scan_count()',
        'public.get_transparency_cache()',
        'public.get_trending_categories(integer)',
        'public.log_error_telemetry(text,text,text,integer,text,jsonb)',
        'public.log_industry_correction(text,text,text,text)',
        'public.log_industry_correction(text,text,text,text,integer,text[],text,text,text)',
        'public.log_seniority_correction(text,text,text,text,integer,text)',
        'public.login_affiliate(text,text)',
        'public.logout_affiliate(text)',
        'public.record_scan_feedback(text,boolean,text,integer,boolean,integer,text)',
        'public.record_scan_outcome(text,text,text)',
        'public.register_affiliate(text,text)',
        'public.store_temp_resume(text,text,text)',
        'public.track_affiliate_click(text,text,text,text)'
      ]::text[] AS allow_anon,
      ARRAY[
        'public.agent_sender_online(integer)',
        'public.get_application_lifecycle(text[])'
      ]::text[] AS allow_auth,
      ARRAY[
        'public.get_scan_credits(text)',
        'public.use_scan_credit(text)'
      ]::text[] AS elsewhere,
      ARRAY[
        'public.job_board_verifications',
        'public.job_board_closure_rollup',
        'public.error_telemetry',
        'public.industry_detection_metrics',
        'public.client_write_budget',
        'public.seniority_corrections'
      ]::text[] AS closed_tables
  ),
  listed AS (
    SELECT array_remove(ARRAY(
      SELECT to_regprocedure(x)::oid
      FROM lists, unnest(lists.closed || lists.allow_anon || lists.allow_auth || lists.elsewhere) AS x
    ), NULL) AS oids
  ),
  definers AS (
    SELECT p.oid,
           has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_x,
           has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_x
    FROM pg_proc p
    JOIN pg_namespace ns ON ns.oid = p.pronamespace
    WHERE ns.nspname = 'public'
      AND p.prosecdef
      AND p.prorettype <> 'trigger'::regtype
  ),
  closed_state AS (
    SELECT x AS sig, to_regprocedure(x) AS f
    FROM lists, unnest(lists.closed) AS x
  ),
  allowed_state AS (
    SELECT x AS sig, to_regprocedure(x) AS f, true AS for_anon
    FROM lists, unnest(lists.allow_anon) AS x
    UNION ALL
    SELECT x, to_regprocedure(x), false
    FROM lists, unnest(lists.allow_auth) AS x
  )
  SELECT jsonb_build_object(
    'definers', (SELECT count(*) FROM definers),
    'client_callable', (SELECT count(*) FROM definers WHERE anon_x OR auth_x),
    'unlisted_client_callable', (SELECT count(*) FROM definers, listed
                                 WHERE (anon_x OR auth_x) AND NOT (definers.oid = ANY (listed.oids))),
    'closed', (SELECT count(*) FROM closed_state),
    'closed_missing', (SELECT count(*) FROM closed_state WHERE f IS NULL),
    'closed_still_callable', (SELECT COALESCE(jsonb_agg(sig ORDER BY sig), '[]'::jsonb) FROM closed_state
                              WHERE f IS NOT NULL
                                AND (has_function_privilege('anon', f, 'EXECUTE')
                                     OR has_function_privilege('authenticated', f, 'EXECUTE'))),
    'allowlisted', (SELECT count(*) FROM allowed_state),
    'allowlisted_not_callable', (SELECT COALESCE(jsonb_agg(sig ORDER BY sig), '[]'::jsonb) FROM allowed_state
                                 WHERE f IS NULL
                                    OR NOT has_function_privilege('authenticated', f, 'EXECUTE')
                                    OR (for_anon AND NOT has_function_privilege('anon', f, 'EXECUTE'))),
    'signed_in_only_open_to_anon', (SELECT COALESCE(jsonb_agg(sig ORDER BY sig), '[]'::jsonb) FROM allowed_state
                                    WHERE f IS NOT NULL AND NOT for_anon
                                      AND has_function_privilege('anon', f, 'EXECUTE')),
    'request_address_source', (SELECT CASE
                                 WHEN NULLIF(btrim(h.v ->> 'cf-connecting-ip'), '') IS NOT NULL THEN 'cf'
                                 WHEN NULLIF(btrim(h.v ->> 'x-forwarded-for'), '') IS NOT NULL THEN 'xff'
                                 ELSE 'none' END
                               FROM (SELECT NULLIF(current_setting('request.headers', true), '')::json AS v) h),
    'closed_tables_still_open', (SELECT COALESCE(jsonb_agg(t ORDER BY t), '[]'::jsonb) FROM lists, unnest(lists.closed_tables) AS t
                                 WHERE to_regclass(t) IS NULL
                                    OR has_table_privilege('anon', to_regclass(t), 'SELECT, INSERT, UPDATE, DELETE')
                                    OR has_table_privilege('authenticated', to_regclass(t), 'SELECT, INSERT, UPDATE, DELETE'))
  )
$census$;

REVOKE ALL ON FUNCTION public.client_callable_census() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.client_callable_census() TO anon, authenticated, service_role;

-- The end state, read back.
DO $verify$
DECLARE
  f      regprocedure := to_regprocedure('public.get_company_directory_facts(text[],text,text[])');
  census text;
  cfg    text[];
BEGIN
  IF f IS NULL THEN
    RAISE EXCEPTION '20261227150000: get_company_directory_facts(text[], text, text[]) is missing';
  END IF;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
       WHERE n.nspname = 'public' AND p.proname = 'get_company_directory_facts') <> 1 THEN
    RAISE EXCEPTION '20261227150000: more than one get_company_directory_facts signature exists';
  END IF;
  IF NOT (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = f) THEN
    RAISE EXCEPTION '20261227150000: get_company_directory_facts is not SECURITY DEFINER';
  END IF;
  IF (SELECT p.provolatile FROM pg_proc p WHERE p.oid = f) <> 's' THEN
    RAISE EXCEPTION '20261227150000: get_company_directory_facts is not STABLE';
  END IF;
  SELECT p.proconfig INTO cfg FROM pg_proc p WHERE p.oid = f;
  IF NOT ('search_path=public' = ANY (cfg)) OR NOT ('statement_timeout=8s' = ANY (cfg)) THEN
    RAISE EXCEPTION '20261227150000: get_company_directory_facts lost its search_path or statement_timeout: %', cfg;
  END IF;
  IF NOT has_function_privilege('anon', f, 'EXECUTE')
     OR NOT has_function_privilege('authenticated', f, 'EXECUTE')
     OR NOT has_function_privilege('service_role', f, 'EXECUTE') THEN
    RAISE EXCEPTION '20261227150000: a role the directory needs cannot execute get_company_directory_facts';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(p.proacl) a WHERE p.oid = f AND a.grantee = 0) THEN
    RAISE EXCEPTION '20261227150000: get_company_directory_facts is granted to PUBLIC';
  END IF;
  SELECT p.prosrc INTO census FROM pg_proc p WHERE p.oid = 'public.client_callable_census()'::regprocedure;
  IF position('public.get_company_directory_facts(text[],text,text[])' IN census) = 0 THEN
    RAISE EXCEPTION '20261227150000: the census does not list get_company_directory_facts';
  END IF;
  IF position('get_category_fill_curve' IN census) > 0 THEN
    RAISE EXCEPTION '20261227150000: the census re-issue brought back get_category_fill_curve';
  END IF;
  IF (public.client_callable_census() -> 'allowlisted_not_callable') ? 'public.get_company_directory_facts(text[],text,text[])' THEN
    RAISE EXCEPTION '20261227150000: the census reports get_company_directory_facts as allowlisted but not callable';
  END IF;
END $verify$;

NOTIFY pgrst, 'reload schema';

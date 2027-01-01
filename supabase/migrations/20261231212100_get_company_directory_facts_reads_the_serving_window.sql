-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_COMPANY_DIRECTORY_FACTS READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_company_directory_facts, one of the readers behind the company pages, the directory, the outlook, the perks, the actively-hiring list and the nightly company snapshots.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20261227150000_the_company_directory_reads_what_each_boards_newest_roles_say.sql, with only its 4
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
    RAISE EXCEPTION '20261231212100: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_company_directory_facts(text[], text, text[])'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231212100: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231212100', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_company_directory_facts(text[], text, text[])', '20261227150000', '41128284e95bf952938728daeceec6b6', '9ef5ce3be185bdecd3e7bea87fac8a76')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231212100: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_company_directory_facts: from 20261227150000_the_company_directory_reads_what_each_boards_newest_roles_say.sql, 4 serving site(s).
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
       AND c.effective_posted >= now() - public.serving_window_days() * interval '1 day'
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
          AND p.posted_at >= now() - public.serving_window_days() * interval '1 day'
          AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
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
               AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day') AS n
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

REVOKE ALL ON FUNCTION public.get_company_directory_facts(text[], text, text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_company_directory_facts(text[], text, text[]) TO anon, authenticated, service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231212100: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_company_directory_facts(text[], text, text[])', 4, true, true, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231212100: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231212100: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231212100: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231212100: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231212100: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231212100', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231212100: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231212100', '', false);
END
$end$;

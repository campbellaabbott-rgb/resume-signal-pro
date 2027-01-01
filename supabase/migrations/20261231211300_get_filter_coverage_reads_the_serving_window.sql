-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_FILTER_COVERAGE READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_filter_coverage, one of the readers behind the headline and facet counts, the filter coverage, the apply-host list, the meaning-match rescue tier and the posting check.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20260927041903_the_catalogue_stops_forbidding_what_the_board_now_does.sql, with only its 1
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
    RAISE EXCEPTION '20261231211300: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_filter_coverage()'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231211300: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231211300', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_filter_coverage()', '20260927041903', 'bc81cedc599a88aca3366b557fcccc8f', '85244d00ca605d3ece4201b229e3531e')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231211300: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_filter_coverage: from 20260927041903_the_catalogue_stops_forbidding_what_the_board_now_does.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.get_filter_coverage()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '45s'
AS $$
  SELECT jsonb_build_object(
    -- THE DENOMINATOR FOR EVERY FRACTION BELOW: postings the board will
    -- actually serve, which is the two predicates buildQuery applies --
    -- present on the feed, and inside the 30-day freshness window. Counting a
    -- numerator over one population and dividing by another is the defect the
    -- caller's own comment records (published fractions ran 1.5-3% high).
    'open',           count(*),
    -- THE PAY-FLOOR POPULATION. salary_rank_usd is a parsed figure in a
    -- currency we identified, and it is the ONLY column a pay floor, a pay
    -- ceiling or the pay ORDER can compare against. A chip that offers "$80k+"
    -- must quote this fraction; quoting either wider pay figure beside it
    -- overstates the control's reach.
    'salaryFloor',    count(*) FILTER (WHERE salary_rank_usd IS NOT NULL),
    -- Work mode as the employer or vendor STATED it. NULL is "did not say",
    -- never "onsite" -- so an onsite chip is bounded by this and a remote chip
    -- (bound to the always-populated `remote` boolean) is not.
    'workMode',       count(*) FILTER (WHERE work_mode IS NOT NULL),
    -- 'unspecified' is a stated value meaning nothing was stated, so it is
    -- excluded here exactly as the band filter excludes it.
    'experience',     count(*) FILTER (WHERE experience_band IS NOT NULL AND experience_band <> 'unspecified'),
    'country',        count(*) FILTER (WHERE country IS NOT NULL),
    'payBasis',       count(*) FILTER (WHERE salary_period IS NOT NULL),
    -- "WE PARSED AN ANNUALISED FIGURE." The middle of the three pay columns.
    -- Until 2026-09-27 this was what the states-pay filter bound, and this key
    -- keeps its name for the bundles that still read it; from that date NO
    -- FILTER BINDS IT. It is now the click rollup's disclosure question ("did we
    -- hold a comparable yearly amount for the row a searcher clicked") and the
    -- honest denominator for a statement about our own parse rate. Wider than
    -- salaryFloor: a figure in a currency the rate table cannot convert lands
    -- here and not there -- 42 rows apart board-wide, 2026-09-27T02:07:00Z.
    'hasStatedPay',   count(*) FILTER (WHERE salary_min_annual IS NOT NULL),
    'maxYears',       count(*) FILTER (WHERE min_years IS NOT NULL),
    'department',     count(*) FILTER (WHERE department IS NOT NULL),
    'employmentType', count(*) FILTER (WHERE employment_type IS NOT NULL),
    -- "THE EMPLOYER PUT A FIGURE IN THE PAY FIELD", parsed or not. The widest of
    -- the three pay columns, the one the employer-transparency surfaces count
    -- (get_explore_denominators' pay_n/postings_pay_n, get_transparent_employers'
    -- 80% gate) -- AND, since 2026-09-27, the column the states-pay FILTER binds
    -- and therefore the share a states-pay control must quote. The sentence that
    -- stood here said no filter binds this column and that it must never be
    -- quoted beside a pay control; both were true when written and are now the
    -- opposite of what ships, which is why this file exists. A pay FLOOR or
    -- CEILING still must quote salaryFloor and not this.
    'salaryText',     count(*) FILTER (WHERE salary IS NOT NULL),
    -- THE POSTED-THIS-WEEK POPULATION. maxAgeDays and postedAfter bind
    -- posted_at -- the EMPLOYER'S stated date -- never effective_posted, which
    -- coalesces our own last_seen and would answer "we found this recently".
    -- An undated posting can therefore never match a freshness chip, however
    -- new it is, and a chip that does not publish this fraction is silently
    -- hiding every posting whose age nobody knows.
    'dated',          count(*) FILTER (WHERE posted_at IS NOT NULL),
    -- THE FUNCTION TESTING ITS OWN STORY. The three pay columns are documented
    -- as nesting; if they stop nesting, the documentation is wrong and every
    -- sentence built on it is wrong with it. Published, not raised: an hourly
    -- cron that dies on a surprise publishes nothing. It is a comparison of
    -- COUNTS and proves nothing about any individual row -- see the key below,
    -- which is the per-row question.
    'nesting_holds',
      count(*) FILTER (WHERE salary IS NOT NULL)
        >= count(*) FILTER (WHERE salary_min_annual IS NOT NULL)
      AND count(*) FILTER (WHERE salary_min_annual IS NOT NULL)
        >= count(*) FILTER (WHERE salary_rank_usd IS NOT NULL),
    -- NEW. THE PER-ROW INVARIANT THE STATES-PAY WIDENING RESTS ON, as a count
    -- that is zero when the invariant holds. A row with an annualised figure and
    -- no employer text behind it is a row the widened predicate DROPS although
    -- the retired one admitted it, i.e. the one way that widening could narrow
    -- something. The count nesting above cannot see such rows while the text
    -- column stays the larger of the two, which is why this is separate.
    'annual_without_text',
      count(*) FILTER (WHERE salary IS NULL AND salary_min_annual IS NOT NULL),
    -- PROVENANCE. A coverage figure with no date is what turns a measurement
    -- into a claim -- the exact failure that let "~4%" survive in a comment for
    -- months after it stopped being true.
    'at',             now(),
    'window_days',    30
  )
  FROM public.job_board_postings
  WHERE missing_since IS NULL
    AND effective_posted >= now() - public.serving_window_days() * interval '1 day';
$$;

REVOKE ALL ON FUNCTION public.get_filter_coverage() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_filter_coverage() TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231211300: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_filter_coverage()', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231211300: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231211300: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231211300: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231211300: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231211300: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231211300', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231211300: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231211300', '', false);
END
$end$;

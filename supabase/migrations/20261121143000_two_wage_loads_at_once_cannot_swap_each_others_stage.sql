-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none (reviewed 2026-11-21, bug round of 2026-11-19, lane db-guards, S10-124).
--
-- TWO WAGE LOADS AT ONCE CANNOT SWAP EACH OTHER'S STAGE (bug round of
-- 2026-11-19, lane db-guards: S10-124).
--
-- WHAT WAS WRONG. oflc_lca_wages_load (20260926143012, the live
-- definition) stages each chunk of a run under its run stamp and, on the
-- run's last chunk, replaces public.oflc_lca_wages from that stage and then
-- deletes every stage row stamped AT OR BEFORE its own. Two loads that
-- overlap (two POSTs of layoff-filings' wage action, which nothing
-- schedules) therefore broke the property the stage exists for: the newer
-- run's swap wiped the older run's chunks while that run was still
-- sending, and the older run's own last chunk then swapped in only the
-- chunks it staged after that, so the H-1B wage cells a seeker reads
-- became part of a period served as the whole of it. Nothing held two
-- swaps apart either, and nothing checked the size of what was swapped in.
--
-- WHAT THIS CHANGES.
--   * One call at a time: every call takes a transaction-level advisory
--     lock first, so a stage write and a swap, or two swaps, never run
--     together.
--   * A swap clears its OWN run's stage, and the stage of any run that has
--     staged nothing for an hour (a run that died; every chunk of a live
--     run is posted by one invocation of the function, seconds apart). An
--     interrupted run's rows are still cleared by a later load, with no
--     hand cleanup, and a run in flight keeps its chunks.
--   * A swap whose stage holds under half the cells the live table serves
--     for the SAME fiscal year is refused, and the live period stays whole.
--     The Department's file is cumulative year to date, so within one
--     fiscal year a new file only grows: a stage that small lost chunks.
--     The first file of a new fiscal year carries a quarter's filings
--     against the previous year's four and is far smaller by nature, so a
--     swap across a year is never held to the floor; a run or a live table
--     with no coverage dates is not either (neither can be placed in a
--     year). The fiscal year is the one coverage_to falls in (October to
--     September).
-- The signature, the return shape, the empty-stage refusal, the required
-- run stamp and the predicate every delete carries (20260926143012) are
-- unchanged, so layoff-filings and lca-cells.ts change nothing.
--
-- SECURITY INVOKER with a fixed search_path: only the service role calls it,
-- and the service role holds SELECT, INSERT, UPDATE and DELETE on both
-- tables (20260923114532, 20260925150412). CREATE OR REPLACE keeps the
-- function's grants, so today's grantees stay as the catalogue holds them;
-- it is revoked from PUBLIC, anon and authenticated by name and granted to
-- the service role, as 20260925150412 left it.
--
-- Depends on: oflc_lca_wages (20260923114532), its coverage columns
-- (20260925150221), oflc_lca_wages_stage (20260925150412). Safe to re-run.
-- Verify: src/test/an-overlapping-wage-load-is-refused-not-swapped.test.ts
-- (pglite); the DO block below checks the catalogue and runs two
-- overlapping loads and a short one inside a block it undoes.

SET LOCAL statement_timeout = '5min';

CREATE OR REPLACE FUNCTION public.oflc_lca_wages_load(
  p_rows           jsonb,
  p_run_started_at timestamptz,
  p_prune          boolean DEFAULT false
)
RETURNS TABLE (lo_upserted int, lo_pruned int, lo_total int, lo_tokens int)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
SET statement_timeout = '5min'
AS $$
DECLARE
  v_upserted  int := 0;
  v_pruned    int := 0;
  v_total     int := 0;
  v_tokens    int := 0;
  v_staged    int := 0;
  v_live      int := 0;
  v_staged_to date;
  v_live_to   date;
BEGIN
  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'oflc_lca_wages_load expects a JSON array of wage cells';
  END IF;
  IF p_run_started_at IS NULL THEN
    RAISE EXCEPTION 'oflc_lca_wages_load needs the run stamp every chunk of this run shares; a null stamp would swap in the last chunk alone';
  END IF;

  -- One call at a time, whichever run it belongs to.
  PERFORM pg_advisory_xact_lock(hashtext('public.oflc_lca_wages_load'));

  INSERT INTO public.oflc_lca_wages_stage AS s (
    run_started_at, company_token, soc_code, worksite_state, soc_title,
    wage_low_annual, wage_high_annual, wage_median_annual, filings_n,
    source_file, source_url, fiscal_quarter, published_on, coverage_from, coverage_to
  )
  SELECT DISTINCT ON (e.value->>'company_token', e.value->>'soc_code', e.value->>'worksite_state')
         p_run_started_at,
         e.value->>'company_token',
         e.value->>'soc_code',
         upper(e.value->>'worksite_state'),
         NULLIF(btrim(COALESCE(e.value->>'soc_title', '')), ''),
         (e.value->>'wage_low_annual')::numeric,
         (e.value->>'wage_high_annual')::numeric,
         (e.value->>'wage_median_annual')::numeric,
         (e.value->>'filings_n')::int,
         e.value->>'source_file',
         e.value->>'source_url',
         e.value->>'fiscal_quarter',
         (e.value->>'published_on')::date,
         (NULLIF(btrim(COALESCE(e.value->>'coverage_from', '')), ''))::date,
         (NULLIF(btrim(COALESCE(e.value->>'coverage_to', '')), ''))::date
  FROM jsonb_array_elements(p_rows) AS e(value)
  WHERE NULLIF(btrim(COALESCE(e.value->>'company_token', '')), '') IS NOT NULL
    AND NULLIF(btrim(COALESCE(e.value->>'soc_code', '')), '') IS NOT NULL
    AND NULLIF(btrim(COALESCE(e.value->>'worksite_state', '')), '') IS NOT NULL
  ON CONFLICT (run_started_at, company_token, soc_code, worksite_state) DO UPDATE SET
    soc_title          = EXCLUDED.soc_title,
    wage_low_annual    = EXCLUDED.wage_low_annual,
    wage_high_annual   = EXCLUDED.wage_high_annual,
    wage_median_annual = EXCLUDED.wage_median_annual,
    filings_n          = EXCLUDED.filings_n,
    source_file        = EXCLUDED.source_file,
    source_url         = EXCLUDED.source_url,
    fiscal_quarter     = EXCLUDED.fiscal_quarter,
    published_on       = EXCLUDED.published_on,
    coverage_from      = EXCLUDED.coverage_from,
    coverage_to        = EXCLUDED.coverage_to,
    staged_at          = now();
  GET DIAGNOSTICS v_upserted = ROW_COUNT;

  IF p_prune THEN
    SELECT count(*)::int, max(s.coverage_to)
      INTO v_staged, v_staged_to
      FROM public.oflc_lca_wages_stage s
     WHERE s.run_started_at = p_run_started_at;
    IF v_staged = 0 THEN
      RAISE EXCEPTION 'oflc_lca_wages_load was asked to complete a run that staged no rows; that is a request to delete the period and put nothing in its place';
    END IF;

    SELECT count(*)::int, max(w.coverage_to)
      INTO v_live, v_live_to
      FROM public.oflc_lca_wages w;
    IF v_staged * 2 < v_live
       AND v_staged_to IS NOT NULL AND v_live_to IS NOT NULL
       AND extract(year FROM v_staged_to + interval '3 months') = extract(year FROM v_live_to + interval '3 months') THEN
      RAISE EXCEPTION 'oflc_lca_wages_load refuses to swap % staged cells over the % served for the same fiscal year (FY%): a year-to-date file only grows within its year, so this run lost chunks; the served period is unchanged (run %)',
        v_staged, v_live, extract(year FROM v_live_to + interval '3 months'), p_run_started_at;
    END IF;

    DELETE FROM public.oflc_lca_wages WHERE loaded_at IS DISTINCT FROM p_run_started_at;
    GET DIAGNOSTICS v_pruned = ROW_COUNT;

    INSERT INTO public.oflc_lca_wages (
      company_token, soc_code, worksite_state, soc_title,
      wage_low_annual, wage_high_annual, wage_median_annual, filings_n,
      source_file, source_url, fiscal_quarter, published_on, coverage_from, coverage_to, loaded_at
    )
    SELECT s.company_token, s.soc_code, s.worksite_state, s.soc_title,
           s.wage_low_annual, s.wage_high_annual, s.wage_median_annual, s.filings_n,
           s.source_file, s.source_url, s.fiscal_quarter, s.published_on, s.coverage_from, s.coverage_to,
           p_run_started_at
      FROM public.oflc_lca_wages_stage s
     WHERE s.run_started_at = p_run_started_at;

    -- This run's stage, and the stage of any run that stopped staging an
    -- hour ago or more. A run still sending keeps its chunks.
    DELETE FROM public.oflc_lca_wages_stage s WHERE s.run_started_at = p_run_started_at;
    DELETE FROM public.oflc_lca_wages_stage s
     WHERE s.run_started_at IN (
       SELECT t.run_started_at
         FROM public.oflc_lca_wages_stage t
        GROUP BY t.run_started_at
       HAVING max(t.staged_at) < now() - interval '1 hour');
  END IF;

  SELECT count(*)::int, count(DISTINCT w.company_token)::int
    INTO v_total, v_tokens
    FROM public.oflc_lca_wages w;
  RETURN QUERY SELECT v_upserted, v_pruned, v_total, v_tokens;
END;
$$;

COMMENT ON FUNCTION public.oflc_lca_wages_load(jsonb, timestamptz, boolean) IS
  'Stages certified LCA wage cells under one run stamp and, on the call that passes p_prune, replaces '
  'public.oflc_lca_wages from that stage in a single transaction. One call at a time (an advisory lock). A swap '
  'clears its own run''s stage and the stage of runs that stopped staging an hour ago, never a run still sending. '
  'A completing call whose stage is empty, or holds under half the cells served for the same fiscal year, is '
  'refused and the served period stays whole. The run stamp is required. lo_upserted counts rows staged by this '
  'call; lo_total and lo_tokens describe the live table after it. service_role only. 20260925150412, '
  '20260926143012, 20261121143000 (S10-124).';

REVOKE ALL ON FUNCTION public.oflc_lca_wages_load(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.oflc_lca_wages_load(jsonb, timestamptz, boolean) TO service_role;

-- ── self-check: the catalogue ───────────────────────────────────────────────
DO $check$
DECLARE
  v_fn oid := to_regprocedure('public.oflc_lca_wages_load(jsonb,timestamptz,boolean)');
  v_n integer;
  v_src text;
  v_t text;
  v_priv text;
BEGIN
  SELECT count(*) INTO v_n
    FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
   WHERE ns.nspname = 'public' AND p.proname = 'oflc_lca_wages_load';
  IF v_fn IS NULL OR v_n <> 1 THEN
    RAISE EXCEPTION 'self-check: oflc_lca_wages_load has % overloads (want exactly the three-argument one)', v_n;
  END IF;
  IF (SELECT prosecdef FROM pg_proc WHERE oid = v_fn) THEN
    RAISE EXCEPTION 'self-check: oflc_lca_wages_load is SECURITY DEFINER, want INVOKER';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p, unnest(coalesce(p.proconfig, '{}'::text[])) c
                  WHERE p.oid = v_fn AND c = 'search_path=public') THEN
    RAISE EXCEPTION 'self-check: oflc_lca_wages_load has no fixed search_path';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
              WHERE p.oid = v_fn AND a.grantee = 0 AND a.privilege_type = 'EXECUTE')
     OR has_function_privilege('anon', v_fn, 'EXECUTE')
     OR has_function_privilege('authenticated', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: oflc_lca_wages_load is executable by PUBLIC or a client role';
  END IF;
  IF NOT has_function_privilege('service_role', v_fn, 'EXECUTE') THEN
    RAISE EXCEPTION 'self-check: service_role cannot execute oflc_lca_wages_load';
  END IF;
  -- An INVOKER writes as its caller.
  FOREACH v_t IN ARRAY ARRAY['public.oflc_lca_wages', 'public.oflc_lca_wages_stage'] LOOP
    FOREACH v_priv IN ARRAY ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE'] LOOP
      IF NOT has_table_privilege('service_role', v_t, v_priv) THEN
        RAISE EXCEPTION 'self-check: service_role lacks % on %', v_priv, v_t;
      END IF;
    END LOOP;
  END LOOP;
  SELECT p.prosrc INTO v_src FROM pg_proc p WHERE p.oid = v_fn;
  IF position('pg_advisory_xact_lock' IN v_src) = 0 THEN
    RAISE EXCEPTION 'self-check: oflc_lca_wages_load takes no lock';
  END IF;
  IF v_src ~ 'run_started_at\s*<=\s*p_run_started_at' THEN
    RAISE EXCEPTION 'self-check: oflc_lca_wages_load still clears every stage at or before its own';
  END IF;
END
$check$;

-- ── self-check, exercised ───────────────────────────────────────────────────
-- Inside a block that always ends by raising RB000, so the served period and
-- the stage are exactly as they were: run A stages one chunk; run B, newer,
-- stages three cells and swaps; A's chunk is still staged and a lock was
-- held; then run C, of B's fiscal year, tries to swap one cell over B's
-- three and is refused, and B's three are still served. The cells name a
-- fiscal year (FY2001) no real load carries and boards that do not exist.
DO $exercise$
DECLARE
  v_a constant timestamptz := clock_timestamp() - interval '2 minutes';
  v_b constant timestamptz := clock_timestamp() - interval '1 minute';
  v_c constant timestamptz := clock_timestamp();
  v_locks integer;
  v_left integer;
  v_live integer;
  v_refused boolean := false;
  v_cell constant jsonb := jsonb_build_object(
    'soc_code', '15-1252', 'worksite_state', 'CA', 'soc_title', 'Software Developers',
    'wage_low_annual', 100000, 'wage_high_annual', 120000, 'wage_median_annual', 110000, 'filings_n', 5,
    'source_file', 'LCA_Disclosure_Data_FY2001_Q3.xlsx', 'source_url', 'https://www.dol.gov/media/LCA_Disclosure_Data_FY2001_Q3.xlsx',
    'fiscal_quarter', 'FY2001 Q1-Q3', 'published_on', '2001-08-07', 'coverage_from', '2000-10-01', 'coverage_to', '2001-06-30');
BEGIN
  BEGIN
    PERFORM public.oflc_lca_wages_load(jsonb_build_array(v_cell || '{"company_token":"rb-self-check-a"}'), v_a, false);
    PERFORM public.oflc_lca_wages_load(jsonb_build_array(
      v_cell || '{"company_token":"rb-self-check-b1"}',
      v_cell || '{"company_token":"rb-self-check-b2"}',
      v_cell || '{"company_token":"rb-self-check-b3"}'), v_b, true);

    SELECT count(*)::int INTO v_locks FROM pg_locks WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND granted;
    IF v_locks = 0 THEN
      RAISE EXCEPTION 'self-check: a load ran and held no advisory lock';
    END IF;
    SELECT count(*)::int INTO v_left FROM public.oflc_lca_wages_stage WHERE run_started_at = v_a;
    IF v_left <> 1 THEN
      RAISE EXCEPTION 'self-check: a newer run''s swap left % of the older run''s 1 staged cell', v_left;
    END IF;
    SELECT count(*)::int INTO v_live FROM public.oflc_lca_wages;
    IF v_live <> 3 OR EXISTS (SELECT 1 FROM public.oflc_lca_wages WHERE loaded_at IS DISTINCT FROM v_b) THEN
      RAISE EXCEPTION 'self-check: the swap serves % cells, not run B''s 3 alone', v_live;
    END IF;
    IF EXISTS (SELECT 1 FROM public.oflc_lca_wages_stage WHERE run_started_at = v_b) THEN
      RAISE EXCEPTION 'self-check: the swap left its own run''s stage behind';
    END IF;

    BEGIN
      PERFORM public.oflc_lca_wages_load(jsonb_build_array(v_cell || '{"company_token":"rb-self-check-c"}'), v_c, true);
    EXCEPTION WHEN raise_exception THEN
      v_refused := SQLERRM LIKE '%refuses to swap%';
    END;
    IF NOT v_refused THEN
      RAISE EXCEPTION 'self-check: a stage of 1 cell swapped over 3 served for the same fiscal year';
    END IF;
    SELECT count(*)::int INTO v_live FROM public.oflc_lca_wages WHERE loaded_at = v_b;
    IF v_live <> 3 THEN
      RAISE EXCEPTION 'self-check: a refused swap changed the served period (% of run B''s 3 cells left)', v_live;
    END IF;

    RAISE EXCEPTION USING ERRCODE = 'RB000', MESSAGE = 'self-check passed; the served period and the stage are put back';
  EXCEPTION WHEN SQLSTATE 'RB000' THEN
    NULL;
  END;
END
$exercise$;

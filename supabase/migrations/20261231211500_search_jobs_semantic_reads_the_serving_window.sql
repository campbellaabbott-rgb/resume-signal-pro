-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- SEARCH_JOBS_SEMANTIC READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves search_jobs_semantic, one of the readers behind the headline and facet counts, the filter coverage, the apply-host list, the meaning-match rescue tier and the posting check.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20260827160000_the_ann_was_never_bounded.sql, with only its 1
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
    RAISE EXCEPTION '20261231211500: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.search_jobs_semantic(text, integer, numeric)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231211500: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231211500', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.search_jobs_semantic(text, integer, numeric)', '20260827160000', '3958a22bf2219db9fa98d0e8c65565ca', 'fbd58b54a0f48afa58b148be13bd885e')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231211500: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- search_jobs_semantic: from 20260827160000_the_ann_was_never_bounded.sql, 1 serving site(s).
CREATE OR REPLACE FUNCTION public.search_jobs_semantic(
  p_embedding text,
  p_limit integer DEFAULT 30,
  p_max_distance numeric DEFAULT 0.18
)
RETURNS TABLE (
  id text, source text, company_token text, company text, title text,
  location text, remote boolean, work_mode text, department text, category text,
  posted_at timestamptz, apply_url text, salary text,
  salary_min_annual numeric, salary_max_annual numeric,
  salary_period text, salary_currency text,
  experience_band text, min_years integer, last_seen timestamptz,
  similarity numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
SET statement_timeout = '15s'
SET hnsw.ef_search = '300'
AS $$
  WITH cand AS MATERIALIZED (
    -- STAGE 1: the bounded ANN. ORDER BY <=> and a CONSTANT LIMIT, and nothing
    -- else — no join, no fence, no distance ceiling. This is the only shape
    -- pgvector's index path is guaranteed to match.
    SELECT e.id, (e.embedding <=> p_embedding::extensions.vector(384)) AS dist
    FROM public.job_board_embeddings e
    ORDER BY e.embedding <=> p_embedding::extensions.vector(384)
    LIMIT 300
  )
  -- STAGE 2: ceiling and both fences, over at most 300 rows.
  SELECT p.id, p.source, p.company_token, p.company, p.title,
         p.location, p.remote, p.work_mode, p.department, p.category,
         p.posted_at, p.apply_url, p.salary,
         p.salary_min_annual, p.salary_max_annual,
         p.salary_period, p.salary_currency,
         p.experience_band, p.min_years::integer, p.last_seen,
         round((1 - c.dist)::numeric, 3) AS similarity
  FROM cand c
  JOIN public.job_board_postings p ON p.id = c.id
  WHERE c.dist <= LEAST(GREATEST(p_max_distance, 0.05), 0.5)
    AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
    AND p.missing_since IS NULL
  ORDER BY c.dist
  LIMIT LEAST(GREATEST(p_limit, 1), 60);
$$;

REVOKE ALL ON FUNCTION public.search_jobs_semantic(text, integer, numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.search_jobs_semantic(text, integer, numeric) TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231211500: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.search_jobs_semantic(text, integer, numeric)', 1, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231211500: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231211500: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231211500: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231211500: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231211500: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231211500', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231211500: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231211500', '', false);
END
$end$;

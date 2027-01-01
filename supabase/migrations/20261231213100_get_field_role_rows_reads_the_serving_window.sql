-- lovable-cron-fallback-reviewed: no cron; this file schedules no job and changes none: it redefines one serving reader so it reads the serving window from public.serving_window_days() instead of a typed number of days, every other byte of its body as its latest definition wrote it, grants restated as they were (reviewed 2026-12-31, feat/1231-window90-w2).
--
-- GET_FIELD_ROLE_ROWS READS THE SERVING WINDOW (WINDOW-90 round W2, 2026-12-31).
--
-- The owner moved the job board's posting window from 30 days to 90 ("Let's do 90 days").
-- Before the window moves, every database reader that states it must read it from one
-- place, public.serving_window_days() (20261231210000), which still answers 30. This file
-- moves get_field_role_rows, one of the readers behind Explore's denominators, field grid, role rows, size bands, re-listing and transparency lists, the salary and employer benchmarks, and the deprecated fill-speed reader.
--
-- NOTHING IT ANSWERS CHANGES. Each site that typed the window as an interval of thirty
-- days now multiplies one day by the helper, which is thirty days; the helper is IMMUTABLE,
-- so the planner folds it to the same constant the old text held and the same indexes
-- serve. Thirty-day MEASUREMENT horizons (a fill curve's day 30, a day-30 cohort, a
-- 30-day trend) are other numbers and keep their own text.
--
-- HOW. Re-issued whole from its LATEST definition, 20260909120000_a_role_is_the_size_of_what_you_land_in.sql, with only its 2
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
    RAISE EXCEPTION '20261231213100: public.serving_window_days() does not exist: apply 20261231210000 first';
  END IF;
  -- What each reader is before this file: the end-state block requires every attribute back unchanged.
  FOR r IN SELECT unnest(ARRAY[
    'public.get_field_role_rows(integer, integer)'
  ]) AS sig LOOP
    v_oid := to_regprocedure(r.sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION '20261231213100: % does not exist: this file redefines live readers and creates none', r.sig;
    END IF;
    PERFORM set_config('w2.before_20261231213100', (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text)
      FROM pg_proc p WHERE p.oid = v_oid), false);
  END LOOP;
  -- Each static reader must be the definition this file was written from, or this file's own body (a re-run).
  FOR r IN SELECT * FROM (VALUES
    ('public.get_field_role_rows(integer, integer)', '20260909120000', '35ac987e6859338193de61ec89f7aa89', '878d69203d18441bc4111ec5741e0dd5')
  ) AS v(sig, source, was, now) LOOP
    SELECT md5(p.prosrc) INTO v_md5 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_md5 IS DISTINCT FROM r.was AND v_md5 IS DISTINCT FROM r.now THEN
      RAISE EXCEPTION '20261231213100: the live body of % is neither the % definition nor this file''s: it drifted (another file redefined it). Regenerate this file from the newer body rather than overwrite it', r.sig, r.source;
    END IF;
  END LOOP;
END
$pre$;

-- get_field_role_rows: from 20260909120000_a_role_is_the_size_of_what_you_land_in.sql, 2 serving site(s).
CREATE OR REPLACE FUNCTION public.get_field_role_rows(
  p_per_field int DEFAULT 8,
  p_min_n     int DEFAULT 50
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '300s'
AS $$
  WITH
  bounds AS (
    -- Both parameters clamped in the body rather than trusted: p_per_field
    -- above ten turns a scannable list into a second search results page, and
    -- a p_min_n under twenty admits titles whose "biggest role in the field"
    -- claim rests on a handful of postings.
    SELECT GREATEST(LEAST(p_per_field, 10), 1) AS per_field,
           GREATEST(p_min_n, 20)               AS min_n
  ),
  served AS (
    SELECT p.category, p.title
    FROM public.job_board_postings p
    WHERE p.missing_since IS NULL
      AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
  ),
  keyed AS (
    SELECT s.category, k.role_key
    FROM served s
    CROSS JOIN LATERAL (
      -- normalize_close_title first (lowercase, drop bracketed req ids, fold
      -- unicode whitespace), THEN punctuation to spaces, THEN collapse. The
      -- surviving alphabet is letters, digits, space, & and + -- "r&d" and
      -- "c++" are real role words and are kept, while "-" and the double quote
      -- are removed precisely because websearch_to_tsquery reads them as
      -- operators.
      SELECT btrim(regexp_replace(
               regexp_replace(public.normalize_close_title(s.title), '[^a-z0-9&+ ]+', ' ', 'g'),
               '\s+', ' ', 'g')) AS role_key
    ) k
  ),
  grp AS (
    SELECT k.category, k.role_key, count(*)::int AS group_n
    FROM keyed k
    WHERE length(k.role_key) >= 3
    GROUP BY k.category, k.role_key
    HAVING count(*) >= (SELECT min_n FROM bounds)
  ),
  cand AS (
    SELECT g.*,
           (g.role_key ~ '(^| )or( |$)')                            AS has_operator,
           (websearch_to_tsquery('simple', g.role_key)::text = '')  AS empty_query
    FROM grp g
  ),
  ranked AS (
    SELECT c.*,
           row_number() OVER (PARTITION BY c.category
                              ORDER BY c.group_n DESC, c.role_key ASC) AS rn
    FROM cand c
    WHERE NOT c.has_operator AND NOT c.empty_query
  ),
  picked AS (SELECT r.* FROM ranked r WHERE r.rn <= (SELECT per_field FROM bounds)),
  priced AS (
    SELECT r.category, r.role_key, r.group_n, px.n_board, px.n_field
    FROM picked r
    LEFT JOIN LATERAL (
      -- THE SEARCH'S OWN PREDICATE, over the serving population, index-served
      -- by job_board_postings_title_simple_fts_idx. n_field is the same count
      -- narrowed to the field the row sits under, so a caller can price either
      -- /jobs?q=<role> or /jobs?q=<role>&category=<field> without asking twice.
      SELECT count(*)::int AS n_board,
             count(*) FILTER (WHERE p.category = r.category)::int AS n_field
      FROM public.job_board_postings p
      WHERE p.missing_since IS NULL
        AND p.effective_posted >= now() - public.serving_window_days() * interval '1 day'
        AND to_tsvector('simple', p.title) @@ websearch_to_tsquery('simple', r.role_key)
    ) px ON TRUE
  ),
  kept AS (
    SELECT * FROM priced
    WHERE n_board IS NOT NULL AND n_board >= group_n
  )
  SELECT jsonb_build_object(
    'at',           now(),
    'window_days',  30,
    'per_field',    (SELECT per_field FROM bounds),
    'min_group_n',  (SELECT min_n FROM bounds),
    -- basis: the predicate the counts were taken under, so a caller can word
    -- the sentence correctly and a later reader can tell what changed if it
    -- ever moves. 'title-simple' = to_tsvector('simple', title) @@
    -- websearch_to_tsquery('simple', role), over the served population.
    'basis',        'title-simple',
    -- REFUSALS, VISIBLE. Zero here means nothing was dropped; a rising
    -- `unreachable` means the punctuation fold and the lexer are drifting
    -- apart and this whole section needs re-deriving.
    'refused', jsonb_build_object(
      'operator_word', (SELECT count(*)::int FROM cand WHERE has_operator),
      'empty_query',   (SELECT count(*)::int FROM cand WHERE empty_query),
      'unreachable',   (SELECT count(*)::int FROM priced
                        WHERE n_board IS NULL OR n_board < group_n)
    ),
    'vocab_n',      (SELECT count(*)::int FROM cand),
    'rows_n',       (SELECT count(*)::int FROM kept),
    'fields', (
      SELECT COALESCE(jsonb_object_agg(f.category, f.rows), '{}'::jsonb)
      FROM (
        SELECT k.category,
               jsonb_agg(jsonb_build_object(
                 -- role: the query string itself. What the row prints IS what
                 -- /jobs?q= receives -- one string, so the label cannot come to
                 -- describe a different search than the link runs.
                 'role',              k.role_key,
                 -- group_n: served postings whose NORMALISED TITLE is exactly
                 -- this. The evidence the phrase is a real role here.
                 'group_n',           k.group_n,
                 -- n_at_least: served postings the title-simple search reaches
                 -- board-wide. A FLOOR on what /jobs?q=<role> shows, because
                 -- that search may also widen into company and department.
                 'n_at_least',        k.n_board,
                 -- n_field_at_least: the same, narrowed to this field.
                 'n_field_at_least',  k.n_field
               ) ORDER BY k.n_board DESC, k.role_key ASC) AS rows
        FROM kept k
        GROUP BY k.category
      ) f
    )
  );
$$;

REVOKE ALL ON FUNCTION public.get_field_role_rows(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_field_role_rows(integer, integer) TO service_role;

DO $end$
DECLARE
  r record;
  v_src text;
  n_call int;
BEGIN
  IF public.serving_window_days() IS DISTINCT FROM 30 THEN
    RAISE EXCEPTION 'self-check 20261231213100: serving_window_days() answers %, not 30: W2 moves no window', public.serving_window_days();
  END IF;
  FOR r IN SELECT * FROM (VALUES
    ('public.get_field_role_rows(integer, integer)', 2, false, false, true)
  ) AS v(sig, sites, anon_x, auth_x, service_x) LOOP
    SELECT regexp_replace(regexp_replace(p.prosrc, '/\*.*?\*/', ' ', 'g'), '--[^\n]*', ' ', 'g') INTO v_src
      FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig);
    IF v_src IS NULL THEN
      RAISE EXCEPTION 'self-check 20261231213100: % is missing', r.sig;
    END IF;
    n_call := (length(v_src) - length(replace(v_src, 'public.serving_window_days() * interval', ''))) / length('public.serving_window_days() * interval');
    IF n_call <> r.sites THEN
      RAISE EXCEPTION 'self-check 20261231213100: % reads the serving window % time(s), expected %', r.sig, n_call, r.sites;
    END IF;
    IF v_src ~* $re$effective_posted\s*>=\s*(now\(\)|v_now)\s*-\s*interval\s*'{1,2}[0-9]+ days$re$ THEN
      RAISE EXCEPTION 'self-check 20261231213100: % still types a serving window in days', r.sig;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig) AND p.prosecdef
                   AND EXISTS (SELECT 1 FROM unnest(p.proconfig) c WHERE c LIKE 'search_path=%')) THEN
      RAISE EXCEPTION 'self-check 20261231213100: % is no longer a definer with its search_path pinned', r.sig;
    END IF;
    IF has_function_privilege('anon', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.anon_x
       OR has_function_privilege('authenticated', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.auth_x
       OR has_function_privilege('service_role', to_regprocedure(r.sig), 'EXECUTE') IS DISTINCT FROM r.service_x THEN
      RAISE EXCEPTION 'self-check 20261231213100: % executes for a different set of roles than before (want anon %, authenticated %, service_role %)', r.sig, r.anon_x, r.auth_x, r.service_x;
    END IF;
    IF (SELECT concat_ws('|', p.prosecdef, p.provolatile, p.proconfig::text, p.proowner, p.prorettype, (SELECT array_agg(a::text ORDER BY a::text) FROM unnest(p.proacl) a)::text) FROM pg_proc p WHERE p.oid = to_regprocedure(r.sig))
       IS DISTINCT FROM nullif(current_setting('w2.before_20261231213100', true), '') THEN
      RAISE EXCEPTION 'self-check 20261231213100: % changed its security, volatility, settings, owner, return type or grants', r.sig;
    END IF;
  END LOOP;
  PERFORM set_config('w2.before_20261231213100', '', false);
END
$end$;
